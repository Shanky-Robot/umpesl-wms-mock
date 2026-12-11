import fs from "node:fs"
import path from "node:path"

import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { isWithinScopePath, isWithinScopePaths } from "@cortex/tenancy"

import { WMS_MODULE, type WmsModuleService } from "../modules/wms"
import { rolePreset } from "../modules/wms/roles"

/**
 * The isolation report: proves, end to end against the RUNNING app, that
 * every persona reaches exactly their part of their Project — and that the
 * database refuses direct SQL across Projects. Checks that run an SRS
 * acceptance criterion carry its id (AC-UM-…).
 *
 * For each UMPESL persona (Project → Circle → ULB → DMA → Sub-DMA → several
 * ULBs → another ULB → a person in two Projects → no Project) it logs in
 * like a user, picks UMPESL, and tries: listing consumers; listing Circles
 * and ULBs (DL-24); reading a record in their area, beside it (sibling
 * Sub-DMA), in another DMA, in another ULB of the same Circle, in the other
 * Circle, in the Demo Project, and the parent DMA's details; creating inside
 * and outside their area; updating a meter; viewing a team. The EXPECTED
 * answer for every cell is computed from the rules (Project, scope paths,
 * the grants of their Project role) — not hard-coded — and compared with
 * what the API actually did. A record a reader may not see must answer 404,
 * never 403 (BR-I-05).
 *
 * Then the wall between Projects: UMPESL's Super Admin cannot switch into
 * Demo, nor read its records, and Demo's Super Admin cannot read UMPESL's.
 *
 * Then, as a non-superuser database role: no Project set → 0 rows; the
 * Project set → its rows; an insert into another Project → refused.
 *
 * Prints a ✅/❌ matrix, writes an HTML report, and exits non-zero on any
 * mismatch. Records it creates are removed afterwards.
 *
 * Needs the demo data and personas (seed-tenancy, seed-wms-roles,
 * seed-wms-demo, seed-wms-test-users) and the app running:
 *
 *   npx medusa exec ./src/scripts/demo-isolation-report.ts
 *
 * Env: REPORT_BASE_URL (default http://localhost:9000),
 * WMS_TEST_PASSWORD (default WmsTest123!), REPORT_HTML (output path,
 * default ./isolation-report.html).
 */

interface Persona {
  label: string
  email: string
  /** SRS role code on the UMPESL membership; null = no membership. */
  role: string | null
  /** Area codes (`ulb:JHS`, `dma:JHS/DMA-01`, …); empty = the whole Project. */
  areas: string[]
}

interface Target {
  /** The Project the record is in. */
  project: string
  path: string
  id: string
  label: string
}

interface Check {
  name: string
  expected: string
  actual: string
  ok: boolean
}

/** A node of a Project as the report looks it up. */
interface RefNode {
  id: string
  code: string
  scope_path: string
}

type Pg = {
  raw: (sql: string, bindings?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
  transaction: <T>(fn: (trx: { raw: (sql: string, b?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> }) => Promise<T>) => Promise<T>
}

const BASE = process.env.REPORT_BASE_URL ?? "http://localhost:9000"
const PASSWORD = process.env.WMS_TEST_PASSWORD ?? "WmsTest123!"

const PERSONAS: Persona[] = [
  { label: "Project · Super Admin", email: "umpesl.sa@wms.test", role: "SA", areas: [] },
  { label: "Project · Design Engineer", email: "umpesl.de@wms.test", role: "DE", areas: [] },
  { label: "Circle B · Management", email: "circle-b.mg@wms.test", role: "MG", areas: ["circle:B"] },
  { label: "ULB Jhansi · ULB Admin", email: "jhansi.admin@wms.test", role: "UA", areas: ["ulb:JHS"] },
  { label: "ULB Jhansi · Control Room", email: "jhansi.cr1@wms.test", role: "CR", areas: ["ulb:JHS"] },
  { label: "JHS DMA-01 · Control Room", email: "jhansi.cr2@wms.test", role: "CR", areas: ["dma:JHS/DMA-01"] },
  { label: "JHS DMA-01-A · Field Eng.", email: "jhansi.fe1@wms.test", role: "FE", areas: ["sub:JHS/DMA-01-A"] },
  { label: "JHS DMA-01-A+B · Field Eng.", email: "jhansi.fe2@wms.test", role: "FE", areas: ["sub:JHS/DMA-01-A", "sub:JHS/DMA-01-B"] },
  { label: "ULB Jhansi · Viewer", email: "jhansi.viewer@wms.test", role: "VW", areas: ["ulb:JHS"] },
  { label: "JHS + BRY · Control Room", email: "control.multi@wms.test", role: "CR", areas: ["ulb:JHS", "ulb:BRY"] },
  { label: "ETW + JHS · Viewer", email: "viewer.multi@wms.test", role: "VW", areas: ["ulb:ETW", "ulb:JHS"] },
  { label: "ULB Bareilly · ULB Admin", email: "bareilly.admin@wms.test", role: "UA", areas: ["ulb:BRY"] },
  { label: "ULB Lucknow · ULB Admin", email: "lucknow.admin@wms.test", role: "UA", areas: ["ulb:LKO"] },
  { label: "Two Projects (UMPESL: BRY Viewer)", email: "two.projects@wms.test", role: "VW", areas: ["ulb:BRY"] },
  { label: "No Project", email: "unassigned@wms.test", role: null, areas: [] },
]

/** Whether the persona's Project role grants `action` on `resource`. */
function grants(role: string | null, resource: string, action: string): boolean {
  const preset = rolePreset(role)
  const actions: readonly string[] = preset?.grants[resource as keyof typeof preset.grants] ?? []
  return actions.includes(action)
}

async function login(email: string): Promise<string | null> {
  const res = await fetch(`${BASE}/auth/user/emailpass`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  })
  const body = (await res.json().catch(() => ({}))) as { token?: string }
  return body.token ?? null
}

async function call(
  token: string,
  method: "GET" | "POST",
  url: string,
  body?: object
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> }
}

const ok2xx = (s: number) => s >= 200 && s < 300

/** A Project's id by code (platform-level read). */
async function projectIdOf(pg: Pg, code: string): Promise<string> {
  const [row] = (await pg.raw(`select id from tenant where code = ? and deleted_at is null`, [code])).rows
  if (!row) throw new Error(`No ${code} Project — run seed-tenancy and seed-wms-demo first`)
  return String(row.id)
}

/** The Project's nodes by area code (`circle:B`, `ulb:JHS`, `dma:JHS/DMA-01`, `sub:…`). */
async function nodesOf(wms: WmsModuleService, projectId: string): Promise<Map<string, RefNode>> {
  const [circles, ulbs, dmas, subs] = await Promise.all([
    wms.listCircles({ tenant_id: projectId }, { take: null }),
    wms.listUlbs({ tenant_id: projectId }, { take: null }),
    wms.listDmas({ tenant_id: projectId }, { take: null }),
    wms.listSubDmas({ tenant_id: projectId }, { take: null }),
  ])
  const ulbCode = new Map(ulbs.map((u) => [u.id, u.code]))
  return new Map<string, RefNode>([
    ...circles.map((c) => [`circle:${c.code}`, c] as const),
    ...ulbs.map((u) => [`ulb:${u.code}`, u] as const),
    ...dmas.map((d) => [`dma:${ulbCode.get(d.ulb_id)}/${d.code}`, d] as const),
    ...subs.map((x) => [`sub:${ulbCode.get(x.ulb_id)}/${x.code}`, x] as const),
  ])
}

/** Codes of the nodes a scope shows: in it, or above it as context (DL-24). */
function shownCodes(nodes: RefNode[], scopes: string[]): string {
  return nodes
    .filter(
      (n) =>
        scopes.length === 0 ||
        isWithinScopePaths(n.scope_path, scopes) ||
        scopes.some((s) => isWithinScopePath(s, n.scope_path))
    )
    .map((n) => n.code)
    .sort()
    .join(", ")
}

export default async function demoIsolationReport({ container }: ExecArgs) {
  const wms = container.resolve<WmsModuleService>(WMS_MODULE)
  const pg = container.resolve<Pg>(ContainerRegistrationKeys.PG_CONNECTION)

  // ── Reference records (platform-level, true Project + path) ────────────
  const projectId = await projectIdOf(pg, "UMPESL")
  const demoId = await projectIdOf(pg, "DEMO")
  const nodes = await nodesOf(wms, projectId)
  const demoNodes = await nodesOf(wms, demoId)
  const node = (area: string, from = nodes) => {
    const found = from.get(area)
    if (!found) throw new Error(`Missing ${area} — run seed-wms-demo first`)
    return found
  }
  const consumerIn = async (area: string, label: string, project = "UMPESL"): Promise<Target> => {
    const tenant = project === "UMPESL" ? projectId : demoId
    const p = node(area, project === "UMPESL" ? nodes : demoNodes).scope_path
    const [c] = await wms.listConsumers({ tenant_id: tenant, scope_path: p }, { take: 1 })
    if (!c) throw new Error(`No consumer in ${project} ${area}`)
    return { project, path: p, id: c.id, label }
  }

  const jhsA = await consumerIn("sub:JHS/DMA-01-A", "a consumer in JHS DMA-01-A")
  const jhsB = await consumerIn("sub:JHS/DMA-01-B", "a consumer in JHS DMA-01-B (sibling)")
  const jhsD2 = await consumerIn("sub:JHS/DMA-02-A", "a consumer in JHS DMA-02 (other DMA)")
  const bareilly = await consumerIn("sub:BRY/DMA-01-A", "a Bareilly consumer (same Circle, AC-UM-39)")
  const lucknow = await consumerIn("sub:LKO/DMA-01-A", "a Lucknow consumer (other Circle)")
  const demo = await consumerIn("sub:QWE/DMA-01-A", "a Demo Project consumer (other Project)", "DEMO")
  const d1 = node("dma:JHS/DMA-01")
  const dma01: Target = { project: "UMPESL", path: d1.scope_path, id: d1.id, label: "JHS DMA-01's details (parent)" }
  const aSub = node("sub:JHS/DMA-01-A")
  const d2Sub = node("sub:JHS/DMA-02-A")
  const [aMeter] = await wms.listSmartMeters({ tenant_id: projectId, scope_path: aSub.scope_path }, { take: 1 })
  const circleNodes = [...nodes].filter(([k]) => k.startsWith("circle:")).map(([, n]) => n)
  const ulbNodes = [...nodes].filter(([k]) => k.startsWith("ulb:")).map(([, n]) => n)

  const created: string[] = []
  const results: Array<{ persona: Persona; checks: Check[] }> = []

  for (const persona of PERSONAS) {
    const checks: Check[] = []
    const token = await login(persona.email)
    if (!token) {
      checks.push({ name: "Log in", expected: "signed in", actual: "login failed", ok: false })
      results.push({ persona, checks })
      continue
    }

    const member = persona.role !== null
    // Someone in several Projects works in UMPESL for this report.
    if (member) await call(token, "POST", "/admin/me/projects", { tenant_id: projectId })
    const scopes = persona.areas.map((a) => node(a).scope_path)
    /** Whether the rules let this persona act on a record at `t`. */
    const reaches = (t: { project?: string; path: string }) =>
      member &&
      (t.project ?? "UMPESL") === "UMPESL" &&
      (scopes.length === 0 || isWithinScopePaths(t.path, scopes))
    /**
     * Record one check. Refusals of a record the persona could read but is
     * out of their scope must be 404 (BR-I-05); other refusals 403 or 404.
     */
    const record = (name: string, expectAllowed: boolean, status: number, hidden = false) => {
      const allowed = ok2xx(status)
      const expected = expectAllowed ? "allowed" : hidden ? "refused (404)" : "refused"
      const ok = allowed === expectAllowed && (!hidden || expectAllowed || status === 404)
      checks.push({ name, expected, actual: `${allowed ? "allowed" : "refused"} (${status})`, ok })
    }
    /** Record a list check: the codes shown vs. the codes the rules allow. */
    const listed = (name: string, status: number, actual: string, expected: string) =>
      checks.push({
        name,
        expected: member ? expected : "refused",
        actual: ok2xx(status) ? actual : `refused (${status})`,
        ok: member ? ok2xx(status) && actual === expected : !ok2xx(status),
      })

    // List: how many consumers are visible, vs. how many the rules allow.
    const list = await call(token, "GET", "/admin/wms/consumers?limit=1")
    const all = await wms.listConsumers({ tenant_id: projectId }, { select: ["scope_path"], take: null })
    const expectedCount = all.filter(
      (c) => scopes.length === 0 || (c.scope_path && isWithinScopePaths(c.scope_path, scopes))
    ).length
    listed("List consumers (count)", list.status, String(Number(list.data.count ?? -1)), String(expectedCount))

    // Circles and ULBs: only those holding the persona's scope (DL-24, AC-UM-40).
    const codes = (rows: unknown) =>
      ((rows as Array<{ code: string }> | undefined) ?? []).map((r) => r.code).sort().join(", ")
    const circles = await call(token, "GET", "/admin/wms/circles?limit=200")
    listed("Circles shown (DL-24)", circles.status, codes(circles.data.circles), shownCodes(circleNodes, scopes))
    const ulbs = await call(token, "GET", "/admin/wms/ulbs?limit=200")
    listed("ULBs shown (DL-24)", ulbs.status, codes(ulbs.data.ulbs), shownCodes(ulbNodes, scopes))

    const canRead = grants(persona.role, "wms_consumer", "read")
    for (const t of [jhsA, jhsB, jhsD2, bareilly, lucknow, demo]) {
      const r = await call(token, "GET", `/admin/wms/consumers/${t.id}`)
      record(`Read ${t.label}`, canRead && reaches(t), r.status, canRead && member && !reaches(t))
    }
    const canReadDma = grants(persona.role, "wms_dma", "read")
    const parent = await call(token, "GET", `/admin/wms/dmas/${dma01.id}`)
    record(`Read ${dma01.label}`, canReadDma && reaches(dma01), parent.status, canReadDma && member && !reaches(dma01))

    const canCreate = grants(persona.role, "wms_consumer", "create")
    for (const [sub, label] of [
      [aSub, "Create a consumer in JHS DMA-01-A"],
      [d2Sub, "Create a consumer in JHS DMA-02-A"],
    ] as const) {
      const r = await call(token, "POST", "/admin/wms/consumers", {
        consumer_number: `RPT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: "Isolation report probe",
        sub_dma_id: sub.id,
      })
      if (ok2xx(r.status)) created.push(String((r.data.consumer as { id: string }).id))
      record(label, canCreate && reaches({ path: sub.scope_path }), r.status)
    }

    const upd = await call(token, "POST", `/admin/wms/meters/${aMeter.id}`, { vendor: aMeter.vendor })
    record(
      "Update a meter in JHS DMA-01-A",
      grants(persona.role, "wms_meter", "update") && reaches({ path: aSub.scope_path }),
      upd.status
    )

    const team = await call(token, "GET", `/admin/wms/team?node_id=${aSub.id}`)
    record(
      "View JHS DMA-01-A's team",
      grants(persona.role, "wms_team", "read") && reaches({ path: aSub.scope_path }),
      team.status
    )

    results.push({ persona, checks })
  }

  // ── The wall between Projects ──────────────────────────────────────────
  const projects: Check[] = []
  const wall = (name: string, status: number) =>
    projects.push({ name, expected: "refused (404)", actual: `${ok2xx(status) ? "allowed" : "refused"} (${status})`, ok: status === 404 })
  const umpeslSa = await login("umpesl.sa@wms.test")
  const demoSa = await login("demo.sa@wms.test")
  if (umpeslSa && demoSa) {
    await call(demoSa, "POST", "/admin/me/projects", { tenant_id: demoId })
    wall("UMPESL Super Admin switches into Demo (AC-UM-02)", (await call(umpeslSa, "POST", "/admin/me/projects", { tenant_id: demoId })).status)
    wall("UMPESL Super Admin reads a Demo consumer", (await call(umpeslSa, "GET", `/admin/wms/consumers/${demo.id}`)).status)
    wall("Demo Super Admin reads a Jhansi consumer", (await call(demoSa, "GET", `/admin/wms/consumers/${jhsA.id}`)).status)
    wall("Demo Super Admin reads Circle B of UMPESL", (await call(demoSa, "GET", `/admin/wms/circles/${node("circle:B").id}`)).status)
  } else {
    projects.push({ name: "Log in as both Super Admins", expected: "signed in", actual: "login failed", ok: false })
  }

  // ── Database wall (non-superuser role, row-level security) ─────────────
  const db: Check[] = []
  const projectCount = Number(
    (
      await pg.raw(`select count(*)::int as n from wms_consumer where tenant_id = ? and deleted_at is null`, [projectId])
    ).rows[0]?.n ?? 0
  )
  await pg.raw(`do $$ begin if not exists (select 1 from pg_roles where rolname = 'wms_rls_report') then create role wms_rls_report nologin; end if; end $$;`)
  await pg.raw(`grant select, insert on wms_consumer to wms_rls_report`)
  try {
    const asRole = async (tenant: string | null) =>
      pg.transaction(async (trx) => {
        await trx.raw(`set local role wms_rls_report`)
        if (tenant) await trx.raw(`select set_config('app.tenant_id', ?, true)`, [tenant])
        return Number((await trx.raw(`select count(*)::int as n from wms_consumer where deleted_at is null`)).rows[0].n)
      })
    const none = await asRole(null)
    db.push({ name: "No Project set → rows visible", expected: "0", actual: String(none), ok: none === 0 })
    const own = await asRole(projectId)
    db.push({ name: "UMPESL set → rows visible", expected: String(projectCount), actual: String(own), ok: own === projectCount })
    const other = await asRole("tnt_another_project")
    db.push({ name: "Another Project set → rows visible", expected: "0", actual: String(other), ok: other === 0 })
    let insert = "accepted"
    try {
      await pg.transaction(async (trx) => {
        await trx.raw(`set local role wms_rls_report`)
        await trx.raw(`select set_config('app.tenant_id', ?, true)`, [projectId])
        await trx.raw(
          `insert into wms_consumer (id, tenant_id, ulb_id, consumer_number, name) values ('rpt_rls_probe', ?, 'ulb_x', 'RPT-RLS', 'probe')`,
          [demoId]
        )
        throw new Error("rollback")
      })
    } catch (error) {
      insert = /row-level security/i.test(String(error)) ? "refused by RLS" : "accepted"
    }
    db.push({ name: "UMPESL session inserts a Demo row", expected: "refused by RLS", actual: insert, ok: insert === "refused by RLS" })
  } finally {
    await pg.raw(`drop owned by wms_rls_report`)
    await pg.raw(`drop role if exists wms_rls_report`)
  }

  if (created.length) await wms.deleteConsumers(created)

  // ── Report ─────────────────────────────────────────────────────────────
  const all = [...results.flatMap((r) => r.checks), ...projects, ...db]
  const failed = all.filter((c) => !c.ok)
  for (const { persona, checks } of results) {
    console.log(`\n${persona.label} — ${persona.email}`)
    for (const c of checks) {
      console.log(`  ${c.ok ? "✅" : "❌"} ${c.name.padEnd(52)} expected ${c.expected.padEnd(9)} got ${c.actual}`)
    }
  }
  for (const [title, checks] of [
    ["Between Projects", projects],
    ["Database (non-superuser role, row-level security)", db],
  ] as const) {
    console.log(`\n${title}`)
    for (const c of checks) {
      console.log(`  ${c.ok ? "✅" : "❌"} ${c.name.padEnd(52)} expected ${c.expected.padEnd(14)} got ${c.actual}`)
    }
  }
  console.log(`\n${all.length - failed.length}/${all.length} checks as expected${failed.length ? ` — ${failed.length} MISMATCH(ES)` : ""}`)

  const out = path.resolve(process.env.REPORT_HTML ?? "isolation-report.html")
  fs.writeFileSync(out, renderHtml(results, projects, db, all.length, failed.length))
  console.log(`Report: ${out}`)
  if (failed.length) process.exitCode = 1
}

/** A self-contained HTML version of the matrix, for the demo / UMPESL. */
function renderHtml(
  results: Array<{ persona: Persona; checks: Check[] }>,
  projects: Check[],
  db: Check[],
  total: number,
  failed: number
): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const names = [...new Set(results.flatMap((r) => r.checks.map((c) => c.name)))]
  const cell = (c?: Check) =>
    c ? `<td class="${c.ok ? "ok" : "bad"}" title="expected ${esc(c.expected)}">${c.ok ? "✅" : "❌"} ${esc(c.actual)}</td>` : "<td>—</td>"
  const simple = (checks: Check[]) =>
    `<table><tr><th>Check</th><th>Expected</th><th>Result</th></tr>
${checks.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.expected)}</td>${cell(c)}</tr>`).join("\n")}
</table>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>WMS isolation report</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{--bg:#fff;--fg:#111;--muted:#666;--ok:#e8f6ec;--bad:#fde8e8;--line:#ddd}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#eee;--muted:#999;--ok:#163322;--bad:#3a1717;--line:#333}}
body{font:14px system-ui,sans-serif;background:var(--bg);color:var(--fg);margin:24px}
table{border-collapse:collapse;margin:12px 0;font-size:12px}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
td.ok{background:var(--ok)}td.bad{background:var(--bad)}.muted{color:var(--muted)}.wrap{overflow-x:auto}
</style></head><body>
<h1>WMS multi-tenancy — isolation report</h1>
<p class="muted">Generated ${new Date().toISOString()} against ${esc(BASE)}. Expected answers are computed from the rules (Project, scope, role grants). Demo data: Circles and network names are placeholders.</p>
<p><strong>${total - failed}/${total}</strong> checks as expected${failed ? ` — <strong>${failed} mismatch(es)</strong>` : ""}.</p>
<h2>API — every UMPESL persona</h2><div class="wrap"><table><tr><th>Check</th>${results.map((r) => `<th>${esc(r.persona.label)}</th>`).join("")}</tr>
${names.map((n) => `<tr><th>${esc(n)}</th>${results.map((r) => cell(r.checks.find((c) => c.name === n))).join("")}</tr>`).join("\n")}
</table></div>
<h2>Between Projects</h2>${simple(projects)}
<h2>Database — non-superuser role, row-level security</h2>${simple(db)}
</body></html>`
}

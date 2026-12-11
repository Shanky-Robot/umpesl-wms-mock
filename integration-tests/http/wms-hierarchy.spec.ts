/**
 * The layers inside a Project (SRS §4, BR-P-01 to BR-P-09): a person's role
 * is assigned at Project, Circle, ULB, DMA or Sub-DMA level, and they see and
 * change only what lies at or under their assignments — everywhere else is
 * 404. Assignments follow the role's levels, and a ULB Admin assigns only
 * inside their own ULB.
 *
 * Network: C1 › U1 › D1 › S1, S2;  C1 › U1 › D2 › S3;  C1 › U2 › D4 › S4;
 *          C2 › U3 › D5 › S5.  One consumer and meter per Sub-DMA.
 *
 * Cerbos must be seeded with the WMS policies (`pnpm cerbos:seed`).
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

import type { Principal } from "../helpers/fixtures"
import {
  approvedUlb,
  createProjects,
  failed,
  type Failure,
  member,
  message,
  seedPresetRoles,
} from "../helpers/wms"

jest.setTimeout(5 * 60 * 1000)

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ api, getContainer }) => {
    let tenantId: string
    let sa: Principal
    let pa: Principal
    const id: Record<string, string> = {}
    const path: Record<string, string> = {}
    const who: Record<string, Principal> = {}

    const refusal = (p: Promise<unknown>) => p.then(() => null).catch((e: Failure) => failed(e))
    const consumersSeenBy = async (p: Principal) =>
      (await api.get("/admin/wms/consumers?limit=200", p.headers)).data.consumers
        .map((c: { consumer_number: string }) => c.consumer_number)
        .sort()

    beforeAll(async () => {
      await seedPresetRoles(getContainer())
      tenantId = (await createProjects(getContainer(), ["HP"])).HP
      sa = await member(getContainer(), tenantId, "SA")
      pa = await member(getContainer(), tenantId, "PA")

      const c1 = await approvedUlb(api, pa, sa, "1")
      Object.assign(id, { c1: c1.circle.id, u1: c1.ulb.id })
      // A second ULB in C1, added (and approved) after the Circle.
      const u2 = (await api.post("/admin/wms/ulbs", { circle_id: id.c1, code: "U-2", name: "ULB 2" }, pa.headers)).data.ulb
      await api.post(`/admin/wms/ulbs/${u2.id}/approve`, {}, sa.headers)
      id.u2 = u2.id
      const c2 = await approvedUlb(api, pa, sa, "3")
      Object.assign(id, { c2: c2.circle.id, u3: c2.ulb.id })

      const post = async (url: string, body: object) => (await api.post(url, body, pa.headers)).data
      for (const [dma, ulb] of [["d1", "u1"], ["d2", "u1"], ["d4", "u2"], ["d5", "u3"]]) {
        const row = (await post("/admin/wms/dmas", { ulb_id: id[ulb], code: dma.toUpperCase(), name: dma })).dma
        id[dma] = row.id
        path[dma] = row.scope_path
      }
      for (const [sub, dma] of [["s1", "d1"], ["s2", "d1"], ["s3", "d2"], ["s4", "d4"], ["s5", "d5"]]) {
        const row = (await post("/admin/wms/sub-dmas", { dma_id: id[dma], code: sub.toUpperCase(), name: sub })).sub_dma
        id[sub] = row.id
        path[sub] = row.scope_path
        const consumer = (await post("/admin/wms/consumers", { consumer_number: `HC-${sub}`, name: sub, sub_dma_id: row.id })).consumer
        id[`c_${sub}`] = consumer.id
        id[`m_${sub}`] = (await post("/admin/wms/meters", { serial: `HP-MTR-${sub}`, consumer_id: consumer.id })).meter.id
      }
      path.c1 = id.c1
      path.u1 = `${id.c1}/${id.u1}`
      path.u2 = `${id.c1}/${id.u2}`
      path.u3 = `${id.c2}/${id.u3}`

      const people: Array<[string, string, string[]]> = [
        ["mgC1", "MG", [path.c1]],
        ["uaU1", "UA", [path.u1]],
        ["crD1", "CR", [path.d1]],
        ["feS1", "FE", [path.s1]],
        ["feS1S2", "FE", [path.s1, path.s2]],
        ["crMulti", "CR", [path.u1, path.u3]],
        ["vwU2", "VW", [path.u2]],
      ]
      for (const [key, role, paths] of people) {
        who[key] = await member(getContainer(), tenantId, role, paths)
      }
    })

    it("builds every path from the Circle down", () => {
      expect(path.s1).toBe(`${id.c1}/${id.u1}/${id.d1}/${id.s1}`)
      expect(path.s5).toBe(`${id.c2}/${id.u3}/${id.d5}/${id.s5}`)
    })

    it("shows each level exactly what lies under its assignments", async () => {
      expect(await consumersSeenBy(pa)).toEqual(["HC-s1", "HC-s2", "HC-s3", "HC-s4", "HC-s5"])
      expect(await consumersSeenBy(who.mgC1)).toEqual(["HC-s1", "HC-s2", "HC-s3", "HC-s4"])
      expect(await consumersSeenBy(who.uaU1)).toEqual(["HC-s1", "HC-s2", "HC-s3"])
      expect(await consumersSeenBy(who.crD1)).toEqual(["HC-s1", "HC-s2"])
      expect(await consumersSeenBy(who.feS1)).toEqual(["HC-s1"])
      expect(await consumersSeenBy(who.feS1S2)).toEqual(["HC-s1", "HC-s2"])
      expect(await consumersSeenBy(who.crMulti)).toEqual(["HC-s1", "HC-s2", "HC-s3", "HC-s5"])
      expect(await consumersSeenBy(who.vwU2)).toEqual(["HC-s4"])
    })

    it("answers 404 for anything outside the assignments (BR-I-05)", async () => {
      for (const [person, outside] of [
        ["feS1", ["c_s2", "c_s3", "c_s4", "c_s5"]],
        ["crD1", ["c_s3", "c_s4"]],
        ["uaU1", ["c_s4", "c_s5"]],
        ["mgC1", ["c_s5"]],
        ["vwU2", ["c_s1"]],
      ] as const) {
        for (const key of outside) {
          const r = await refusal(api.get(`/admin/wms/consumers/${id[key]}`, who[person].headers))
          expect([person, key, r?.status]).toEqual([person, key, 404])
        }
      }
    })

    it("shows the levels above as context only", async () => {
      const dmas = (await api.get("/admin/wms/dmas", who.feS1.headers)).data.dmas
      expect(dmas).toEqual([{ id: id.d1, tenant_id: tenantId, code: "D1", name: "d1", scope_path: path.d1, in_scope: false }])
      const ulbs = (await api.get("/admin/wms/ulbs", who.feS1.headers)).data.ulbs
      expect(ulbs.map((u: { id: string; in_scope: boolean }) => [u.id, u.in_scope])).toEqual([[id.u1, false]])
      const circles = (await api.get("/admin/wms/circles", who.uaU1.headers)).data.circles
      expect(circles.map((c: { id: string; in_scope: boolean }) => [c.id, c.in_scope])).toEqual([[id.c1, false]])
      // A context DMA's details stay hidden.
      expect((await refusal(api.get(`/admin/wms/dmas/${id.d1}`, who.feS1.headers)))?.status).toBe(404)
    })

    it("creates only inside the assignments", async () => {
      const make = (p: Principal, sub: string, n: string) =>
        api.post("/admin/wms/consumers", { consumer_number: n, name: n, sub_dma_id: id[sub] }, p.headers)
      expect((await make(who.crD1, "s1", "NEW-1")).status).toBe(201)
      expect((await refusal(make(who.crD1, "s3", "NEW-2")))?.status).toBe(404)
      expect((await make(who.crMulti, "s5", "NEW-3")).status).toBe(201)
      // A Field Engineer updates meters in their Sub-DMA, nowhere else.
      expect((await api.post(`/admin/wms/meters/${id.m_s1}`, { vendor: "Itron" }, who.feS1.headers)).status).toBe(200)
      expect((await refusal(api.post(`/admin/wms/meters/${id.m_s2}`, { vendor: "Itron" }, who.feS1.headers)))?.status).toBe(404)
    })

    it("lets a ULB Admin approve only their own Circle's additions (BR-H-09)", async () => {
      const own = (await api.post("/admin/wms/ulbs", { circle_id: id.c1, code: "U-NEW1", name: "New 1" }, pa.headers)).data.ulb
      expect((await api.post(`/admin/wms/ulbs/${own.id}/approve`, {}, who.uaU1.headers)).data.ulb.status).toBe("active")
      const other = (await api.post("/admin/wms/ulbs", { circle_id: id.c2, code: "U-NEW2", name: "New 2" }, pa.headers)).data.ulb
      expect((await refusal(api.post(`/admin/wms/ulbs/${other.id}/approve`, {}, who.uaU1.headers)))?.status).toBe(404)
    })

    describe("assignments follow the role's levels", () => {
      const assign = (by: Principal, target: Principal, role: string, nodes: string[]) =>
        api.post(`/admin/wms/team/${target.userId}`, { role, node_ids: nodes }, by.headers)

      it("refuses a level the role does not allow (E-RA-01)", async () => {
        const person = await member(getContainer(), tenantId, "VW", [path.u1])
        expect(message((await refusal(assign(pa, person, "UA", [id.d1])))!)).toBe("This role cannot be assigned at DMA level.")
        expect(message((await refusal(assign(pa, person, "FE", [id.u1])))!)).toBe("This role cannot be assigned at ULB level.")
        expect(message((await refusal(assign(pa, person, "MG", [id.u1])))!)).toBe("This role cannot be assigned at ULB level.")
      })

      it("refuses an area already covered, naming the cover (E-RA-02)", async () => {
        const person = await member(getContainer(), tenantId, "VW", [path.u1])
        expect(message((await refusal(assign(pa, person, "VW", [id.u1, id.d1])))!)).toMatch(/Already covered by the assignment U-1/)
      })

      it("lets only SA / PA give several ULBs (E-RA-03, BR-P-07)", async () => {
        const person = await member(getContainer(), tenantId, "FE", [path.s1])
        expect((await assign(pa, person, "CR", [id.u1, id.u3])).data.membership.scope).toHaveLength(2)
        expect(message((await refusal(assign(pa, person, "FE", [id.d1, id.d5])))!)).toMatch(/one ULB only/)
      })

      it("keeps a ULB Admin to CR / FE / VW in their own ULB's DMAs and Sub-DMAs (BR-U-01, BR-P-07)", async () => {
        const person = await member(getContainer(), tenantId, "FE", [path.s1])
        expect((await assign(who.uaU1, person, "FE", [id.s2])).status).toBe(200)
        expect((await assign(who.uaU1, person, "CR", [id.d1])).status).toBe(200)
        expect((await refusal(assign(who.uaU1, person, "MG", [id.d1])))?.status).toBe(400)
        expect((await refusal(assign(who.uaU1, person, "FE", [id.d4])))?.status).toBe(400)
        expect((await refusal(assign(who.uaU1, person, "VW", [id.u1])))?.status).toBe(400)
        // …and a ULB Admin cannot touch a Project Admin.
        expect((await refusal(api.delete(`/admin/wms/team/${pa.userId}`, who.uaU1.headers)))?.status).toBe(400)
      })

      it("never lets anyone change their own access", async () => {
        expect(message((await refusal(assign(pa, pa, "SA", [])))!)).toBe("You cannot change your own access.")
      })

      it("shows a ULB Admin their ULB's team, not the whole Project's", async () => {
        const team = (await api.get(`/admin/wms/team?node_id=${id.u1}`, who.uaU1.headers)).data.members
        expect(team.map((m: { user_id: string }) => m.user_id)).toEqual(
          expect.arrayContaining([who.uaU1.userId, who.crD1.userId, who.feS1.userId])
        )
        expect((await refusal(api.get("/admin/wms/team", who.uaU1.headers)))?.status).toBe(400)
        expect((await refusal(api.get(`/admin/wms/team?node_id=${id.u3}`, who.uaU1.headers)))?.status).toBe(404)
      })
    })
  },
})

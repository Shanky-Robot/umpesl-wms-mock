/**
 * Projects and memberships (SRS Module 1): the Project is the tenant; a
 * person has one sign-in and a membership per Project, each with its own
 * role and scope, and a Project drop-down switches between them. The
 * platform administrator manages memberships but sees NO Project data
 * without a membership of their own (DL-19).
 *
 * Cerbos must be seeded with the WMS policies (`pnpm cerbos:seed`).
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

import { createAdmin, createPrincipal, type Principal } from "../helpers/fixtures"
import {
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
    let platform: Principal
    let project: Record<string, string>

    const status = (p: Promise<{ status: number }>) =>
      p.then((r) => r.status).catch((e: Failure) => failed(e).status)

    beforeAll(async () => {
      await seedPresetRoles(getContainer())
      project = await createProjects(getContainer(), ["TP-A", "TP-B"])
      platform = await createAdmin(getContainer())
    })

    it("gives the platform administrator without a membership no Project data (DL-19)", async () => {
      const me = (await api.get("/admin/me/tenant", platform.headers)).data
      expect(me).toMatchObject({ kind: "none", platform_admin: true, tenant: null })
      const refused = await api.get("/admin/wms/consumers", platform.headers).catch((e: Failure) => failed(e))
      expect(refused.status).toBe(403)
      expect(message(refused as Failure["response"])).toMatch(/access to a project/)
    })

    it("lets the platform administrator give a Project its first Project Admin", async () => {
      const person = await createPrincipal(getContainer(), "first-pa", [])
      const res = await api.post(
        `/admin/tenancy/users/${person.userId}/memberships`,
        { tenant_id: project["TP-A"], role: "PA", node_ids: [] },
        platform.headers
      )
      expect(res.data.membership).toMatchObject({ tenant_id: project["TP-A"], role: "PA", whole_project: true })
      const me = (await api.get("/admin/me/tenant", person.headers)).data
      expect(me).toMatchObject({ kind: "tenant", tenant: { code: "TP-A" }, role: { code: "PA" } })
    })

    it("checks the SRS level rules on the platform route too (E-RA-01)", async () => {
      const person = await createPrincipal(getContainer(), "bad-level", [])
      const refused = await api
        .post(
          `/admin/tenancy/users/${person.userId}/memberships`,
          { tenant_id: project["TP-A"], role: "UA", node_ids: [] },
          platform.headers
        )
        .catch((e: Failure) => failed(e))
      expect(refused.status).toBe(400)
      expect(message(refused as Failure["response"])).toMatch(/cannot be assigned at Project level/)
    })

    it("keeps /admin/tenancy* to the platform administrator", async () => {
      const pa = await member(getContainer(), project["TP-A"], "PA")
      expect(await status(api.get("/admin/tenancy/tenants", pa.headers))).toBe(403)
    })

    it("gives one person a membership per Project, each with its own role, and a drop-down", async () => {
      const person = await createPrincipal(getContainer(), "two-projects", [])
      const tenancy = getContainer().resolve<TenancyModuleService>(TENANCY_MODULE)
      await tenancy.assignUserTenant(person.userId, project["TP-A"], { role: "PA", scopePaths: [] })
      await tenancy.assignUserTenant(person.userId, project["TP-B"], { role: "MG", scopePaths: [] })

      const projects = (await api.get("/admin/me/projects", person.headers)).data.projects
      expect(projects.map((p: { code: string; role: string }) => [p.code, p.role]).sort()).toEqual([
        ["TP-A", "PA"],
        ["TP-B", "MG"],
      ])

      // In TP-B they are Management: no Circle set-up.
      await api.post("/admin/me/projects", { tenant_id: project["TP-B"] }, person.headers)
      expect((await api.get("/admin/me/tenant", person.headers)).data.role.code).toBe("MG")
      expect(await status(api.post("/admin/wms/circles", { code: "NOPE", name: "Nope" }, person.headers))).toBe(403)

      // Switching to TP-A switches the role with it: now Project Admin.
      await api.post("/admin/me/projects", { tenant_id: project["TP-A"] }, person.headers)
      expect((await api.get("/admin/me/tenant", person.headers)).data.role.code).toBe("PA")
      expect(
        await status(api.post("/admin/wms/circles", { code: "TPA-OK", name: "Allowed" }, person.headers))
      ).toBe(201)
    })

    it("never switches into a Project the person is not a member of", async () => {
      const outsider = await member(getContainer(), project["TP-A"], "PA")
      expect(
        await status(api.post("/admin/me/projects", { tenant_id: project["TP-B"] }, outsider.headers))
      ).toBe(404)
      expect((await api.get("/admin/me/tenant", outsider.headers)).data.tenant.code).toBe("TP-A")
    })

    it("follows a change of access on the same token's next request", async () => {
      const person = await member(getContainer(), project["TP-A"], "PA")
      expect((await api.get("/admin/me/tenant", person.headers)).data.role.code).toBe("PA")
      await getContainer()
        .resolve<TenancyModuleService>(TENANCY_MODULE)
        .assignUserTenant(person.userId, project["TP-A"], { role: "MG", scopePaths: [] })
      expect((await api.get("/admin/me/tenant", person.headers)).data.role.code).toBe("MG")
    })

    it("removes a membership, and the person loses that Project", async () => {
      const person = await member(getContainer(), project["TP-B"], "PA")
      await api.delete(
        `/admin/tenancy/users/${person.userId}/memberships?tenant_id=${project["TP-B"]}`,
        platform.headers
      )
      expect((await api.get("/admin/me/tenant", person.headers)).data.kind).toBe("none")
    })
  },
})

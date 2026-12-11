/**
 * Vendor risk (decision 4b-4): a real `risk_level`, changed only by a
 * separate permission, gating activation — and segregation of duties on
 * activation (not the vendor's creator, not its risk assessor).
 *
 * Cerbos must be seeded with the current POM policies (`pnpm cerbos:seed`).
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

import {
  createAdmin,
  createPrincipal,
  createVendor,
  seedFields,
  type Principal,
} from "../helpers/fixtures"

jest.setTimeout(5 * 60 * 1000)

type Failure = {
  response: { status: number; data: { error?: { details?: { reason?: string } } } }
}
const failed = (e: Failure) => e.response

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ api, getContainer }) => {
    let admin: Principal
    let assessor: Principal
    let editor: Principal
    let mediumActivator: Principal
    let highActivator: Principal

    beforeAll(async () => {
      await seedFields(getContainer())
      admin = await createAdmin(getContainer())
      assessor = await createPrincipal(getContainer(), "Risk Assessor", [
        { resource: "vendor", action: "read" },
        { resource: "vendor", action: "set_risk" },
        { resource: "vendor", action: "activate" },
      ])
      editor = await createPrincipal(getContainer(), "Vendor Editor", [
        { resource: "vendor", action: "read" },
        { resource: "vendor", action: "update" },
      ])
      mediumActivator = await createPrincipal(getContainer(), "Activator (medium)", [
        { resource: "vendor", action: "read" },
        { resource: "vendor", action: "activate", conditions: { max_risk_level: "medium" } },
      ])
      highActivator = await createPrincipal(getContainer(), "Activator (high)", [
        { resource: "vendor", action: "read" },
        { resource: "vendor", action: "activate", conditions: { max_risk_level: "high" } },
      ])
    })

    /** A vendor created by the admin and assessed by `assessor` at `level`. */
    async function assessedVendor(level: "low" | "medium" | "high"): Promise<string> {
      const id = await createVendor(api, admin, `Risk ${level}`)
      const res = await api.post(
        `/admin/vendors/${id}/risk`,
        { risk_level: level, reason: `assessed ${level}` },
        assessor.headers
      )
      expect(res.status).toBe(200)
      return id
    }

    it("records the creator server-side and starts every vendor at low risk", async () => {
      const id = await createVendor(api, admin, "Fresh vendor")
      const res = await api.get(`/admin/vendors/${id}`, admin.headers)
      expect(res.data.vendor.risk_level).toBe("low")
      expect(res.data.vendor.created_by).toBe(admin.userId)
    })

    it("records who assessed the risk, when and why", async () => {
      const id = await assessedVendor("medium")
      const res = await api.get(`/admin/vendors/${id}`, admin.headers)
      expect(res.data.vendor).toMatchObject({
        risk_level: "medium",
        risk_reason: "assessed medium",
        risk_assessed_by: assessor.userId,
      })
      expect(res.data.vendor.risk_assessed_at).toBeTruthy()
    })

    it("changing risk needs `set_risk`, not `update`", async () => {
      const id = await createVendor(api, admin, "Editor target")
      const res = await api
        .post(`/admin/vendors/${id}/risk`, { risk_level: "low", reason: "x" }, editor.headers)
        .catch(failed)
      expect(res.status).toBe(403)
    })

    it("the general edit cannot change risk", async () => {
      const id = await assessedVendor("high")
      // Either refused by the field validator (risk is not editable) or
      // accepted with risk ignored — what matters is that it never changes.
      await api
        .put(`/admin/vendors/${id}`, { risk_level: "low", notes: "edited" }, editor.headers)
        .catch(failed)
      const res = await api.get(`/admin/vendors/${id}`, admin.headers)
      expect(res.data.vendor.risk_level).toBe("high")
    })

    it("requires a reason for an assessment", async () => {
      const id = await createVendor(api, admin, "No reason")
      const res = await api
        .post(`/admin/vendors/${id}/risk`, { risk_level: "high", reason: " " }, assessor.headers)
        .catch(failed)
      expect(res.status).toBe(400)
    })

    it("a role activates only up to its Max Risk Level", async () => {
      const high = await assessedVendor("high")
      const tooRisky = await api
        .post(`/admin/vendors/${high}/activate`, {}, mediumActivator.headers)
        .catch(failed)
      expect(tooRisky.status).toBe(403)
      expect(tooRisky.data.error?.details?.reason).toMatch(/high risk/)

      const allowed = await api.post(`/admin/vendors/${high}/activate`, {}, highActivator.headers)
      expect(allowed.status).toBe(200)

      const medium = await assessedVendor("medium")
      const withinCeiling = await api.post(
        `/admin/vendors/${medium}/activate`,
        {},
        mediumActivator.headers
      )
      expect(withinCeiling.status).toBe(200)
    })

    it("the risk assessor cannot activate the vendor they assessed", async () => {
      const id = await assessedVendor("low")
      const res = await api
        .post(`/admin/vendors/${id}/activate`, {}, assessor.headers)
        .catch(failed)
      expect(res.status).toBe(403)
      expect(res.data.error?.details?.reason).toMatch(/whose risk you assessed/)
    })

    it("the creator cannot activate their own vendor — super_admin included", async () => {
      const id = await createVendor(api, admin, "Own vendor")
      const res = await api
        .post(`/admin/vendors/${id}/activate`, {}, admin.headers)
        .catch(failed)
      expect(res.status).toBe(403)
      expect(res.data.error?.details?.reason).toMatch(/vendor you created/)
    })
  },
})

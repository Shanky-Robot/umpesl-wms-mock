/**
 * The Project wall and the Circle set-up (SRS Module 1):
 *
 * - records are stamped with the Project and their place in it, and never
 *   reach another Project — not even a Super Admin of the other Project;
 * - a record outside the caller's reach answers 404, never 403 (BR-I-05);
 * - a Circle is a draft, then submitted, then approved by someone other
 *   than the maker, and locked; a ULB takes no data until it is active;
 * - rights come from the role on the Project membership only.
 *
 * Cerbos must be seeded with the WMS policies (`pnpm cerbos:seed`).
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

import { createAdmin, type Principal } from "../helpers/fixtures"
import {
  approvedUlb,
  type ApprovedUlb,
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
    let project: Record<string, string>
    let saA: Principal
    let paA: Principal
    let saB: Principal
    let paB: Principal
    let a: ApprovedUlb
    let b: ApprovedUlb
    const id: Record<string, string> = {}

    const refusal = (p: Promise<unknown>) => p.then(() => null).catch((e: Failure) => failed(e))

    beforeAll(async () => {
      await seedPresetRoles(getContainer())
      project = await createProjects(getContainer(), ["WP-A", "WP-B"])
      saA = await member(getContainer(), project["WP-A"], "SA")
      paA = await member(getContainer(), project["WP-A"], "PA")
      saB = await member(getContainer(), project["WP-B"], "SA")
      paB = await member(getContainer(), project["WP-B"], "PA")
      a = await approvedUlb(api, paA, saA, "A1")
      b = await approvedUlb(api, paB, saB, "B1")

      for (const [key, who, ulb] of [
        ["a", paA, a],
        ["b", paB, b],
      ] as const) {
        const dma = (await api.post("/admin/wms/dmas", { ulb_id: ulb.ulb.id, code: "DMA-01", name: "Civil Lines" }, who.headers)).data.dma
        const sub = (await api.post("/admin/wms/sub-dmas", { dma_id: dma.id, code: "S1", name: "North" }, who.headers)).data.sub_dma
        const consumer = (
          await api.post("/admin/wms/consumers", { consumer_number: "C-1", name: "Ram", sub_dma_id: sub.id }, who.headers)
        ).data.consumer
        const meter = (
          await api.post("/admin/wms/meters", { serial: `WP-${key}-MTR-1`, consumer_id: consumer.id }, who.headers)
        ).data.meter
        Object.assign(id, { [`dma_${key}`]: dma.id, [`sub_${key}`]: sub.id, [`c_${key}`]: consumer.id, [`m_${key}`]: meter.id })
      }
    })

    it("stamps records with the Project and their Circle › ULB › DMA › Sub-DMA path", async () => {
      const consumer = (await api.get(`/admin/wms/consumers/${id.c_a}`, paA.headers)).data.consumer
      expect(consumer.tenant_id).toBe(project["WP-A"])
      expect(consumer.ulb_id).toBe(a.ulb.id)
      expect(consumer.scope_path).toBe(`${a.ulb.scope_path}/${id.dma_a}/${id.sub_a}`)
      expect(a.ulb.scope_path).toBe(`${a.circle.id}/${a.ulb.id}`)
    })

    it("lets codes repeat across ULBs and Projects, but never a meter serial", async () => {
      // Both Projects have a DMA-01 with consumer C-1 (created above).
      const dup = await refusal(
        api.post("/admin/wms/meters", { serial: "WP-a-MTR-1", consumer_id: id.c_b }, paB.headers)
      )
      expect(dup?.status).toBeGreaterThanOrEqual(400)
    })

    it("lists only the caller's Project", async () => {
      const seen = (await api.get("/admin/wms/consumers?limit=200", saB.headers)).data.consumers
      expect(seen.map((c: { tenant_id: string }) => c.tenant_id)).toEqual(
        seen.map(() => project["WP-B"])
      )
      expect(seen.map((c: { id: string }) => c.id)).not.toContain(id.c_a)
    })

    it("answers another Project's records with 404 — even to its Super Admin", async () => {
      for (const url of [
        `/admin/wms/consumers/${id.c_a}`,
        `/admin/wms/meters/${id.m_a}`,
        `/admin/wms/dmas/${id.dma_a}`,
        `/admin/wms/circles/${a.circle.id}`,
        `/admin/wms/ulbs/${a.ulb.id}`,
      ]) {
        expect((await refusal(api.get(url, saB.headers)))?.status).toBe(404)
      }
      expect((await refusal(api.post(`/admin/wms/meters/${id.m_a}`, { vendor: "x" }, saB.headers)))?.status).toBe(404)
      // Linking to another Project's record: not found either.
      expect(
        (await refusal(api.post("/admin/wms/consumers", { consumer_number: "X", name: "X", sub_dma_id: id.sub_a }, paB.headers)))?.status
      ).toBe(404)
    })

    it("gives the platform administrator data only through a membership (DL-19)", async () => {
      const platform = await createAdmin(getContainer())
      expect((await refusal(api.get("/admin/wms/consumers", platform.headers)))?.status).toBe(403)
    })

    it("takes WMS rights from the Project role only", async () => {
      // A Viewer of the whole Circle reads but cannot create, even though the
      // person also holds a platform-wide role.
      const viewer = await member(getContainer(), project["WP-A"], "VW", [a.circle.scope_path])
      expect((await api.get(`/admin/wms/consumers/${id.c_a}`, viewer.headers)).status).toBe(200)
      const refused = await refusal(
        api.post("/admin/wms/consumers", { consumer_number: "V-1", name: "V", sub_dma_id: id.sub_a }, viewer.headers)
      )
      expect(refused?.status).toBe(403)
    })

    describe("Circle set-up (BR-H-08 to BR-H-11)", () => {
      it("is a draft that needs a ULB, then a checker who is not the maker", async () => {
        const circle = (await api.post("/admin/wms/circles", { code: "c-flow", name: "Flow" }, paA.headers)).data.circle
        expect(circle).toMatchObject({ code: "C-FLOW", status: "draft" })
        expect(
          message((await refusal(api.post(`/admin/wms/circles/${circle.id}/submit`, {}, paA.headers)))!)
        ).toMatch(/at least one ULB/)

        const ulb = (await api.post("/admin/wms/ulbs", { circle_id: circle.id, code: "U-FLOW", name: "Flow ULB" }, paA.headers)).data.ulb
        expect(ulb.status).toBe("pending")
        expect(
          message((await refusal(api.post("/admin/wms/dmas", { ulb_id: ulb.id, code: "D", name: "D" }, paA.headers)))!)
        ).toMatch(/pending approval/)

        await api.post(`/admin/wms/circles/${circle.id}/submit`, {}, paA.headers)
        expect(
          message((await refusal(api.post(`/admin/wms/circles/${circle.id}/approve`, {}, paA.headers)))!)
        ).toBe("You cannot approve your own request.")

        const sentBack = (await api.post(`/admin/wms/circles/${circle.id}/reject`, { reason: "Fix the name" }, saA.headers)).data.circle
        expect(sentBack).toMatchObject({ status: "draft", rejection_reason: "Fix the name" })

        await api.post(`/admin/wms/circles/${circle.id}/submit`, {}, paA.headers)
        const approved = (await api.post(`/admin/wms/circles/${circle.id}/approve`, {}, saA.headers)).data.circle
        expect(approved).toMatchObject({ status: "approved", approved_by: saA.userId })
        expect((await api.get(`/admin/wms/ulbs/${ulb.id}`, paA.headers)).data.ulb.status).toBe("active")
      })

      it("locks an approved Circle's code and ULB mapping, never deletes it, and keeps names editable", async () => {
        const locked = await refusal(api.post(`/admin/wms/circles/${a.circle.id}`, { code: "NEW" }, paA.headers))
        expect(message(locked!)).toMatch(/approved and locked/)
        expect(message((await refusal(api.post(`/admin/wms/ulbs/${a.ulb.id}`, { code: "NEW" }, paA.headers)))!)).toMatch(/locked/)
        expect(message((await refusal(api.delete(`/admin/wms/circles/${a.circle.id}`, paA.headers)))!)).toMatch(/locked/)
        expect((await api.post(`/admin/wms/circles/${a.circle.id}`, { name: "Renamed", name_hi: "नाम" }, paA.headers)).status).toBe(200)
      })

      it("needs its own checker for a ULB added to an approved Circle", async () => {
        const late = (await api.post("/admin/wms/ulbs", { circle_id: a.circle.id, code: "U-LATE", name: "Late" }, paA.headers)).data.ulb
        expect(late).toMatchObject({ status: "pending", submitted_by: paA.userId })
        const inbox = (await api.get("/admin/wms/approvals", saA.headers)).data
        expect(inbox.ulbs.map((u: { id: string }) => u.id)).toContain(late.id)
        expect((await refusal(api.post(`/admin/wms/ulbs/${late.id}/approve`, {}, paA.headers)))?.status).toBe(400)
        expect((await api.post(`/admin/wms/ulbs/${late.id}/approve`, {}, saA.headers)).data.ulb.status).toBe("active")
      })

      it("lets a draft be discarded with its ULBs", async () => {
        const draft = (await api.post("/admin/wms/circles", { code: "C-GONE", name: "Gone" }, paA.headers)).data.circle
        await api.post("/admin/wms/ulbs", { circle_id: draft.id, code: "U-GONE", name: "Gone ULB" }, paA.headers)
        expect((await api.delete(`/admin/wms/circles/${draft.id}`, paA.headers)).status).toBe(200)
        expect((await refusal(api.get(`/admin/wms/circles/${draft.id}`, paA.headers)))?.status).toBe(404)
      })

      it("refuses a second Circle with the same code or name, ignoring case (AC-UM-07)", async () => {
        expect(message((await refusal(api.post("/admin/wms/circles", { code: "c-a1", name: "x" }, paA.headers)))!)).toMatch(/already exists/)
        expect(message((await refusal(api.post("/admin/wms/circles", { code: "OTHER", name: "renamed " }, paA.headers)))!)).toMatch(/already exists/)
      })
    })

    describe("DMA and Sub-DMA codes and names (BR-H-09, BR-H-10)", () => {
      it("normalises an imported code, keeps the original, and takes a Hindi name (AC-UM-10)", async () => {
        const dma = (
          await api.post("/admin/wms/dmas", { ulb_id: a.ulb.id, code: "dma_03", name: "DMA 03", name_hi: "डीएमए 03" }, paA.headers)
        ).data.dma
        expect(dma).toMatchObject({ code: "DMA-03", original_code: "dma_03", name_hi: "डीएमए 03" })
        expect(
          message((await refusal(api.post("/admin/wms/dmas", { ulb_id: a.ulb.id, code: "DMA 03", name: "Again" }, paA.headers)))!)
        ).toMatch(/already has a DMA DMA-03/)
      })

      it("lets an unused code change, and locks it once used (AC-UM-11)", async () => {
        const dma = (await api.post("/admin/wms/dmas", { ulb_id: a.ulb.id, code: "DMA-04", name: "DMA 04" }, paA.headers)).data.dma
        expect((await api.post(`/admin/wms/dmas/${dma.id}`, { code: "DMA-05" }, paA.headers)).data.dma.code).toBe("DMA-05")
        const sub = (await api.post("/admin/wms/sub-dmas", { dma_id: dma.id, code: "DMA-05-A", name: "A" }, paA.headers)).data.sub_dma
        expect(message((await refusal(api.post(`/admin/wms/dmas/${dma.id}`, { code: "DMA-06" }, paA.headers)))!)).toBe(
          "This value is locked and cannot be changed."
        )
        expect((await api.post(`/admin/wms/dmas/${dma.id}`, { name: "Renamed", name_hi: "नया" }, paA.headers)).data.dma).toMatchObject({
          code: "DMA-05",
          name_hi: "नया",
        })
        expect((await api.post(`/admin/wms/sub-dmas/${sub.id}`, { code: "DMA-05-B" }, paA.headers)).data.sub_dma.code).toBe("DMA-05-B")
        await api.post("/admin/wms/consumers", { consumer_number: "C-LOCK", name: "Lock", sub_dma_id: sub.id }, paA.headers)
        expect(message((await refusal(api.post(`/admin/wms/sub-dmas/${sub.id}`, { code: "DMA-05-C" }, paA.headers)))!)).toBe(
          "This value is locked and cannot be changed."
        )
      })
    })
  },
})

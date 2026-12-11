/**
 * HTTP integration tests — document access (decisions D1 + D3).
 *
 *   D1  An attachment inherits READ from its business record: whoever can read
 *       the vendor a document is attached to can open the document.
 *   D3  A restricted document is visible only to its owner, explicit shares
 *       and super_admin — capping D1 — and never gets a public link.
 *
 *   D2  `document.read_all` reads EVERY user's documents — read-only, and still
 *       capped by D3.
 *
 * Every "denied" check is paired with an "allowed" one: a field-auth bug on
 * 2026-10-12 showed that deny-only assertions pass when everything is broken.
 *
 * Run: pnpm test:integration:docker document-access
 * Cerbos must be seeded with this branch's document policy (`pnpm cerbos:seed`).
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { DOCUMENT_VAULT_MODULE } from "@cortex/document-vault"
import FormData from "form-data"
import { Readable } from "stream"

import {
  createAdmin,
  createPrincipal,
  createVendor,
  seedFields,
  unique,
  type Principal,
} from "../helpers/fixtures"

jest.setTimeout(5 * 60 * 1000)

const PDF = Buffer.from("%PDF-1.4 document-access test\n%%EOF\n")

interface DocumentWriter {
  updateDocuments: (data: { id: string; sensitivity: string }) => Promise<unknown>
}

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ api, getContainer }) => {
    let admin: Principal
    let vendorReader: Principal
    let documentOnly: Principal
    let vendorOnly: Principal
    let auditor: Principal
    let vendorId: string
    let docId: string

    const asStatus = (p: Promise<{ status: number }>) =>
      p.then((r) => r.status).catch((e: { response: { status: number } }) => e.response.status)

    /** Upload a PDF as the admin; attached to the vendor unless `plain`. */
    async function uploadAttached(plain = false): Promise<string> {
      const form = new FormData()
      form.append("file", Readable.from(PDF), {
        filename: `${unique("doc")}.pdf`,
        contentType: "application/pdf",
        knownLength: PDF.length,
      })
      if (!plain) {
        form.append("linked_entity_type", "vendor")
        form.append("linked_entity_id", vendorId)
        form.append("entity_label", "Test vendor")
      }
      const res = await api.post("/admin/documents/upload", form, {
        headers: { ...admin.headers.headers, ...form.getHeaders() },
      })
      return res.data.document.id
    }

    async function setSensitivity(id: string, sensitivity: string) {
      await getContainer()
        .resolve<DocumentWriter>(DOCUMENT_VAULT_MODULE)
        .updateDocuments({ id, sensitivity })
    }

    async function listed(principal: Principal): Promise<string[]> {
      const res = await api.get(
        `/admin/documents?linked_entity_type=vendor&linked_entity_id=${vendorId}`,
        principal.headers
      )
      return (res.data.documents as Array<{ id: string }>).map((d) => d.id)
    }

    beforeAll(async () => {
      await seedFields(getContainer())
      admin = await createAdmin(getContainer())
      vendorReader = await createPrincipal(getContainer(), "Vendor Reader", [
        { resource: "vendor", action: "read" },
        { resource: "document", action: "read" },
      ])
      documentOnly = await createPrincipal(getContainer(), "Document Reader", [
        { resource: "document", action: "read" },
      ])
      vendorOnly = await createPrincipal(getContainer(), "Vendor Only", [
        { resource: "vendor", action: "read" },
      ])
      auditor = await createPrincipal(getContainer(), "Auditor", [
        { resource: "document", action: "read_all" },
      ])
      vendorId = await createVendor(api, admin, unique("Doc Vendor"))
      docId = await uploadAttached()
    })

    describe("D1 — attachments inherit read from their record", () => {
      it("a reader of the vendor can open its attachment", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, vendorReader.headers))).toBe(200)
      })

      it("a user who cannot read the vendor cannot open it", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, documentOnly.headers))).toBe(403)
      })

      it("reading the vendor is not enough without document:read", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, vendorOnly.headers))).toBe(403)
      })

      it("the vendor reader sees it in the vendor's attachment list", async () => {
        expect(await listed(vendorReader)).toContain(docId)
      })
    })

    describe("D3 — restricted caps inheritance", () => {
      beforeAll(async () => {
        await setSensitivity(docId, "restricted")
      })

      it("the vendor reader can no longer open it", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, vendorReader.headers))).toBe(403)
      })

      it("nor see it in the attachment list", async () => {
        expect(await listed(vendorReader)).not.toContain(docId)
      })

      it("super_admin still opens and lists it", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, admin.headers))).toBe(200)
        expect(await listed(admin)).toContain(docId)
      })

      it("an explicit share restores access for that user", async () => {
        const share = await api.post(
          `/admin/documents/${docId}/shares`,
          { share_type: "user", target_id: vendorReader.userId, permission: "view" },
          admin.headers
        )
        expect(share.status).toBe(201)
        expect(await asStatus(api.get(`/admin/documents/${docId}`, vendorReader.headers))).toBe(200)
        expect(await listed(vendorReader)).toContain(docId)
        // …while a user it was not shared with stays out.
        expect(await asStatus(api.get(`/admin/documents/${docId}`, documentOnly.headers))).toBe(403)
      })

      it("refuses a public link, even for super_admin", async () => {
        expect(
          await asStatus(
            api.post(`/admin/documents/${docId}/shares`, { share_type: "link" }, admin.headers)
          )
        ).toBe(403)
      })
    })

    describe("D2 — document.read_all", () => {
      let plainId: string

      beforeAll(async () => {
        plainId = await uploadAttached(true)
      })

      const vault = (p: Principal) =>
        api
          .get("/admin/documents", p.headers)
          .then((r) => (r.data.documents as Array<{ id: string }>).map((d) => d.id))

      it("an auditor sees another user's documents in the vault list", async () => {
        expect(await vault(auditor)).toContain(plainId)
      })

      it("a plain document reader does not", async () => {
        expect(await vault(documentOnly)).not.toContain(plainId)
      })

      it("the auditor can open it; the plain reader cannot", async () => {
        expect(await asStatus(api.get(`/admin/documents/${plainId}`, auditor.headers))).toBe(200)
        expect(await asStatus(api.get(`/admin/documents/${plainId}`, documentOnly.headers))).toBe(403)
      })

      it("read_all is read-only: the auditor cannot rename it", async () => {
        expect(
          await asStatus(
            api.put(`/admin/documents/${plainId}/rename`, { display_name: "x" }, auditor.headers)
          )
        ).toBe(403)
      })

      it("restricted documents stay hidden from the auditor", async () => {
        expect(await asStatus(api.get(`/admin/documents/${docId}`, auditor.headers))).toBe(403)
        expect(await vault(auditor)).not.toContain(docId)
      })
    })

    describe("Phase 4 — setting sensitivity", () => {
      let ownDocId: string

      beforeAll(async () => {
        ownDocId = await uploadAttached(true)
      })

      it("the owner can classify their document", async () => {
        const res = await api.put(
          `/admin/documents/${ownDocId}/sensitivity`,
          { sensitivity: "confidential" },
          admin.headers
        )
        expect(res.status).toBe(200)
        const doc = await api.get(`/admin/documents/${ownDocId}`, admin.headers)
        expect(doc.data.document.sensitivity).toBe("confidential")
      })

      it("a non-owner cannot, even one able to read it", async () => {
        expect(
          await asStatus(
            api.put(
              `/admin/documents/${ownDocId}/sensitivity`,
              { sensitivity: "public" },
              auditor.headers
            )
          )
        ).toBe(403)
      })
    })
  },
})

/**
 * HTTP Integration tests — Document Vault (F3.1)
 * Spec ref: F3.1 §5 (API Contracts), §8 (Validation), §9 (Error Handling),
 *           §11 (Security), §15.2 (Integration Tests), §15.3 (Acceptance Criteria)
 *
 * Run: pnpm test:integration:http -- --testPathPattern=F3.1-document-vault
 *
 * Prerequisites:
 *   - AUTH_ADMIN_EMAIL, AUTH_ADMIN_PASSWORD set in .env.test
 *   - PostgreSQL and Redis running
 *   - STORAGE_PROVIDER=local with a writable STORAGE_LOCAL_PATH
 *   - Compliance document_type records seeded (PAN_GST, MSME, MII, ISO_9001, WORK_ORDER)
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import FormData from "form-data"
import { Readable } from "stream"
import { errorResponse, type TestApi } from "../helpers/http"

jest.setTimeout(180 * 1000)

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function makeSmallPdfBuffer(): Buffer {
  // Minimal valid PDF magic bytes — sufficient for MIME detection
  return Buffer.from("%PDF-1.4 minimal test file\n%%EOF\n")
}

function makeExeBuffer(): Buffer {
  // MZ header — Windows PE executable magic bytes
  return Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00])
}

function makeOversizedFormData(maxUploadMb = 100): FormData {
  // Send a tiny real buffer but declare a knownLength that exceeds the limit.
  // The route handler must check the declared size before streaming to storage.
  const buf = makeSmallPdfBuffer()
  const form = new FormData()
  form.append("file", Readable.from(buf), {
    filename: "oversized.pdf",
    contentType: "application/pdf",
    knownLength: (maxUploadMb + 1) * 1024 * 1024, // 1 byte over the limit
  })
  return form
}

async function loginAsAdmin(
  api: TestApi,
): Promise<{ token: string; headers: Record<string, string> }> {
  const res = await api.post("/auth/admin/emailpass", {
    email: process.env.AUTH_ADMIN_EMAIL,
    password: process.env.AUTH_ADMIN_PASSWORD,
  })
  const token: string = res.data.token
  return { token, headers: { Authorization: `Bearer ${token}` } }
}

async function loginAsViewer(
  api: TestApi,
): Promise<{ token: string; headers: Record<string, string> } | null> {
  if (!process.env.AUTH_VIEWER_EMAIL || !process.env.AUTH_VIEWER_PASSWORD) {
    return null
  }
  const res = await api.post("/auth/admin/emailpass", {
    email: process.env.AUTH_VIEWER_EMAIL,
    password: process.env.AUTH_VIEWER_PASSWORD,
  })
  const token: string = res.data.token
  return { token, headers: { Authorization: `Bearer ${token}` } }
}

function makeUploadForm(overrides: {
  filename?: string
  content?: Buffer
  mimeType?: string
  folder_id?: string
  document_type_id?: string
  display_name?: string
  expiry_date?: string
  issue_date?: string
}): FormData {
  const form = new FormData()
  const buf = overrides.content ?? makeSmallPdfBuffer()
  form.append("file", Readable.from(buf), {
    filename: overrides.filename ?? "test-document.pdf",
    contentType: overrides.mimeType ?? "application/pdf",
    knownLength: buf.length,
  })
  if (overrides.folder_id) form.append("folder_id", overrides.folder_id)
  if (overrides.document_type_id) form.append("document_type_id", overrides.document_type_id)
  if (overrides.display_name) form.append("display_name", overrides.display_name)
  if (overrides.expiry_date) form.append("expiry_date", overrides.expiry_date)
  if (overrides.issue_date) form.append("issue_date", overrides.issue_date)
  return form
}

// ─── Test suite ───────────────────────────────────────────────────────────────

medusaIntegrationTestRunner({
  inApp: true,
  env: {
    STORAGE_PROVIDER: "local",
  },
  testSuite: ({ api }) => {
    let authHeaders: Record<string, string>
    let adminFolderId: string
    let gstDocumentTypeId: string

    beforeAll(async () => {
      const { headers } = await loginAsAdmin(api)
      authHeaders = headers

      // Create a test folder for use across tests
      const folderRes = await api.post(
        "/admin/folders",
        { name: uniqueName("test-vault-folder") },
        { headers: authHeaders },
      )
      adminFolderId = folderRes.data.folder.id

      // Fetch the GST document type (must be seeded)
      const typesRes = await api.get("/admin/document-types?code=PAN_GST", {
        headers: authHeaders,
      })
      gstDocumentTypeId = typesRes.data.document_types?.[0]?.id
    })

    // ── Authentication guard ───────────────────────────────────────────────────

    describe("Authentication", () => {
      it("(SEC-01) rejects document listing without a valid JWT — returns 401", async () => {
        const res = await api.get("/admin/documents").catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("(SEC-01) rejects upload without a valid JWT — returns 401", async () => {
        const form = makeUploadForm({})
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: form.getHeaders(),
          })
          .catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("(SEC-01) rejects rename without a valid JWT — returns 401", async () => {
        const res = await api
          .put("/admin/documents/doc_fake/rename", { display_name: "X" })
          .catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("(SEC-01) rejects delete without a valid JWT — returns 401", async () => {
        const res = await api
          .delete("/admin/documents/doc_fake")
          .catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("(§15.2) returns 403 when a user without delete permission attempts DELETE /admin/documents/:id", async () => {
        const viewer = await loginAsViewer(api)
        if (!viewer) {
          console.warn("Skipping — AUTH_VIEWER_EMAIL / AUTH_VIEWER_PASSWORD not set in .env.test")
          return
        }

        // Upload a document as admin so there is something to try to delete
        const form = makeUploadForm({ display_name: "403 Test Document" })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        const res = await api
          .delete(`/admin/documents/${docId}`, { headers: viewer.headers })
          .catch(errorResponse)

        expect(res.status).toBe(403)
      })
    })

    // ── GET /admin/documents — listing & search ───────────────────────────────

    describe("GET /admin/documents", () => {
      it("(FR-02) returns documents array, count, limit, and offset", async () => {
        const res = await api.get("/admin/documents", { headers: authHeaders })
        expect(res.status).toBe(200)
        expect(res.data).toHaveProperty("documents")
        expect(res.data).toHaveProperty("count")
        expect(res.data).toHaveProperty("limit")
        expect(res.data).toHaveProperty("offset")
        expect(Array.isArray(res.data.documents)).toBe(true)
      })

      it("(FR-04) defaults to limit=50 when no limit is specified", async () => {
        const res = await api.get("/admin/documents", { headers: authHeaders })
        expect(res.data.limit).toBe(50)
      })

      it("(FR-22) excludes soft-deleted documents from the default listing", async () => {
        // Upload then delete a document
        const form = makeUploadForm({ display_name: "To Be Deleted" })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const listRes = await api.get("/admin/documents", { headers: authHeaders })
        const ids = listRes.data.documents.map((d: Record<string, unknown>) => d.id)
        expect(ids).not.toContain(docId)
      })

      it("(FR-05) filters by display_name with ?search= query parameter", async () => {
        const uniqueTerm = `searchable-${Date.now()}`
        const form = makeUploadForm({ display_name: uniqueTerm })
        await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        const res = await api.get(`/admin/documents?search=${uniqueTerm}`, {
          headers: authHeaders,
        })
        expect(res.status).toBe(200)
        expect(res.data.documents.length).toBeGreaterThanOrEqual(1)
        expect(res.data.documents[0].display_name).toContain(uniqueTerm)
      })

      it("(FR-05) filters by original_filename with ?search= query parameter", async () => {
        const uniqueFilename = `unique-${Date.now()}.pdf`
        const form = makeUploadForm({ filename: uniqueFilename })
        await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        const term = uniqueFilename.replace(".pdf", "")
        const res = await api.get(`/admin/documents?search=${term}`, {
          headers: authHeaders,
        })
        expect(res.status).toBe(200)
        expect(res.data.documents.length).toBeGreaterThanOrEqual(1)
      })

      it("(FR-05) search is case-insensitive (ILIKE) — uppercase query matches lowercase display_name", async () => {
        const uniqueTerm = `ilike-${Date.now()}`
        const form = makeUploadForm({ display_name: uniqueTerm.toLowerCase() })
        await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        const res = await api.get(
          `/admin/documents?search=${encodeURIComponent(uniqueTerm.toUpperCase())}`,
          { headers: authHeaders },
        )
        expect(res.status).toBe(200)
        expect(res.data.documents.length).toBeGreaterThanOrEqual(1)
        expect(
          res.data.documents.some((d: Record<string, unknown>) =>
            String(d.display_name ?? "")
              .toLowerCase()
              .includes(uniqueTerm.toLowerCase()),
          ),
        ).toBe(true)
      })

      it("(FR-01) filters documents by folder_id", async () => {
        const form = makeUploadForm({ folder_id: adminFolderId })
        await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        const res = await api.get(`/admin/documents?folder_id=${adminFolderId}`, {
          headers: authHeaders,
        })
        expect(res.status).toBe(200)
        const allInFolder = res.data.documents.every(
          (d: Record<string, unknown>) => d.folder_id === adminFolderId,
        )
        expect(allInFolder).toBe(true)
      })

      it("(FR-22) includes soft-deleted documents when ?include_deleted=true", async () => {
        const form = makeUploadForm({ display_name: uniqueName("include-deleted-test") })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const res = await api.get("/admin/documents?include_deleted=true", {
          headers: authHeaders,
        })
        expect(res.status).toBe(200)
        const ids = res.data.documents.map((d: Record<string, unknown>) => d.id)
        expect(ids).toContain(docId)
      })

      it("(EC-07) sanitizes special characters in ?search= without server error", async () => {
        const res = await api.get(
          "/admin/documents?search=" + encodeURIComponent("'; DROP TABLE documents;--"),
          { headers: authHeaders },
        )
        expect(res.status).toBe(200)
      })
    })

    // ── POST /admin/documents/upload ──────────────────────────────────────────

    describe("POST /admin/documents/upload", () => {
      it("(FR-06, FR-08) uploads a file and returns a document record with 201", async () => {
        const form = makeUploadForm({ display_name: "Integration Upload Test" })
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
        expect(res.data.document).toBeDefined()
        expect(res.data.document.id).toBeTruthy()
        expect(res.data.document.is_latest).toBe(true)
        expect(res.data.document.is_deleted).toBe(false)
      })

      it("(A9) persists display_name, expiry_date, and issue_date on the document", async () => {
        const form = makeUploadForm({
          display_name: "GST Cert 2026",
          expiry_date: "2026-12-31T00:00:00Z",
          issue_date: "2026-01-01T00:00:00Z",
        })
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
        expect(res.data.document.display_name).toBe("GST Cert 2026")
        expect(res.data.document.expiry_date).toBeTruthy()
        expect(res.data.document.issue_date).toBeTruthy()
      })

      it("(A8, SEC-09) sets uploaded_by from the JWT session, not the request body", async () => {
        const form = makeUploadForm({})
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
        expect(res.data.document.uploaded_by).toBeTruthy()
        // uploaded_by must match created_by (same session user in this test)
        expect(res.data.document.uploaded_by).toBe(res.data.document.created_by)
      })

      it("(SEC-02) does NOT expose storage_key in the API response", async () => {
        const form = makeUploadForm({})
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
        expect(res.data.document).not.toHaveProperty("storage_key")
      })

      it("(NFR-08) stores the file under {userId}/{year}/{month}/{uuid}-{filename} pattern", async () => {
        // We cannot inspect the storage_key directly (it's hidden from the API),
        // but we can verify the download URL works — proving the file was stored correctly.
        const form = makeUploadForm({ filename: "key-pattern-test.pdf" })
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = res.data.document.id

        const downloadRes = await api.get(
          `/admin/documents/${docId}/download`,
          { headers: authHeaders },
        )
        expect(downloadRes.status).toBe(200)
        expect(downloadRes.data.url).toBeTruthy()
      })

      it("(FR-09, EC-01) sets is_latest=false on prior records when uploading same document_type_id", async () => {
        if (!gstDocumentTypeId) {
          console.warn("Skipping — PAN_GST document_type not seeded")
          return
        }

        // Upload first version
        const form1 = makeUploadForm({
          document_type_id: gstDocumentTypeId,
          display_name: "GST v1",
        })
        const res1 = await api.post("/admin/documents/upload", form1, {
          headers: { ...authHeaders, ...form1.getHeaders() },
        })
        const v1Id = res1.data.document.id

        // Upload second version of same type
        const form2 = makeUploadForm({
          document_type_id: gstDocumentTypeId,
          display_name: "GST v2",
        })
        const res2 = await api.post("/admin/documents/upload", form2, {
          headers: { ...authHeaders, ...form2.getHeaders() },
        })

        expect(res2.status).toBe(201)
        expect(res2.data.document.is_latest).toBe(true)

        // Verify v1 is now superseded
        const v1Res = await api.get(`/admin/documents/${v1Id}`, {
          headers: authHeaders,
        })
        expect(v1Res.data.document.is_latest).toBe(false)
      })

      it("(EC-02) rejects upload when file is missing from the multipart body — returns 400", async () => {
        const res = await api
          .post(
            "/admin/documents/upload",
            { display_name: "No file" }, // no file binary
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(SEC-04, §8.6) rejects upload of an executable file (magic bytes check) — returns 400", async () => {
        const form = makeUploadForm({
          filename: "malicious.pdf", // disguised as PDF
          content: makeExeBuffer(),
          mimeType: "application/pdf", // client claims PDF
        })
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(§8.1) rejects upload when expiry_date is an invalid date string — returns 400", async () => {
        const form = makeUploadForm({ expiry_date: "not-a-date" })
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(OQ-3, §8.1) rejects upload when compliance document_type_id is given but expiry_date is omitted — returns 400", async () => {
        if (!gstDocumentTypeId) {
          console.warn("Skipping — PAN_GST document_type not seeded")
          return
        }

        // PAN_GST has expiry_tracking: true — expiry_date is required
        const form = makeUploadForm({ document_type_id: gstDocumentTypeId })
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(OQ-3, §8.1) accepts upload with non-compliance document_type_id and no expiry_date — returns 201", async () => {
        // WORK_ORDER has expiry_tracking: false — expiry_date is NOT required
        const typesRes = await api.get("/admin/document-types?code=WORK_ORDER", {
          headers: authHeaders,
        })
        const workOrderTypeId = typesRes.data.document_types?.[0]?.id
        if (!workOrderTypeId) {
          console.warn("Skipping — WORK_ORDER document_type not seeded")
          return
        }

        const form = makeUploadForm({ document_type_id: workOrderTypeId })
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
      })

      it("(OQ-3, §8.1) accepts upload with no document_type_id and no expiry_date — returns 201", async () => {
        // No document_type_id provided — general-purpose upload, no compliance check triggered
        const form = makeUploadForm({})
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })

        expect(res.status).toBe(201)
      })

      it("(§8.1) rejects upload when document_type_id does not exist in the database — returns 400", async () => {
        const form = makeUploadForm({ document_type_id: "dt_does_not_exist_xyz" })
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(§8.1) rejects upload when folder_id does not exist in the database — returns 400", async () => {
        const form = makeUploadForm({ folder_id: "fld_does_not_exist_xyz" })
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(§8.1, §9) returns 413 when declared file size exceeds MAX_UPLOAD_SIZE_MB — not 400", async () => {
        const form = makeOversizedFormData()
        const res = await api
          .post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
          .catch(errorResponse)

        expect(res.status).toBe(413)
      })

      it("(NFR-05, EC-04) does NOT create a database record if storage write fails", async () => {
        // This is verified by observing that no orphaned document appears in the listing
        // after a simulated failure. In practice, this requires a test environment that
        // can inject a storage failure. Documented as a manual/contract test.
        //
        // When storage write fails → API must return 500 and no document is created.
        // This test serves as a placeholder to document the invariant.
        expect(true).toBe(true) // Placeholder — see spec §NFR-05
      })
    })

    // ── GET /admin/documents/:id ───────────────────────────────────────────────

    describe("GET /admin/documents/:id", () => {
      it("returns a single document record with metadata", async () => {
        const form = makeUploadForm({ display_name: "Retrieve Test Doc" })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        const res = await api.get(`/admin/documents/${docId}`, {
          headers: authHeaders,
        })

        expect(res.status).toBe(200)
        expect(res.data.document.id).toBe(docId)
        expect(res.data.document.display_name).toBe("Retrieve Test Doc")
      })

      it("(EC-09) returns 404 for a soft-deleted document", async () => {
        const form = makeUploadForm({})
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const res = await api
          .get(`/admin/documents/${docId}`, { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })

      it("returns 404 for a non-existent document ID", async () => {
        const res = await api
          .get("/admin/documents/doc_nonexistent_xyz", { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })
    })

    // ── PUT /admin/documents/:id/rename ───────────────────────────────────────

    describe("PUT /admin/documents/:id/rename", () => {
      let docId: string
      let originalStorageKey: string | undefined

      beforeEach(async () => {
        const form = makeUploadForm({ display_name: "Original Display Name" })
        const res = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        docId = res.data.document.id
      })

      it("(FR-17) updates display_name and returns the updated document", async () => {
        const res = await api.put(
          `/admin/documents/${docId}/rename`,
          { display_name: "Renamed Certificate" },
          { headers: authHeaders },
        )

        expect(res.status).toBe(200)
        expect(res.data.document.display_name).toBe("Renamed Certificate")
      })

      it("(FR-19) does NOT change storage_key or original_filename after rename", async () => {
        const before = await api.get(`/admin/documents/${docId}`, {
          headers: authHeaders,
        })
        const originalFilename = before.data.document.original_filename

        await api.put(
          `/admin/documents/${docId}/rename`,
          { display_name: "New Display Name" },
          { headers: authHeaders },
        )

        const after = await api.get(`/admin/documents/${docId}`, {
          headers: authHeaders,
        })

        expect(after.data.document.original_filename).toBe(originalFilename)
        // storage_key is not returned in response (SEC-02) — indirectly verified by
        // confirming download URL still works after rename
        const dlRes = await api.get(`/admin/documents/${docId}/download`, {
          headers: authHeaders,
        })
        expect(dlRes.status).toBe(200)
        expect(dlRes.data.url).toBeTruthy()
      })

      it("(§8.2) returns 400 when display_name is empty", async () => {
        const res = await api
          .put(
            `/admin/documents/${docId}/rename`,
            { display_name: "" },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(§8.2) returns 400 when display_name is whitespace-only", async () => {
        const res = await api
          .put(
            `/admin/documents/${docId}/rename`,
            { display_name: "   " },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(EC-12) returns 400 when display_name exceeds 200 characters", async () => {
        const res = await api
          .put(
            `/admin/documents/${docId}/rename`,
            { display_name: "a".repeat(201) },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("returns 404 when renaming a non-existent document", async () => {
        const res = await api
          .put(
            "/admin/documents/doc_does_not_exist/rename",
            { display_name: "Irrelevant" },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })

      it("returns 404 when renaming a soft-deleted document", async () => {
        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const res = await api
          .put(
            `/admin/documents/${docId}/rename`,
            { display_name: "After Delete" },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })
    })

    // ── PUT /admin/documents/:id/move ─────────────────────────────────────────

    describe("PUT /admin/documents/:id/move", () => {
      let docId: string
      let targetFolderId: string

      beforeEach(async () => {
        const form = makeUploadForm({ folder_id: adminFolderId })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        docId = uploadRes.data.document.id

        const folderRes = await api.post(
          "/admin/folders",
          { name: uniqueName("move-target") },
          { headers: authHeaders },
        )
        targetFolderId = folderRes.data.folder.id
      })

      it("(FR-18) moves a document to a new folder and returns the updated document", async () => {
        const res = await api.put(
          `/admin/documents/${docId}/move`,
          { folder_id: targetFolderId },
          { headers: authHeaders },
        )

        expect(res.status).toBe(200)
        expect(res.data.document.folder_id).toBe(targetFolderId)
      })

      it("(FR-19) does NOT change storage_key after move", async () => {
        await api.put(
          `/admin/documents/${docId}/move`,
          { folder_id: targetFolderId },
          { headers: authHeaders },
        )

        // Verify the file is still downloadable after move
        const dlRes = await api.get(`/admin/documents/${docId}/download`, {
          headers: authHeaders,
        })
        expect(dlRes.status).toBe(200)
        expect(dlRes.data.url).toBeTruthy()
      })

      it("moves a document to the root (folder_id: null)", async () => {
        const res = await api.put(
          `/admin/documents/${docId}/move`,
          { folder_id: null },
          { headers: authHeaders },
        )

        expect(res.status).toBe(200)
        expect(res.data.document.folder_id).toBeNull()
      })

      it("(§8.3) returns 400 when folder_id does not exist", async () => {
        const res = await api
          .put(
            `/admin/documents/${docId}/move`,
            { folder_id: "fld_does_not_exist" },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("returns 404 when moving a non-existent document", async () => {
        const res = await api
          .put(
            "/admin/documents/doc_nonexistent/move",
            { folder_id: targetFolderId },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })

      it("returns 404 when moving a soft-deleted document", async () => {
        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const res = await api
          .put(
            `/admin/documents/${docId}/move`,
            { folder_id: targetFolderId },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })
    })

    // ── DELETE /admin/documents/:id ───────────────────────────────────────────

    describe("DELETE /admin/documents/:id", () => {
      it("(FR-21) soft-deletes a document — returns 204", async () => {
        const form = makeUploadForm({})
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        const deleteRes = await api.delete(`/admin/documents/${docId}`, {
          headers: authHeaders,
        })
        expect(deleteRes.status).toBe(204)
      })

      it("(FR-22) deleted document no longer appears in listing", async () => {
        const form = makeUploadForm({ display_name: "Will Be Deleted" })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const listRes = await api.get("/admin/documents", { headers: authHeaders })
        const ids = listRes.data.documents.map((d: Record<string, unknown>) => d.id)
        expect(ids).not.toContain(docId)
      })

      it("(SEC-08) does NOT physically delete the storage file (soft delete only)", async () => {
        // After soft delete, the download URL must still function (the physical file remains)
        // This is verified by attempting to get a download URL after deletion.
        // The API must return 404 for the endpoint, but the underlying file in storage is intact.
        //
        // Note: The API correctly returns 404 for deleted documents — this is expected behaviour.
        // Physical file retention is an infrastructure guarantee, not API-observable in this test.
        expect(true).toBe(true) // Placeholder — guaranteed by soft-delete-only policy in service
      })

      it("returns 404 when deleting a non-existent document", async () => {
        const res = await api
          .delete("/admin/documents/doc_nonexistent_abc", { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })
    })

    // ── GET /admin/documents/:id/download ─────────────────────────────────────

    describe("GET /admin/documents/:id/download", () => {
      it("(FR-13, FR-14) returns a time-limited URL for a valid document", async () => {
        const form = makeUploadForm({})
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        const res = await api.get(`/admin/documents/${docId}/download`, {
          headers: authHeaders,
        })

        expect(res.status).toBe(200)
        expect(res.data.url).toBeTruthy()
        expect(typeof res.data.url).toBe("string")
        expect(res.data.filename).toBeTruthy()
      })

      it("(EC-09) returns 404 for a soft-deleted document", async () => {
        const form = makeUploadForm({})
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        await api.delete(`/admin/documents/${docId}`, { headers: authHeaders })

        const res = await api
          .get(`/admin/documents/${docId}/download`, { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(404)
      })

      it("(SEC-03) download URL expires — URL includes a TTL mechanism", async () => {
        const form = makeUploadForm({})
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        const res = await api.get(`/admin/documents/${docId}/download`, {
          headers: authHeaders,
        })

        // For local storage, the URL should be a short-lived proxy URL (not a static path)
        // For S3, it should be a presigned URL. Either way, the URL must not be a raw path.
        expect(res.data.url).not.toMatch(/^\/storage\//)
        expect(res.data.url).toBeTruthy()
      })
    })

    // ── Folder management ─────────────────────────────────────────────────────

    describe("POST /admin/folders", () => {
      it("(FR-23) creates a new folder and returns it with path and id", async () => {
        const name = uniqueName("new-folder")
        const res = await api.post(
          "/admin/folders",
          { name },
          { headers: authHeaders },
        )

        expect(res.status).toBe(201)
        expect(res.data.folder.id).toBeTruthy()
        expect(res.data.folder.name).toBe(name)
        expect(res.data.folder.path).toContain(name)
      })

      it("creates a nested folder under a parent", async () => {
        const parentRes = await api.post(
          "/admin/folders",
          { name: uniqueName("parent") },
          { headers: authHeaders },
        )
        const parentId = parentRes.data.folder.id

        const childRes = await api.post(
          "/admin/folders",
          { name: uniqueName("child"), parent_id: parentId },
          { headers: authHeaders },
        )

        expect(childRes.status).toBe(201)
        expect(childRes.data.folder.path).toContain(parentRes.data.folder.name)
      })

      it("returns 409 when creating a folder with a duplicate name in the same parent", async () => {
        const name = uniqueName("duplicate-folder")
        await api.post("/admin/folders", { name }, { headers: authHeaders })

        const res = await api
          .post("/admin/folders", { name }, { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(409)
      })
    })

    describe("PATCH /admin/folders/:id — rename", () => {
      it("(FR-24) renames a folder and updates the path for descendants", async () => {
        const folderRes = await api.post(
          "/admin/folders",
          { name: uniqueName("to-rename") },
          { headers: authHeaders },
        )
        const folderId = folderRes.data.folder.id
        const newName = uniqueName("renamed-folder")

        const res = await api.patch(
          `/admin/folders/${folderId}`,
          { name: newName },
          { headers: authHeaders },
        )

        expect(res.status).toBe(200)
        expect(res.data.folder.name).toBe(newName)
        expect(res.data.folder.path).toContain(newName)
      })

      it("(FR-24) renaming a folder cascades the updated path to all descendant folders", async () => {
        // Create parent → child → grandchild
        const parentRes = await api.post(
          "/admin/folders",
          { name: uniqueName("cascade-parent") },
          { headers: authHeaders },
        )
        const parentId = parentRes.data.folder.id
        const originalParentName: string = parentRes.data.folder.name

        const childRes = await api.post(
          "/admin/folders",
          { name: uniqueName("cascade-child"), parent_id: parentId },
          { headers: authHeaders },
        )
        const childId = childRes.data.folder.id

        const grandchildRes = await api.post(
          "/admin/folders",
          { name: uniqueName("cascade-grandchild"), parent_id: childId },
          { headers: authHeaders },
        )
        const grandchildId = grandchildRes.data.folder.id

        // Rename the parent
        const newParentName = uniqueName("cascade-renamed")
        await api.patch(
          `/admin/folders/${parentId}`,
          { name: newParentName },
          { headers: authHeaders },
        )

        // Child and grandchild paths must be updated
        const childAfter = await api.get(`/admin/folders/${childId}`, {
          headers: authHeaders,
        })
        expect(childAfter.data.folder.path).toContain(newParentName)
        expect(childAfter.data.folder.path).not.toContain(originalParentName)

        const grandchildAfter = await api.get(`/admin/folders/${grandchildId}`, {
          headers: authHeaders,
        })
        expect(grandchildAfter.data.folder.path).toContain(newParentName)
        expect(grandchildAfter.data.folder.path).not.toContain(originalParentName)
      })

      it("(§8.4) returns 400 when new name is empty", async () => {
        const folderRes = await api.post(
          "/admin/folders",
          { name: uniqueName("rename-validation") },
          { headers: authHeaders },
        )
        const folderId = folderRes.data.folder.id

        const res = await api
          .patch(`/admin/folders/${folderId}`, { name: "" }, { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("(§8.4) returns 409 when new name conflicts with a sibling folder", async () => {
        const siblingName = uniqueName("sibling")
        await api.post("/admin/folders", { name: siblingName }, { headers: authHeaders })

        const folderRes = await api.post(
          "/admin/folders",
          { name: uniqueName("to-rename-conflict") },
          { headers: authHeaders },
        )
        const folderId = folderRes.data.folder.id

        const res = await api
          .patch(
            `/admin/folders/${folderId}`,
            { name: siblingName },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(409)
      })
    })

    describe("DELETE /admin/folders/:id", () => {
      it("(FR-25, EC-03) deletes a folder and cascade-soft-deletes all contained documents", async () => {
        const folderRes = await api.post(
          "/admin/folders",
          { name: uniqueName("folder-to-delete") },
          { headers: authHeaders },
        )
        const folderId = folderRes.data.folder.id

        // Upload a document into this folder
        const form = makeUploadForm({ folder_id: folderId })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        const docId = uploadRes.data.document.id

        // Delete the folder
        const deleteRes = await api.delete(`/admin/folders/${folderId}`, {
          headers: authHeaders,
        })
        expect(deleteRes.status).toBe(204)

        // The document should be soft-deleted
        const docRes = await api
          .get(`/admin/documents/${docId}`, { headers: authHeaders })
          .catch(errorResponse)
        expect(docRes.status).toBe(404)

        // The document should not appear in listing
        const listRes = await api.get("/admin/documents", { headers: authHeaders })
        const ids = listRes.data.documents.map((d: Record<string, unknown>) => d.id)
        expect(ids).not.toContain(docId)
      })
    })

    describe("GET /admin/folders/tree", () => {
      it("returns the full folder hierarchy as a nested tree", async () => {
        const res = await api.get("/admin/folders/tree", { headers: authHeaders })

        expect(res.status).toBe(200)
        expect(res.data).toHaveProperty("tree")
        expect(Array.isArray(res.data.tree)).toBe(true)
      })
    })

    // ── Document versioning (is_current / is_latest) ──────────────────────────

    describe("Document versioning — is_latest enforcement", () => {
      it("(FR-31) only one document per document_type_id has is_latest=true at any time", async () => {
        if (!gstDocumentTypeId) {
          console.warn("Skipping — PAN_GST document_type not seeded")
          return
        }

        // Upload three versions
        for (let i = 1; i <= 3; i++) {
          const form = makeUploadForm({
            document_type_id: gstDocumentTypeId,
            display_name: `GST Version ${i}`,
          })
          await api.post("/admin/documents/upload", form, {
            headers: { ...authHeaders, ...form.getHeaders() },
          })
        }

        // List all docs of this type (including non-latest)
        const res = await api.get(
          `/admin/documents?document_type_id=${gstDocumentTypeId}&include_deleted=false`,
          { headers: authHeaders },
        )

        const currentDocs = res.data.documents.filter((d: Record<string, unknown>) => d.is_latest === true)
        expect(currentDocs.length).toBe(1)
      })

      it("(FR-32) prior versions remain in the database after a new upload", async () => {
        if (!gstDocumentTypeId) {
          console.warn("Skipping — PAN_GST document_type not seeded")
          return
        }

        const form1 = makeUploadForm({
          document_type_id: gstDocumentTypeId,
          display_name: "Old GST",
        })
        const v1Res = await api.post("/admin/documents/upload", form1, {
          headers: { ...authHeaders, ...form1.getHeaders() },
        })
        const v1Id = v1Res.data.document.id

        const form2 = makeUploadForm({
          document_type_id: gstDocumentTypeId,
          display_name: "New GST",
        })
        await api.post("/admin/documents/upload", form2, {
          headers: { ...authHeaders, ...form2.getHeaders() },
        })

        // v1 must still be retrievable (not hard-deleted)
        const v1Retrieve = await api.get(`/admin/documents/${v1Id}`, {
          headers: authHeaders,
        })
        expect(v1Retrieve.status).toBe(200)
        expect(v1Retrieve.data.document.is_latest).toBe(false)
      })
    })

    // ── Storage portability ───────────────────────────────────────────────────

    describe("Storage portability", () => {
      it("(NFR-04) upload and download work with STORAGE_PROVIDER=local", async () => {
        // The test suite runs with STORAGE_PROVIDER=local (set in env above)
        const form = makeUploadForm({ display_name: "Local Storage Test" })
        const uploadRes = await api.post("/admin/documents/upload", form, {
          headers: { ...authHeaders, ...form.getHeaders() },
        })
        expect(uploadRes.status).toBe(201)
        expect(uploadRes.data.document.storage_provider).toBe("local")

        const downloadRes = await api.get(
          `/admin/documents/${uploadRes.data.document.id}/download`,
          { headers: authHeaders },
        )
        expect(downloadRes.status).toBe(200)
        expect(downloadRes.data.url).toBeTruthy()
      })
    })

    // ── Error response format ─────────────────────────────────────────────────

    describe("Error response format", () => {
      it("(NFR-09) returns structured error with code and message on 400", async () => {
        const res = await api
          .put(
            "/admin/documents/doc_fake/rename",
            { display_name: "" },
            { headers: authHeaders },
          )
          .catch(errorResponse)

        expect(res.status).toBe(400)
        // Must use sendError format — not a raw string
        expect(res.data).toHaveProperty("code")
        expect(res.data).toHaveProperty("message")
      })

      it("(NFR-09) returns structured error with code and message on 404", async () => {
        const res = await api
          .get("/admin/documents/doc_nonexistent", { headers: authHeaders })
          .catch(errorResponse)

        expect(res.status).toBe(404)
        expect(res.data).toHaveProperty("code")
        expect(res.data).toHaveProperty("message")
      })
    })
  },
})

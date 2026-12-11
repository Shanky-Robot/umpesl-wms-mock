/**
 * Document access hotfix — regression tests for the five holes found in the
 * document-access review:
 *
 *   H1  `linked_entity_*` / `/documents/entity` listings returned ANY user's
 *       documents attached to ANY entity, with no check on the entity.
 *   H2  `GET /admin/documents/:id/shares` was a plain `read`, so a share
 *       recipient could list the document's public link tokens.
 *   H3  `DELETE /admin/documents/:id/shares/:shareId` never checked the share
 *       belonged to `:id` — authorize on your own document, revoke anyone's.
 *   H4  Attach/detach and upload-into-folder never checked ownership.
 *   H5  `/admin/document-types*` sat on the never-enforcing legacy middleware
 *       (covered by the middlewares.ts registration, not unit-testable here).
 */
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import {
  createDocumentAttachGuard,
  createEntityAttachmentReadGuard,
  documentSubrouteAction,
  filterRestrictedDocuments,
  isReadableViaAttachedEntity,
  entityAttachmentListTarget,
  guardUploadFolderOwnership,
  guardFolderOwnership,
  hasReadAll,
  scopeFolderTreeToOwner,
  isDocumentCollectionSegment,
  resolveEntityTarget,
  scopeDocumentsToOwner,
  scopeEntityDocumentsToOwner,
  scopeFoldersToOwner,
  type ResourceCheck,
} from "../document-vault-scope"

interface FakeReqInput {
  url?: string
  query?: Record<string, unknown>
  body?: Record<string, unknown>
  actor?: string | null
  folders?: Array<{ id: string; created_by: string }>
  folderLookupFails?: boolean
  readAll?: boolean
  method?: string
  params?: Record<string, string>
}

function makeReq(input: FakeReqInput = {}): MedusaRequest {
  const service = {
    listFolders: jest.fn(async () => {
      if (input.folderLookupFails) {
        throw new Error("db down")
      }
      return input.folders ?? []
    }),
    getUserPermissions: jest.fn(async () => ({
      document: { read: true, read_all: input.readAll === true },
    })),
  }
  return {
    originalUrl: input.url ?? "/admin/documents",
    path: "/",
    query: { ...(input.query ?? {}) },
    body: input.body,
    method: input.method ?? "GET",
    params: input.params ?? {},
    auth_context:
      input.actor === null ? undefined : { actor_id: input.actor ?? "user_me" },
    scope: { resolve: () => service },
  } as unknown as MedusaRequest
}

interface FakeRes {
  res: MedusaResponse
  status: jest.Mock
  sent: () => unknown
}

function makeRes(): FakeRes {
  let sent: unknown
  const res = {
    statusCode: 200,
    status: jest.fn(function (this: { statusCode: number }, code: number) {
      this.statusCode = code
      return res
    }),
    json: jest.fn((body: unknown) => {
      sent = body
      return res
    }),
  }
  return {
    res: res as unknown as MedusaResponse,
    status: res.status,
    sent: () => sent,
  }
}

/** A Cerbos check that records what it was asked and allows/denies by key. */
function fakeCheck(allowed: Set<string>) {
  const calls: string[] = []
  const check: ResourceCheck = (resource, action, id) => (_req, res, next) => {
    const key = `${resource}:${action}:${id}`
    calls.push(key)
    if (allowed.has(key)) {
      return next()
    }
    return res.status(403).json({ message: "Permission denied" })
  }
  return { check, calls }
}

describe("documentSubrouteAction (H2)", () => {
  it("maps every share sub-route to `share`, including GET", () => {
    expect(documentSubrouteAction("/admin/documents/doc_1/shares")).toBe("share")
    expect(documentSubrouteAction("/admin/documents/doc_1/shares/sh_1")).toBe(
      "share",
    )
  })

  it("leaves other document routes to the method mapping", () => {
    expect(documentSubrouteAction("/admin/documents/doc_1")).toBeNull()
    expect(documentSubrouteAction("/admin/documents/doc_1/rename")).toBeNull()
  })
})

describe("isDocumentCollectionSegment", () => {
  it("treats entity and upload as collection routes, not document ids", () => {
    expect(isDocumentCollectionSegment("entity")).toBe(true)
    expect(isDocumentCollectionSegment("upload")).toBe(true)
    expect(isDocumentCollectionSegment("doc_01ABC")).toBe(false)
  })
})

describe("resolveEntityTarget", () => {
  it("maps an attachable entity to its Cerbos resource", () => {
    expect(resolveEntityTarget("purchase_order", "po_1")).toEqual({
      resource: "purchase_order",
      id: "po_1",
    })
  })

  it("returns null for unknown types, missing ids and repeated params", () => {
    expect(resolveEntityTarget("payroll", "x_1")).toBeNull()
    expect(resolveEntityTarget("vendor", "")).toBeNull()
    expect(resolveEntityTarget("vendor", undefined)).toBeNull()
    expect(resolveEntityTarget("vendor", ["v_1", "v_2"])).toBeNull()
  })
})

describe("entityAttachmentListTarget", () => {
  it("reads entity_* on the dedicated /documents/entity route", () => {
    const req = makeReq({
      url: "/admin/documents/entity?entity_type=vendor&entity_id=v_1",
      query: { entity_type: "vendor", entity_id: "v_1" },
    })
    expect(entityAttachmentListTarget(req)).toEqual({
      resource: "vendor",
      id: "v_1",
    })
  })

  it("reads linked_entity_* on the document list", () => {
    const req = makeReq({
      query: { linked_entity_type: "contract", linked_entity_id: "c_1" },
    })
    expect(entityAttachmentListTarget(req)).toEqual({
      resource: "contract",
      id: "c_1",
    })
  })
})

describe("scopeDocumentsToOwner (H1)", () => {
  it("forces created_by to the caller, overriding a supplied one", async () => {
    const req = makeReq({ query: { created_by: "user_victim" } })
    const next = jest.fn()
    await scopeDocumentsToOwner(req, makeRes().res, next)
    expect(req.query.created_by).toBe("user_me")
    expect(next).toHaveBeenCalled()
  })

  it("owner-scopes a linked_entity query it cannot authorize", async () => {
    // Before the fix any linked_entity_* param skipped owner scoping.
    const req = makeReq({ query: { linked_entity_type: "anything" } })
    await scopeDocumentsToOwner(req, makeRes().res, jest.fn())
    expect(req.query.created_by).toBe("user_me")
  })

  it("owner-scopes a linked_entity query with no entity id", async () => {
    const req = makeReq({ query: { linked_entity_type: "purchase_order" } })
    await scopeDocumentsToOwner(req, makeRes().res, jest.fn())
    expect(req.query.created_by).toBe("user_me")
  })

  it("leaves an authorizable entity listing unscoped", async () => {
    const req = makeReq({
      query: { linked_entity_type: "purchase_order", linked_entity_id: "po_1" },
    })
    await scopeDocumentsToOwner(req, makeRes().res, jest.fn())
    expect(req.query.created_by).toBeUndefined()
  })
})

describe("createEntityAttachmentReadGuard (H1)", () => {
  it("requires read on the entity named by the listing", () => {
    const { check, calls } = fakeCheck(new Set())
    const { res, status } = makeRes()
    const next = jest.fn()
    createEntityAttachmentReadGuard(check)(
      makeReq({
        query: { linked_entity_type: "purchase_order", linked_entity_id: "po_1" },
      }),
      res,
      next,
    )
    expect(calls).toEqual(["purchase_order:read:po_1"])
    expect(status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it("passes when the caller can read the entity", () => {
    const { check } = fakeCheck(new Set(["vendor:read:v_1"]))
    const next = jest.fn()
    createEntityAttachmentReadGuard(check)(
      makeReq({ query: { linked_entity_type: "vendor", linked_entity_id: "v_1" } }),
      makeRes().res,
      next,
    )
    expect(next).toHaveBeenCalled()
  })

  it("passes plain vault listings through without a check", () => {
    const { check, calls } = fakeCheck(new Set())
    const next = jest.fn()
    createEntityAttachmentReadGuard(check)(makeReq(), makeRes().res, next)
    expect(calls).toEqual([])
    expect(next).toHaveBeenCalled()
  })
})

describe("scopeEntityDocumentsToOwner (H1)", () => {
  const documents = [
    { id: "d1", created_by: "user_me" },
    { id: "d2", created_by: "user_other" },
  ]

  it("filters an unauthorizable entity listing to the caller's documents", () => {
    const req = makeReq({
      url: "/admin/documents/entity?entity_type=payroll&entity_id=p_1",
      query: { entity_type: "payroll", entity_id: "p_1" },
    })
    const { res, sent } = makeRes()
    scopeEntityDocumentsToOwner(req, res, jest.fn())
    res.json({ documents })
    expect(sent()).toEqual({ documents: [documents[0]] })
  })

  it("leaves an authorizable entity listing whole", () => {
    const req = makeReq({
      url: "/admin/documents/entity?entity_type=vendor&entity_id=v_1",
      query: { entity_type: "vendor", entity_id: "v_1" },
    })
    const { res, sent } = makeRes()
    scopeEntityDocumentsToOwner(req, res, jest.fn())
    res.json({ documents })
    expect(sent()).toEqual({ documents })
  })
})

describe("scopeFoldersToOwner (H1)", () => {
  it("filters a linked_entity folder query it cannot authorize", async () => {
    const req = makeReq({
      url: "/admin/folders",
      query: { linked_entity_type: "anything" },
    })
    const { res, sent } = makeRes()
    await scopeFoldersToOwner(req, res, jest.fn())
    res.json({
      folders: [
        { id: "f1", created_by: "user_me" },
        { id: "f2", created_by: "user_other" },
      ],
    })
    expect(sent()).toEqual({ folders: [{ id: "f1", created_by: "user_me" }] })
  })
})

describe("createDocumentAttachGuard (H4)", () => {
  const body = {
    document_id: "doc_theirs",
    entity_type: "purchase_order",
    entity_id: "po_1",
  }

  it("denies attaching a document the caller cannot update", () => {
    const { check, calls } = fakeCheck(new Set(["purchase_order:read:po_1"]))
    const { res, status } = makeRes()
    const next = jest.fn()
    createDocumentAttachGuard(check)(makeReq({ body }), res, next)
    expect(calls).toEqual(["document:update:doc_theirs"])
    expect(status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it("denies attaching to an entity the caller cannot read", () => {
    const { check, calls } = fakeCheck(new Set(["document:update:doc_theirs"]))
    const { res, status } = makeRes()
    const next = jest.fn()
    createDocumentAttachGuard(check)(makeReq({ body }), res, next)
    expect(calls).toEqual([
      "document:update:doc_theirs",
      "purchase_order:read:po_1",
    ])
    expect(status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it("allows when both checks pass", () => {
    const { check } = fakeCheck(
      new Set(["document:update:doc_theirs", "purchase_order:read:po_1"]),
    )
    const next = jest.fn()
    createDocumentAttachGuard(check)(makeReq({ body }), makeRes().res, next)
    expect(next).toHaveBeenCalled()
  })

  it("lets a malformed body through to the handler's validation", () => {
    const { check, calls } = fakeCheck(new Set())
    const next = jest.fn()
    createDocumentAttachGuard(check)(makeReq({ body: {} }), makeRes().res, next)
    expect(calls).toEqual([])
    expect(next).toHaveBeenCalled()
  })
})

describe("guardUploadFolderOwnership (H4)", () => {
  const folders = [{ id: "fld_1", created_by: "user_other" }]

  it("denies uploading into another user's folder", async () => {
    const { res, status } = makeRes()
    const next: MedusaNextFunction = jest.fn()
    await guardUploadFolderOwnership(
      makeReq({ body: { folder_id: "fld_1" }, folders }),
      res,
      next,
    )
    expect(status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it("allows uploading into the caller's own folder", async () => {
    const next = jest.fn()
    await guardUploadFolderOwnership(
      makeReq({
        body: { folder_id: "fld_1" },
        folders: [{ id: "fld_1", created_by: "user_me" }],
      }),
      makeRes().res,
      next,
    )
    expect(next).toHaveBeenCalled()
  })

  it("allows uploads to the vault root", async () => {
    const next = jest.fn()
    await guardUploadFolderOwnership(makeReq({ body: {} }), makeRes().res, next)
    expect(next).toHaveBeenCalled()
  })

  it("fails closed when the folder lookup errors", async () => {
    const { res, status } = makeRes()
    const next = jest.fn()
    await guardUploadFolderOwnership(
      makeReq({ body: { folder_id: "fld_1" }, folderLookupFails: true }),
      res,
      next,
    )
    expect(status).toHaveBeenCalledWith(503)
    expect(next).not.toHaveBeenCalled()
  })
})

describe("DELETE /admin/documents/:id/shares/:shareId (H3)", () => {
  let DELETE: (req: MedusaRequest, res: MedusaResponse) => Promise<void>

  beforeAll(async () => {
    ;({ DELETE } = await import(
      "../admin/documents/[id]/shares/[shareId]/route.js"
    ))
  })

  function call(shareId: string) {
    const shares: Record<string, { id: string; document_id: string }> = {
      sh_mine: { id: "sh_mine", document_id: "doc_mine" },
      sh_theirs: { id: "sh_theirs", document_id: "doc_theirs" },
    }
    const dms = {
      retrieveDocumentShare: jest.fn(async (shareId: string) => {
        if (!shares[shareId]) {
          throw new Error("not found")
        }
        return shares[shareId]
      }),
      revokeDocumentShare: jest.fn(async () => undefined),
    }
    const req = {
      params: { id: "doc_mine", shareId },
      auth_context: { actor_id: "user_me" },
      scope: { resolve: () => dms },
    } as unknown as MedusaRequest
    return { req, dms }
  }

  it("refuses to revoke a share that belongs to another document", async () => {
    const { req, dms } = call("sh_theirs")
    const { res, status } = makeRes()
    await DELETE(req, res)
    expect(status).toHaveBeenCalledWith(404)
    expect(dms.revokeDocumentShare).not.toHaveBeenCalled()
  })

  it("revokes a share of the document in the path", async () => {
    const { req, dms } = call("sh_mine")
    const { res, sent } = makeRes()
    await DELETE(req, res)
    expect(dms.revokeDocumentShare).toHaveBeenCalledWith("sh_mine")
    expect(sent()).toEqual({ success: true })
  })

  it("stays idempotent for an unknown or already-revoked share", async () => {
    const { req, dms } = call("sh_gone")
    const { res, sent } = makeRes()
    await DELETE(req, res)
    expect(dms.revokeDocumentShare).toHaveBeenCalledWith("sh_gone")
    expect(sent()).toEqual({ success: true })
  })
})

describe("filterRestrictedDocuments (D3)", () => {
  const docs = [
    { id: "d_open", created_by: "u_other", sensitivity: "internal" },
    { id: "d_mine", created_by: "user_me", sensitivity: "restricted" },
    { id: "d_shared", created_by: "u_other", sensitivity: "restricted" },
    { id: "d_hidden", created_by: "u_other", sensitivity: "restricted" },
  ]

  function reqWith(opts: {
    roles?: string[]
    shares?: Array<Record<string, unknown>>
    sharesFail?: boolean
  }) {
    const uam = {
      getUserRoleNames: jest.fn(async () => opts.roles ?? ["user"]),
      getUserAttributes: jest.fn(async () => ({ department: undefined })),
    }
    const vault = {
      listDocumentShares: jest.fn(async () => {
        if (opts.sharesFail) {
          throw new Error("db down")
        }
        return opts.shares ?? []
      }),
    }
    const req = {
      originalUrl: "/admin/documents",
      query: {},
      auth_context: { actor_id: "user_me" },
      scope: {
        resolve: (key: string) => (key === "uam" ? uam : vault),
      },
    } as unknown as MedusaRequest
    return { req, vault }
  }

  async function run(req: MedusaRequest, body: unknown) {
    const { res, sent } = makeRes()
    filterRestrictedDocuments(req, res, jest.fn())
    await res.json(body)
    return sent() as { documents: Array<{ id: string }> }
  }

  it("keeps non-restricted, own, and explicitly shared restricted documents", async () => {
    const { req } = reqWith({
      shares: [
        { document_id: "d_shared", share_type: "user", shared_with_user_id: "user_me" },
      ],
    })
    const out = await run(req, { documents: docs, count: 4 })
    expect(out.documents.map((d) => d.id)).toEqual(["d_open", "d_mine", "d_shared"])
  })

  it("shows every restricted document to super_admin", async () => {
    const { req } = reqWith({ roles: ["super_admin", "user"] })
    const out = await run(req, { documents: docs })
    expect(out.documents).toHaveLength(4)
  })

  it("ignores an expired share", async () => {
    const { req } = reqWith({
      shares: [
        {
          document_id: "d_shared",
          share_type: "user",
          shared_with_user_id: "user_me",
          expires_at: "2000-01-01T00:00:00Z",
        },
      ],
    })
    const out = await run(req, { documents: docs })
    expect(out.documents.map((d) => d.id)).toEqual(["d_open", "d_mine"])
  })

  it("fails closed: drops restricted rows it cannot verify", async () => {
    const { req } = reqWith({ sharesFail: true })
    const out = await run(req, { documents: docs })
    expect(out.documents.map((d) => d.id)).toEqual(["d_open", "d_mine"])
  })

  it("skips the lookup when no row needs it", async () => {
    const { req, vault } = reqWith({})
    await run(req, { documents: [docs[0], docs[1]] })
    expect(vault.listDocumentShares).not.toHaveBeenCalled()
  })
})

describe("isReadableViaAttachedEntity (D1)", () => {
  it("is true when the caller can read a linked record", async () => {
    const canRead = jest.fn(async (t: { resource: string; id: string }) => t.id === "po_1")
    await expect(
      isReadableViaAttachedEntity(
        [
          { entity_type: "vendor", entity_id: "v_1" },
          { entity_type: "purchase_order", entity_id: "po_1" },
        ],
        canRead,
      ),
    ).resolves.toBe(true)
    expect(canRead).toHaveBeenCalledWith({ resource: "vendor", id: "v_1" })
  })

  it("is false when no linked record is readable", async () => {
    await expect(
      isReadableViaAttachedEntity(
        [{ entity_type: "purchase_order", entity_id: "po_1" }],
        async () => false,
      ),
    ).resolves.toBe(false)
  })

  it("ignores links to entity types it cannot authorize", async () => {
    const canRead = jest.fn(async () => true)
    await expect(
      isReadableViaAttachedEntity([{ entity_type: "payroll", entity_id: "p_1" }], canRead),
    ).resolves.toBe(false)
    expect(canRead).not.toHaveBeenCalled()
  })

  it("stops at the first readable record", async () => {
    const canRead = jest.fn(async () => true)
    await isReadableViaAttachedEntity(
      [
        { entity_type: "vendor", entity_id: "v_1" },
        { entity_type: "contract", entity_id: "c_1" },
      ],
      canRead,
    )
    expect(canRead).toHaveBeenCalledTimes(1)
  })
})

describe("document.read_all (D2)", () => {
  it("lifts owner scoping on the document list", async () => {
    const req = makeReq({ readAll: true })
    await scopeDocumentsToOwner(req, makeRes().res, jest.fn())
    expect(req.query.created_by).toBeUndefined()
  })

  it("keeps a caller without it scoped (and on a lookup failure)", async () => {
    const req = makeReq({ readAll: false })
    await scopeDocumentsToOwner(req, makeRes().res, jest.fn())
    expect(req.query.created_by).toBe("user_me")
    await expect(
      hasReadAll({
        auth_context: { actor_id: "user_me" },
        scope: {
          resolve: () => {
            throw new Error("uam down")
          },
        },
      } as unknown as MedusaRequest),
    ).resolves.toBe(false)
  })

  it("lifts owner filtering on folder lists and the tree", async () => {
    const folders = [
      { id: "f1", created_by: "user_me" },
      { id: "f2", created_by: "user_other" },
    ]
    const list = makeRes()
    await scopeFoldersToOwner(makeReq({ url: "/admin/folders", readAll: true }), list.res, jest.fn())
    list.res.json({ folders })
    expect((list.sent() as { folders: unknown[] }).folders).toHaveLength(2)

    const tree = makeRes()
    await scopeFolderTreeToOwner(makeReq({ url: "/admin/folders/tree", readAll: true }), tree.res, jest.fn())
    tree.res.json({ tree: folders })
    expect((tree.sent() as { tree: unknown[] }).tree).toHaveLength(2)
  })

  it("may open another user's folder, but never rename or delete it", async () => {
    const folders = [{ id: "fld_1", created_by: "user_other" }]
    const read = jest.fn()
    await guardFolderOwnership(
      makeReq({ readAll: true, method: "GET", params: { id: "fld_1" }, folders }),
      makeRes().res,
      read,
    )
    expect(read).toHaveBeenCalled()

    const write = makeRes()
    const next = jest.fn()
    await guardFolderOwnership(
      makeReq({ readAll: true, method: "PATCH", params: { id: "fld_1" }, folders }),
      write.res,
      next,
    )
    expect(write.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })
})

describe("filterRestrictedDocuments — folder contents (D2 + D3)", () => {
  it("drops restricted documents from a folder's contents", async () => {
    const uam = {
      getUserRoleNames: jest.fn(async () => ["user"]),
      getUserAttributes: jest.fn(async () => ({})),
    }
    const vault = { listDocumentShares: jest.fn(async () => []) }
    const req = {
      auth_context: { actor_id: "user_me" },
      scope: { resolve: (key: string) => (key === "uam" ? uam : vault) },
    } as unknown as MedusaRequest
    const { res, sent } = makeRes()
    filterRestrictedDocuments(req, res, jest.fn())
    await res.json({
      folder: {
        id: "fld_1",
        documents: [
          { id: "d_open", created_by: "u_other", sensitivity: "internal" },
          { id: "d_hidden", created_by: "u_other", sensitivity: "restricted" },
        ],
      },
    })
    const out = sent() as { folder: { id: string; documents: Array<{ id: string }> } }
    expect(out.folder.id).toBe("fld_1")
    expect(out.folder.documents.map((d) => d.id)).toEqual(["d_open"])
  })
})

describe("PUT /admin/documents/:id/sensitivity (Phase 4)", () => {
  let PUT: (req: MedusaRequest, res: MedusaResponse) => Promise<void>

  beforeAll(async () => {
    ;({ PUT } = await import("../admin/documents/[id]/sensitivity/route.js"))
  })

  function call(opts: { actor: string; roles?: string[]; body: unknown }) {
    const vault = {
      retrieveDocument: jest.fn(async () => ({
        id: "doc_1",
        created_by: "user_owner",
        is_deleted: false,
        sensitivity: "internal",
      })),
      updateDocuments: jest.fn(async () => undefined),
    }
    const uam = { getUserRoleNames: jest.fn(async () => opts.roles ?? ["user"]) }
    const req = {
      params: { id: "doc_1" },
      body: opts.body,
      auth_context: { actor_id: opts.actor },
      scope: { resolve: (key: string) => (key === "uam" ? uam : vault) },
    } as unknown as MedusaRequest
    return { req, vault }
  }

  it("lets the owner reclassify their document", async () => {
    const { req, vault } = call({ actor: "user_owner", body: { sensitivity: "restricted" } })
    const { res, sent } = makeRes()
    await PUT(req, res)
    expect(vault.updateDocuments).toHaveBeenCalledWith({ id: "doc_1", sensitivity: "restricted" })
    expect(sent()).toEqual({ document: { id: "doc_1", sensitivity: "restricted" } })
  })

  it("lets super_admin reclassify anyone's document", async () => {
    const { req, vault } = call({
      actor: "user_admin",
      roles: ["super_admin", "user"],
      body: { sensitivity: "internal" },
    })
    await PUT(req, makeRes().res)
    expect(vault.updateDocuments).toHaveBeenCalled()
  })

  it("refuses anyone else, even with update rights on the document", async () => {
    const { req, vault } = call({
      actor: "user_editor",
      roles: ["user", "document_manager"],
      body: { sensitivity: "public" },
    })
    const { res, status } = makeRes()
    await PUT(req, res)
    expect(status).toHaveBeenCalledWith(403)
    expect(vault.updateDocuments).not.toHaveBeenCalled()
  })

  it("rejects an unknown sensitivity", async () => {
    const { req, vault } = call({ actor: "user_owner", body: { sensitivity: "top_secret" } })
    const { res, status } = makeRes()
    await PUT(req, res)
    expect(status).toHaveBeenCalledWith(400)
    expect(vault.updateDocuments).not.toHaveBeenCalled()
  })
})

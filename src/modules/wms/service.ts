import type { InferTypeOf } from "@medusajs/framework/types"
import { generateEntityId, MedusaError, MedusaService } from "@medusajs/framework/utils"
import {
  assertCreatableInScope,
  assertInScopePaths,
  assertSameTenant,
  getTenantContext,
  isInCurrentScope,
  isWithinScopePath,
  joinScopePath,
  requireScopePaths,
  requireTenantScope,
  scopeToScopePaths,
  scopeToTenant,
  stampTenant,
} from "@cortex/tenancy"

import {
  assertAwaitingApproval,
  assertChecker,
  assertCircleEditable,
  assertDiscardable,
  assertSubmittable,
  assertUlbActive,
  assertUlbAwaitingApproval,
  assertUlbMappingEditable,
  assertCodeUnused,
  type Checker,
  networkCode,
  normalizeCode,
  sameName,
} from "./circle-rules"
import {
  Circle,
  CircleStatus,
  Consumer,
  Dma,
  SmartMeter,
  SubDma,
  Ulb,
  UlbStatus,
} from "./models"
import type {
  CreateCircleInput,
  CreateConsumerInput,
  CreateDmaInput,
  CreateMeterInput,
  CreateSubDmaInput,
  CreateUlbInput,
  ListPage,
  UpdateCircleInput,
  UpdateConsumerInput,
  UpdateDmaInput,
  UpdateMeterInput,
  UpdateSubDmaInput,
  UpdateUlbInput,
} from "./types"

export type CircleRecord = InferTypeOf<typeof Circle>
export type UlbRecord = InferTypeOf<typeof Ulb>
export type DmaRecord = InferTypeOf<typeof Dma>
export type SubDmaRecord = InferTypeOf<typeof SubDma>
export type ConsumerRecord = InferTypeOf<typeof Consumer>
export type SmartMeterRecord = InferTypeOf<typeof SmartMeter>

/** The kinds of node a scope can be assigned at, below the Project. */
export type NetworkNodeKind = "circle" | "ulb" | "dma" | "sub_dma"

/** What a context-only (ancestor) node exposes. */
export interface NodeIdentity {
  id: string
  tenant_id: string
  code: string
  name: string
  scope_path: string
}

/**
 * A network node as listed to the current user. `in_scope: false` marks a
 * node shown only as context — an ancestor of the user's own nodes (the DMA
 * containing their Sub-DMA) — reduced to its identity, never its details.
 */
export type ListedNode<R> = (R & { in_scope: true }) | (NodeIdentity & { in_scope: false })

/**
 * A Circle or ULB as listed: the whole row (the hierarchy itself is not
 * business data), with `in_scope: false` for one shown only as context —
 * the Circle of a ULB Admin's ULB.
 */
export type ListedLevel<R> = R & { in_scope: boolean }

/** A node by id, as needed to turn picked node ids into scope paths. */
export interface NetworkNode {
  id: string
  tenant_id: string
  scope_path: string
  kind: NetworkNodeKind
  /** For a ULB: whether it is active (only active ULBs take people). */
  active: boolean
}

/**
 * The WMS water-network registry of a Project (the tenant): its Circles and
 * ULBs, and their DMAs, Sub-DMAs, consumers and smart meters.
 *
 * Routes call ONLY the `*Scoped` methods. Each reads the request's tenant
 * context (`@cortex/tenancy`), at two levels:
 *
 * - **Project** — lists are forced to the user's Project, creates are
 *   stamped with it, another Project's record is NOT FOUND, and there is no
 *   cross-Project mode (SRS DL-19).
 * - **Scope** — a user assigned to Circles, ULBs, DMAs or Sub-DMAs sees only
 *   records at or under them (plus their ancestors, for orientation), gets
 *   NOT FOUND for anything else, and can create or move records only inside
 *   them. Every row carries a `scope_path` (`circle/ulb/dma/sub-dma` ids) the
 *   service sets and keeps current; clients never send it.
 *
 * Circles and ULBs follow the one-time approval in `circle-rules.ts`.
 *
 * The generated CRUD (`listDmas`, `retrieveDma`, …) is unscoped and reserved
 * for platform-level code: the authorization attribute loader (which must see
 * a record's true Project and path), the meter-registry lookup used by
 * ingestion, and the scripts.
 */
export default class WmsModuleService extends MedusaService({
  Circle,
  Ulb,
  Dma,
  SubDma,
  Consumer,
  SmartMeter,
}) {
  // ── Circle ──────────────────────────────────────────────────────────────

  /** Circles in scope, plus the Circle of a ULB-or-below user, as context. */
  async listCirclesScoped(
    filters: Record<string, unknown> = {},
    page: ListPage = {}
  ): Promise<[ListedLevel<CircleRecord>[], number]> {
    const [rows, count] = await this.listAndCountCircles(
      scopeToTenant(scopeToScopePaths(filters, { includeAncestors: true })),
      { ...page, order: { code: "ASC" } }
    )
    return [rows.map(listedLevel), count]
  }

  /** A Circle in scope or above it; anything else is not found. */
  async retrieveCircleScoped(id: string): Promise<CircleRecord> {
    return await this.retrieveLevel(
      assertSameTenant(await orNotFound(this.retrieveCircle(id), "Circle"), "Circle"),
      "Circle"
    )
  }

  /** A new draft Circle — set up by users of the whole Project (BR-H-06/07). */
  async createCircleScoped(input: CreateCircleInput): Promise<CircleRecord> {
    requireWholeProject("set up Circles")
    const code = normalizeCode(input.code)
    await this.assertLevelUnique("circle", { code, name: input.name })
    const id = generateEntityId(undefined, "circ")
    return await this.createCircles(
      stampTenant({ ...input, id, code, scope_path: joinScopePath(null, id) })
    )
  }

  /** Rename a Circle (always), or change its code (draft only). */
  async updateCircleScoped(id: string, patch: UpdateCircleInput): Promise<CircleRecord> {
    requireWholeProject("change Circles")
    const circle = await this.retrieveCircleScoped(id)
    const code = patch.code === undefined ? undefined : normalizeCode(patch.code)
    if (code !== undefined && code !== circle.code) {
      assertCircleEditable(circle, "code")
    }
    await this.assertLevelUnique("circle", { code, name: patch.name }, id)
    return await this.updateCircles({ id, ...patch, ...(code ? { code } : {}) })
  }

  /** Throw away a draft Circle and its (pending) ULBs. */
  async discardCircleScoped(id: string): Promise<void> {
    requireWholeProject("discard Circles")
    assertDiscardable(await this.retrieveCircleScoped(id))
    const ulbs = await this.listUlbs({ circle_id: id }, { select: ["id"], take: null })
    if (ulbs.length > 0) await this.softDeleteUlbs(ulbs.map((u) => u.id))
    await this.softDeleteCircles(id)
  }

  /** Send a draft Circle and its ULB list for approval; `makerId` submits it. */
  async submitCircleScoped(id: string, makerId: string): Promise<CircleRecord> {
    requireWholeProject("submit Circles")
    const circle = await this.retrieveCircleScoped(id)
    const [, ulbCount] = await this.listAndCountUlbs({ circle_id: id }, { take: 1 })
    assertSubmittable(circle, ulbCount)
    return await this.updateCircles({
      id,
      status: CircleStatus.SUBMITTED,
      submitted_by: makerId,
      submitted_at: new Date(),
      rejection_reason: null,
    })
  }

  /**
   * Approve a submitted Circle: it is locked for good, and its ULBs go live.
   *
   * @param checkerId - Never the maker (E-RA-08).
   */
  async approveCircleScoped(id: string, checkerId: string): Promise<CircleRecord> {
    const circle = await this.retrieveCircleScoped(id)
    assertAwaitingApproval(circle)
    assertChecker(currentChecker(checkerId), circle.submitted_by, circle.scope_path)
    const now = new Date()
    const ulbs = await this.listUlbs({ circle_id: id }, { select: ["id"], take: null })
    if (ulbs.length > 0) {
      await this.updateUlbs(
        ulbs.map((u) => ({
          id: u.id,
          status: UlbStatus.ACTIVE,
          approved_by: checkerId,
          approved_at: now,
        }))
      )
    }
    return await this.updateCircles({
      id,
      status: CircleStatus.APPROVED,
      approved_by: checkerId,
      approved_at: now,
    })
  }

  /** Send a submitted Circle back to draft, with the checker's reason. */
  async rejectCircleScoped(id: string, checkerId: string, reason: string): Promise<CircleRecord> {
    const circle = await this.retrieveCircleScoped(id)
    assertAwaitingApproval(circle)
    assertChecker(currentChecker(checkerId), circle.submitted_by, circle.scope_path)
    return await this.updateCircles({
      id,
      status: CircleStatus.DRAFT,
      rejection_reason: reason,
    })
  }

  // ── ULB ─────────────────────────────────────────────────────────────────

  /** ULBs in scope, plus the ULB of a DMA-or-below user, as context. */
  async listUlbsScoped(
    filters: Record<string, unknown> = {},
    page: ListPage = {}
  ): Promise<[ListedLevel<UlbRecord>[], number]> {
    const [rows, count] = await this.listAndCountUlbs(
      scopeToTenant(scopeToScopePaths(filters, { includeAncestors: true })),
      { ...page, order: { code: "ASC" } }
    )
    return [rows.map(listedLevel), count]
  }

  /** A ULB in scope or above it; anything else is not found. */
  async retrieveUlbScoped(id: string): Promise<UlbRecord> {
    return await this.retrieveLevel(
      assertSameTenant(await orNotFound(this.retrieveUlb(id), "ULB"), "ULB"),
      "ULB"
    )
  }

  /**
   * Add a ULB to a Circle. In a draft Circle it is approved with the Circle;
   * in an approved Circle the addition needs its own checker (BR-H-11).
   *
   * @param makerId - Who adds it.
   */
  async createUlbScoped(input: CreateUlbInput, makerId: string): Promise<UlbRecord> {
    requireWholeProject("add ULBs")
    const circle = await this.retrieveCircleScoped(input.circle_id)
    if (circle.status === CircleStatus.SUBMITTED) {
      assertCircleEditable(circle, "ULB list")
    }
    const code = normalizeCode(input.code)
    await this.assertLevelUnique("ulb", { code, name: input.name })
    const id = generateEntityId(undefined, "ulb")
    return await this.createUlbs(
      stampTenant({
        ...input,
        id,
        code,
        scope_path: joinScopePath(circle.scope_path, id),
        status: UlbStatus.PENDING,
        submitted_by: circle.status === CircleStatus.APPROVED ? makerId : null,
      })
    )
  }

  /**
   * Rename a ULB (always, by its admins too); change its code or Circle only
   * while it is pending in a draft Circle.
   */
  async updateUlbScoped(id: string, patch: UpdateUlbInput): Promise<UlbRecord> {
    const ulb = await this.retrieveUlbScoped(id)
    const code = patch.code === undefined ? undefined : normalizeCode(patch.code)
    const moves = patch.circle_id !== undefined && patch.circle_id !== ulb.circle_id
    if ((code !== undefined && code !== ulb.code) || moves) {
      requireWholeProject("change a ULB's code or Circle")
      assertUlbMappingEditable(ulb, await this.retrieveCircleScoped(ulb.circle_id), "code and Circle")
    }
    await this.assertLevelUnique("ulb", { code, name: patch.name }, id)
    if (!moves) {
      return await this.updateUlbs({ id, ...patch, ...(code ? { code } : {}) })
    }
    const target = await this.retrieveCircleScoped(patch.circle_id as string)
    assertCircleEditable(target, "ULB list")
    return await this.updateUlbs({
      id,
      ...patch,
      ...(code ? { code } : {}),
      scope_path: joinScopePath(target.scope_path, id),
    })
  }

  /** Remove a pending ULB from a draft Circle. */
  async removeUlbScoped(id: string): Promise<void> {
    requireWholeProject("remove ULBs")
    const ulb = await this.retrieveUlbScoped(id)
    assertUlbMappingEditable(ulb, await this.retrieveCircleScoped(ulb.circle_id), "ULB list")
    await this.softDeleteUlbs(id)
  }

  /** Approve a ULB added to an approved Circle: it goes live. */
  async approveUlbScoped(id: string, checkerId: string): Promise<UlbRecord> {
    const ulb = await this.retrieveUlbForDecision(id)
    const circle = await this.retrieveCircleScoped(ulb.circle_id)
    assertUlbAwaitingApproval(ulb, circle)
    assertChecker(currentChecker(checkerId), ulb.submitted_by, circle.scope_path)
    return await this.updateUlbs({
      id,
      status: UlbStatus.ACTIVE,
      approved_by: checkerId,
      approved_at: new Date(),
    })
  }

  /** Turn down a ULB addition: it is removed, and the Circle stays as it was. */
  async rejectUlbScoped(id: string, checkerId: string): Promise<void> {
    const ulb = await this.retrieveUlbForDecision(id)
    const circle = await this.retrieveCircleScoped(ulb.circle_id)
    assertUlbAwaitingApproval(ulb, circle)
    assertChecker(currentChecker(checkerId), ulb.submitted_by, circle.scope_path)
    await this.softDeleteUlbs(id)
  }

  /**
   * Hierarchy changes waiting for a checker in the user's Project: submitted
   * Circles and ULBs added to approved Circles. Scoped like any list, so a
   * ULB Admin sees their own Circle's.
   */
  async listAwaitingApprovalScoped(): Promise<{
    circles: ListedLevel<CircleRecord>[]
    ulbs: ListedLevel<UlbRecord>[]
  }> {
    const [[circles], pending] = await Promise.all([
      this.listCirclesScoped({ status: CircleStatus.SUBMITTED }, { take: 200 }),
      this.listUlbs(
        scopeToTenant({ status: UlbStatus.PENDING, submitted_by: { $ne: null } }),
        { take: 200, order: { code: "ASC" } }
      ),
    ])
    // A ULB added to a Circle is decided by that Circle's checkers — among
    // them the ULB Admins of its other ULBs, who cannot see the new ULB
    // itself (it sits beside theirs, not under it).
    const ulbs = pending
      .filter((u) => visibleFromScope(circlePathOf(u.scope_path)))
      .map(listedLevel)
    return { circles, ulbs }
  }

  // ── DMA ─────────────────────────────────────────────────────────────────

  /**
   * DMAs in the current scope. A user narrowed to Sub-DMAs also gets the
   * DMAs containing them, as context.
   */
  async listDmasScoped(
    filters: Record<string, unknown> = {},
    page: ListPage = {}
  ): Promise<[ListedNode<DmaRecord>[], number]> {
    const [rows, count] = await this.listAndCountDmas(
      scopeToTenant(scopeToScopePaths(filters, { includeAncestors: true })),
      { ...page, order: { code: "ASC" } }
    )
    return [rows.map(listedNode), count]
  }

  /** A DMA of the current Project and scope; anything else is not found. */
  async retrieveDmaScoped(id: string): Promise<DmaRecord> {
    return assertInScopePaths(
      assertSameTenant(await orNotFound(this.retrieveDma(id), "DMA"), "DMA"),
      "DMA"
    )
  }

  /**
   * A new DMA in an active ULB the user covers. The code is normalised
   * (`DMA_03` → `DMA-03`, the typed text kept) and unique per ULB (BR-H-09).
   */
  async createDmaScoped(input: CreateDmaInput): Promise<DmaRecord> {
    const ulb = await this.retrieveUlbForLink(input.ulb_id)
    const codes = networkCode(input.code)
    await this.assertDmaCodeFree(ulb.id, codes.code)
    const id = generateEntityId(undefined, "dma")
    const scope_path = joinScopePath(ulb.scope_path, id)
    placeIn(scope_path, "DMA")
    return await this.createDmas(stampTenant({ ...input, ...codes, id, scope_path }))
  }

  /** Rename a DMA; its code changes only while it has no Sub-DMA (BR-H-09). */
  async updateDmaScoped(id: string, patch: UpdateDmaInput): Promise<DmaRecord> {
    const dma = await this.retrieveDmaScoped(id)
    const { code, ...rest } = patch
    if (code === undefined || networkCode(code).code === dma.code) {
      return await this.updateDmas({ id, ...rest })
    }
    const [, children] = await this.listAndCountSubDmas({ dma_id: id }, { take: 1 })
    assertCodeUnused(children > 0)
    const codes = networkCode(code)
    await this.assertDmaCodeFree(dma.ulb_id, codes.code)
    return await this.updateDmas({ id, ...rest, ...codes })
  }

  // ── Sub-DMA ─────────────────────────────────────────────────────────────

  /** Sub-DMAs in scope (a Sub-DMA user's own; a DMA user's DMA's). */
  async listSubDmasScoped(
    filters: Record<string, unknown> = {},
    page: ListPage = {}
  ): Promise<[ListedNode<SubDmaRecord>[], number]> {
    const [rows, count] = await this.listAndCountSubDmas(
      scopeToTenant(scopeToScopePaths(filters, { includeAncestors: true })),
      { ...page, order: { code: "ASC" } }
    )
    return [rows.map(listedNode), count]
  }

  async retrieveSubDmaScoped(id: string): Promise<SubDmaRecord> {
    return assertInScopePaths(
      assertSameTenant(await orNotFound(this.retrieveSubDma(id), "Sub-DMA"), "Sub-DMA"),
      "Sub-DMA"
    )
  }

  /**
   * Creates a Sub-DMA under a DMA the user can see. A DMA engineer can add
   * Sub-DMAs to their own DMA; a Sub-DMA engineer cannot add any.
   */
  async createSubDmaScoped(input: CreateSubDmaInput): Promise<SubDmaRecord> {
    const dma = await this.retrieveDmaForLink(input.dma_id)
    const codes = networkCode(input.code)
    await this.assertSubDmaCodeFree(dma.id, codes.code)
    const id = generateEntityId(undefined, "sdma")
    const scope_path = joinScopePath(dma.scope_path, id)
    placeIn(scope_path, "Sub-DMA")
    return await this.createSubDmas(
      stampTenant({ ...input, ...codes, id, ulb_id: dma.ulb_id, scope_path })
    )
  }

  /**
   * Rename a Sub-DMA; its code changes only while no consumer or meter sits
   * in it (BR-H-09).
   */
  async updateSubDmaScoped(id: string, patch: UpdateSubDmaInput): Promise<SubDmaRecord> {
    const sub = await this.retrieveSubDmaScoped(id)
    const { code, ...rest } = patch
    if (code === undefined || networkCode(code).code === sub.code) {
      return await this.updateSubDmas({ id, ...rest })
    }
    const [[, consumers], [, meters]] = await Promise.all([
      this.listAndCountConsumers({ sub_dma_id: id }, { take: 1 }),
      this.listAndCountSmartMeters({ sub_dma_id: id }, { take: 1 }),
    ])
    assertCodeUnused(consumers + meters > 0)
    const codes = networkCode(code)
    await this.assertSubDmaCodeFree(sub.dma_id, codes.code)
    return await this.updateSubDmas({ id, ...rest, ...codes })
  }

  // ── Consumer ────────────────────────────────────────────────────────────

  async listConsumersScoped(filters: Record<string, unknown> = {}, page: ListPage = {}) {
    return await this.listAndCountConsumers(scopeToTenant(scopeToScopePaths(filters)), {
      ...page,
      order: { consumer_number: "ASC" },
    })
  }

  async retrieveConsumerScoped(id: string): Promise<ConsumerRecord> {
    return assertInScopePaths(
      assertSameTenant(await orNotFound(this.retrieveConsumer(id), "Consumer"), "Consumer"),
      "Consumer"
    )
  }

  /** A consumer in a Sub-DMA, or at ULB level until it is placed. */
  async createConsumerScoped(input: CreateConsumerInput): Promise<ConsumerRecord> {
    const place = await this.placeInNetwork(input.sub_dma_id, input.ulb_id)
    placeIn(place.scope_path, "consumer")
    return await this.createConsumers(stampTenant({ ...input, ...place }))
  }

  /**
   * Update a consumer. Moving it to another Sub-DMA (of the same ULB) must
   * land inside the user's scope, and carries along the meters that take
   * their place from it.
   */
  async updateConsumerScoped(
    id: string,
    patch: UpdateConsumerInput
  ): Promise<ConsumerRecord> {
    const current = await this.retrieveConsumerScoped(id)
    if (patch.sub_dma_id === undefined || patch.sub_dma_id === current.sub_dma_id) {
      return await this.updateConsumers({ id, ...patch })
    }
    const place = await this.placeInNetwork(patch.sub_dma_id, current.ulb_id)
    sameUlb(current.ulb_id, place.ulb_id, "Sub-DMA")
    placeIn(place.scope_path, "consumer")
    const updated = await this.updateConsumers({ id, ...patch, scope_path: place.scope_path })
    const followers = await this.listSmartMeters(
      { consumer_id: id, sub_dma_id: null },
      { select: ["id"], take: null }
    )
    if (followers.length > 0) {
      await this.updateSmartMeters(
        followers.map((m) => ({ id: m.id, scope_path: place.scope_path }))
      )
    }
    return updated
  }

  // ── Smart meter ─────────────────────────────────────────────────────────

  async listMetersScoped(filters: Record<string, unknown> = {}, page: ListPage = {}) {
    return await this.listAndCountSmartMeters(scopeToTenant(scopeToScopePaths(filters)), {
      ...page,
      order: { serial: "ASC" },
    })
  }

  async retrieveMeterScoped(id: string): Promise<SmartMeterRecord> {
    return assertInScopePaths(
      assertSameTenant(await orNotFound(this.retrieveSmartMeter(id), "Meter"), "Meter"),
      "Meter"
    )
  }

  async createMeterScoped(input: CreateMeterInput): Promise<SmartMeterRecord> {
    const place = await this.meterPlace(input.sub_dma_id, input.consumer_id, input.ulb_id)
    placeIn(place.scope_path, "meter")
    return await this.createSmartMeters(stampTenant({ ...input, ...place }))
  }

  async updateMeterScoped(id: string, patch: UpdateMeterInput): Promise<SmartMeterRecord> {
    const current = await this.retrieveMeterScoped(id)
    const moves = patch.sub_dma_id !== undefined || patch.consumer_id !== undefined
    if (!moves) {
      return await this.updateSmartMeters({ id, ...patch })
    }
    const place = await this.meterPlace(
      patch.sub_dma_id !== undefined ? patch.sub_dma_id : current.sub_dma_id,
      patch.consumer_id !== undefined ? patch.consumer_id : current.consumer_id,
      current.ulb_id
    )
    sameUlb(current.ulb_id, place.ulb_id, "new place")
    placeIn(place.scope_path, "meter")
    return await this.updateSmartMeters({ id, ...patch, scope_path: place.scope_path })
  }

  /**
   * The Project and ULB a meter belongs to, by serial — platform-level (no
   * tenant context needed), for the smart-meter ingestion API, which must
   * take them from this registry and never from the vendor's payload.
   *
   * @returns The meter's id, Project (`tenant_id`) and ULB, or null for an
   *   unknown serial.
   */
  async findMeterTenantBySerial(
    serial: string
  ): Promise<{ meter_id: string; tenant_id: string; ulb_id: string } | null> {
    const [meter] = await this.listSmartMeters(
      { serial },
      { select: ["id", "tenant_id", "ulb_id"] }
    )
    return meter
      ? { meter_id: meter.id, tenant_id: meter.tenant_id, ulb_id: meter.ulb_id }
      : null
  }

  // ── Network nodes for scope assignment ──────────────────────────────────

  /**
   * Circle, ULB, DMA and Sub-DMA nodes by id, with their Project and path —
   * for turning the node ids an admin picks into scope paths. Unscoped: the
   * caller checks the nodes belong to the target user's Project and the
   * admin's own scope.
   *
   * @param ids - Node ids of any of the four kinds.
   * @returns The nodes found (unknown ids are left out).
   */
  async findNetworkNodes(ids: string[]): Promise<NetworkNode[]> {
    if (ids.length === 0) return []
    const select = ["id", "tenant_id", "scope_path"]
    const [circles, ulbs, dmas, subDmas] = await Promise.all([
      this.listCircles({ id: ids }, { select, take: null }),
      this.listUlbs({ id: ids }, { select: [...select, "status"], take: null }),
      this.listDmas({ id: ids }, { select, take: null }),
      this.listSubDmas({ id: ids }, { select, take: null }),
    ])
    return [
      ...circles.map((r) => networkNode(r, "circle", true)),
      ...ulbs.map((r) => networkNode(r, "ulb", r.status === UlbStatus.ACTIVE)),
      ...dmas.map((r) => networkNode(r, "dma", true)),
      ...subDmas.map((r) => networkNode(r, "sub_dma", true)),
    ]
  }

  /**
   * Nodes of any kind whose path is one of `paths` — for showing a user's
   * scope as names. Unscoped (the caller decides who may see it).
   */
  async findNetworkNodesByPath(
    paths: string[]
  ): Promise<Array<NodeIdentity & { kind: NetworkNodeKind }>> {
    if (paths.length === 0) return []
    const select = ["id", "tenant_id", "code", "name", "scope_path"]
    const [circles, ulbs, dmas, subDmas] = await Promise.all([
      this.listCircles({ scope_path: paths }, { select, take: null }),
      this.listUlbs({ scope_path: paths }, { select, take: null }),
      this.listDmas({ scope_path: paths }, { select, take: null }),
      this.listSubDmas({ scope_path: paths }, { select, take: null }),
    ])
    return [
      ...circles.map((r) => ({ ...pickIdentity(r), kind: "circle" as const })),
      ...ulbs.map((r) => ({ ...pickIdentity(r), kind: "ulb" as const })),
      ...dmas.map((r) => ({ ...pickIdentity(r), kind: "dma" as const })),
      ...subDmas.map((r) => ({ ...pickIdentity(r), kind: "sub_dma" as const })),
    ]
  }

  // ── Placement helpers ───────────────────────────────────────────────────

  /**
   * A Circle or ULB in scope, or above it (the Circle of a ULB Admin's ULB),
   * which a user sees for orientation and approval. Anything else is not
   * found.
   */
  private async retrieveLevel<R extends { scope_path: string }>(
    row: R,
    what: string
  ): Promise<R> {
    if (!visibleFromScope(row.scope_path)) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `${what} not found`)
    }
    return row
  }

  /**
   * A ULB a checker decides on: visible when its CIRCLE is (the ULB Admin of
   * a neighbouring ULB in the same Circle is one of its checkers, BR-H-09).
   */
  private async retrieveUlbForDecision(id: string): Promise<UlbRecord> {
    const ulb = assertSameTenant(await orNotFound(this.retrieveUlb(id), "ULB"), "ULB")
    if (!visibleFromScope(circlePathOf(ulb.scope_path))) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "ULB not found")
    }
    return ulb
  }

  /** An active ULB to put a DMA, consumer or meter under, that the user sees. */
  private async retrieveUlbForLink(id: string): Promise<UlbRecord> {
    const ulb = await this.retrieveUlbScoped(id)
    assertUlbActive(ulb)
    return ulb
  }

  /**
   * A DMA to hang a new Sub-DMA under: in the user's scope or above it (a
   * DMA engineer's own DMA). The new Sub-DMA's own path is then checked with
   * {@link placeIn}.
   */
  /** A DMA code is unique within its ULB (BR-H-08). */
  private async assertDmaCodeFree(ulbId: string, code: string): Promise<void> {
    const [, clash] = await this.listAndCountDmas({ ulb_id: ulbId, code }, { take: 1 })
    if (clash > 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `This ULB already has a DMA ${code}.`)
    }
  }

  /** A Sub-DMA code is unique within its DMA (BR-H-08). */
  private async assertSubDmaCodeFree(dmaId: string, code: string): Promise<void> {
    const [, clash] = await this.listAndCountSubDmas({ dma_id: dmaId, code }, { take: 1 })
    if (clash > 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `This DMA already has a Sub-DMA ${code}.`)
    }
  }

  private async retrieveDmaForLink(id: string): Promise<DmaRecord> {
    const dma = assertSameTenant(await orNotFound(this.retrieveDma(id), "DMA"), "DMA")
    if (!visibleFromScope(dma.scope_path)) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "DMA not found")
    }
    return dma
  }

  /**
   * Where a consumer or meter sits: its Sub-DMA, else the ULB given (at ULB
   * level, until it is placed in a Sub-DMA).
   */
  private async placeInNetwork(
    subDmaId: string | null | undefined,
    ulbId: string | null | undefined
  ): Promise<{ ulb_id: string; scope_path: string }> {
    if (subDmaId) {
      const subDma = await this.retrieveSubDmaScoped(subDmaId)
      if (ulbId) sameUlb(ulbId, subDma.ulb_id, "Sub-DMA")
      return { ulb_id: subDma.ulb_id, scope_path: subDma.scope_path }
    }
    if (!ulbId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose the ULB or the Sub-DMA")
    }
    const ulb = await this.retrieveUlbForLink(ulbId)
    return { ulb_id: ulb.id, scope_path: ulb.scope_path }
  }

  /** A meter sits in its own Sub-DMA, else its consumer's place, else its ULB. */
  private async meterPlace(
    subDmaId: string | null | undefined,
    consumerId: string | null | undefined,
    ulbId: string | null | undefined
  ): Promise<{ ulb_id: string; scope_path: string }> {
    if (!consumerId) {
      return await this.placeInNetwork(subDmaId, ulbId)
    }
    const consumer = await this.retrieveConsumerScoped(consumerId)
    if (ulbId) sameUlb(ulbId, consumer.ulb_id, "Consumer")
    if (!subDmaId && consumer.scope_path) {
      return { ulb_id: consumer.ulb_id, scope_path: consumer.scope_path }
    }
    return await this.placeInNetwork(subDmaId, consumer.ulb_id)
  }

  /**
   * Refuse a second Circle (or ULB) of the Project with the same code or
   * name, ignoring case and outer spaces (BR-H-11).
   */
  private async assertLevelUnique(
    kind: "circle" | "ulb",
    values: { code?: string; name?: string },
    exceptId?: string
  ): Promise<void> {
    const tenant_id = requireTenantScope()
    const rows =
      kind === "circle"
        ? await this.listCircles({ tenant_id }, { select: ["id", "code", "name"], take: null })
        : await this.listUlbs({ tenant_id }, { select: ["id", "code", "name"], take: null })
    const label = kind === "circle" ? "Circle" : "ULB"
    for (const row of rows) {
      if (row.id === exceptId) continue
      if (values.code !== undefined && row.code === values.code) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `A ${label} with code ${values.code} already exists.`)
      }
      if (values.name !== undefined && sameName(row.name, values.name)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `A ${label} named ${values.name.trim()} already exists.`)
      }
    }
  }
}

/**
 * Refuse placing a record outside the user's scope. With paths always set
 * down to the ULB, every record has a place; this checks it is the user's.
 */
function placeIn(path: string, what: string): void {
  assertCreatableInScope(path, what)
}

/** Hierarchy changes are made by users of the whole Project (SA, PA). */
function requireWholeProject(what: string): void {
  if (requireScopePaths() !== null) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Only users of the whole Project can ${what}.`
    )
  }
}

/** The acting user, as the Circle approval rules see them. */
function currentChecker(userId: string): Checker {
  const context = getTenantContext()
  return {
    userId,
    role: context?.kind === "tenant" ? context.role : null,
    scopePaths: context?.kind === "tenant" ? [...context.scopePaths] : [],
  }
}

/** A path the user covers, or one above their scope (context only). */
function visibleFromScope(path: string): boolean {
  const scopes = requireScopePaths()
  return (
    isInCurrentScope(path) ||
    (scopes ?? []).some((scope) => isWithinScopePath(scope, path))
  )
}

/** The Circle part of a path (its first id). */
function circlePathOf(path: string): string {
  return path.split("/")[0]
}

/** The identity fields of a node. */
function pickIdentity(row: NodeIdentity): NodeIdentity {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    code: row.code,
    name: row.name,
    scope_path: row.scope_path,
  }
}

/** A node for scope assignment. */
function networkNode(
  row: { id: string; tenant_id: string; scope_path: string },
  kind: NetworkNodeKind,
  active: boolean
): NetworkNode {
  return { id: row.id, tenant_id: row.tenant_id, scope_path: row.scope_path, kind, active }
}

/** A listed node: full row in scope, identity only when shown as context. */
function listedNode<R extends NodeIdentity>(row: R): ListedNode<R> {
  if (isInCurrentScope(row.scope_path)) {
    return { ...row, in_scope: true }
  }
  return { ...pickIdentity(row), in_scope: false }
}

/** A listed Circle or ULB: always the whole row, flagged when context only. */
function listedLevel<R extends { scope_path: string }>(row: R): ListedLevel<R> {
  return { ...row, in_scope: isInCurrentScope(row.scope_path) }
}

/**
 * Load a record, reporting a missing one as "<what> not found" — the same
 * wording as another Project's record, so the two are indistinguishable and
 * the internal model name ("WmsDma with id: … was not found") never reaches
 * users.
 */
async function orNotFound<T>(load: Promise<T>, what: string): Promise<T> {
  try {
    return await load
  } catch (error) {
    if (error instanceof MedusaError && error.type === MedusaError.Types.NOT_FOUND) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `${what} not found`)
    }
    throw error
  }
}

/** Refuse a link between records of different ULBs. */
function sameUlb(ulbId: string, referencedUlbId: string, what: string): void {
  if (ulbId !== referencedUlbId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The ${what} belongs to a different ULB`
    )
  }
}

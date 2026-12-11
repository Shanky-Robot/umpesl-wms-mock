/**
 * The Circle set-up rules (SRS BR-H-08 to BR-H-11, BR-H-13, E-RA-08): a
 * draft can change, a submission waits for a checker who is never the
 * maker, and an approved Circle is locked for good.
 */
import {
  assertAwaitingApproval,
  assertChecker,
  assertCircleEditable,
  assertCodeUnused,
  assertDiscardable,
  assertSubmittable,
  assertUlbActive,
  assertUlbAwaitingApproval,
  assertUlbMappingEditable,
  networkCode,
  normalizeCode,
  sameName,
} from "../circle-rules"
import { CircleStatus, UlbStatus } from "../models"

const circle = (status: CircleStatus, submitted_by: string | null = "maker") => ({
  id: "circ_g",
  status,
  submitted_by,
})
const ulb = (status: UlbStatus, submitted_by: string | null = null) => ({
  status,
  submitted_by,
  scope_path: "circ_g/ulb_deo",
})
const checker = (userId: string, role: string | null, scopePaths: string[] = []) => ({
  userId,
  role,
  scopePaths,
})

describe("a draft Circle changes; a submitted or approved one does not", () => {
  it("allows edits and discarding only in draft", () => {
    expect(() => assertCircleEditable(circle(CircleStatus.DRAFT), "code")).not.toThrow()
    expect(() => assertCircleEditable(circle(CircleStatus.SUBMITTED), "code")).toThrow(
      /waiting for approval/
    )
    expect(() => assertCircleEditable(circle(CircleStatus.APPROVED), "code")).toThrow(
      /approved and locked: its code cannot change/
    )
    expect(() => assertDiscardable(circle(CircleStatus.APPROVED))).toThrow(/locked/)
  })

  it("submits a draft only with at least one ULB", () => {
    expect(() => assertSubmittable(circle(CircleStatus.DRAFT), 0)).toThrow(/at least one ULB/)
    expect(() => assertSubmittable(circle(CircleStatus.DRAFT), 2)).not.toThrow()
    expect(() => assertSubmittable(circle(CircleStatus.SUBMITTED), 2)).toThrow()
  })

  it("never changes an active ULB's code or Circle (BR-H-08)", () => {
    expect(() =>
      assertUlbMappingEditable(ulb(UlbStatus.ACTIVE), circle(CircleStatus.DRAFT), "Circle")
    ).toThrow(/active and locked/)
    expect(() =>
      assertUlbMappingEditable(ulb(UlbStatus.PENDING), circle(CircleStatus.DRAFT), "Circle")
    ).not.toThrow()
    expect(() =>
      assertUlbMappingEditable(ulb(UlbStatus.PENDING), circle(CircleStatus.SUBMITTED), "Circle")
    ).toThrow(/waiting for approval/)
  })
})

describe("the checker (BR-H-09, E-RA-08)", () => {
  it("is never the maker", () => {
    expect(() => assertChecker(checker("maker", "PA"), "maker", "circ_g")).toThrow(
      "You cannot approve your own request."
    )
  })

  it("is a Super Admin, Project Admin or Management user anywhere in the Project", () => {
    for (const role of ["SA", "PA", "MG"]) {
      expect(() => assertChecker(checker("other", role), "maker", "circ_g")).not.toThrow()
    }
  })

  it("is a ULB Admin only for the Circle of their own ULB", () => {
    expect(() =>
      assertChecker(checker("other", "UA", ["circ_g/ulb_deo"]), "maker", "circ_g")
    ).not.toThrow()
    expect(() =>
      assertChecker(checker("other", "UA", ["circ_l/ulb_lko"]), "maker", "circ_g")
    ).toThrow(/only the Circle of their own ULB/)
  })

  it("is never any other role", () => {
    for (const role of ["DE", "CR", "FE", "VW", null]) {
      expect(() => assertChecker(checker("other", role), "maker", "circ_g")).toThrow(
        /approved by a Management user/
      )
    }
  })

  it("decides only what is waiting for a decision", () => {
    expect(() => assertAwaitingApproval(circle(CircleStatus.SUBMITTED))).not.toThrow()
    expect(() => assertAwaitingApproval(circle(CircleStatus.DRAFT))).toThrow(/not waiting/)
    expect(() => assertAwaitingApproval(circle(CircleStatus.APPROVED))).toThrow(/not waiting/)
  })
})

describe("ULBs added later (BR-H-11) and pending ULBs (DEP-03)", () => {
  it("waits for its own approval only when added to an approved Circle", () => {
    expect(() =>
      assertUlbAwaitingApproval(ulb(UlbStatus.PENDING, "maker"), circle(CircleStatus.APPROVED))
    ).not.toThrow()
    expect(() =>
      assertUlbAwaitingApproval(ulb(UlbStatus.PENDING), circle(CircleStatus.DRAFT))
    ).toThrow(/not waiting for its own approval/)
    expect(() =>
      assertUlbAwaitingApproval(ulb(UlbStatus.ACTIVE, "maker"), circle(CircleStatus.APPROVED))
    ).toThrow()
  })

  it("takes no users or data until active", () => {
    expect(() => assertUlbActive({ status: UlbStatus.PENDING })).toThrow(/pending approval/)
    expect(() => assertUlbActive({ status: UlbStatus.ACTIVE })).not.toThrow()
  })
})

describe("uniqueness ignores case and outer spaces (BR-H-11)", () => {
  it("stores codes upper-case and compares names loosely", () => {
    expect(normalizeCode("  gkp ")).toBe("GKP")
    expect(sameName(" Gorakhpur", "gorakhpur ")).toBe(true)
    expect(sameName("Gorakhpur", "Deoria")).toBe(false)
  })
})

describe("DMA and Sub-DMA codes (BR-H-09)", () => {
  it("normalises an imported code and keeps the original (AC-UM-10)", () => {
    expect(networkCode("DMA_03")).toEqual({ code: "DMA-03", original_code: "DMA_03" })
    expect(networkCode(" dma 3 ")).toEqual({ code: "DMA-3", original_code: "dma 3" })
    expect(networkCode("DMA-03")).toEqual({ code: "DMA-03", original_code: null })
  })

  it("locks a code once something sits under it (AC-UM-11)", () => {
    expect(() => assertCodeUnused(true)).toThrow("This value is locked and cannot be changed.")
    expect(() => assertCodeUnused(false)).not.toThrow()
  })
})

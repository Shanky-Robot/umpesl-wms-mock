/**
 * The SRS assignment rules (§4, BR-P-07, BR-P-09, E-RA-01 / 02 / 03 / 07):
 * every preset role at the levels it allows, nowhere else, and only from
 * the people allowed to give it.
 */
import {
  type Assigner,
  levelOfPath,
  rolePreset,
  ulbOfPath,
  validateRoleAssignment,
  WMS_ROLE_PRESETS,
} from "../roles"

const CIRCLE = "circ_g"
const ULB = "circ_g/ulb_deo"
const ULB2 = "circ_l/ulb_lko"
const DMA = "circ_g/ulb_deo/dma_1"
const DMA_LKO = "circ_l/ulb_lko/dma_9"
const SUB = "circ_g/ulb_deo/dma_1/sdma_1"
const SUB2 = "circ_g/ulb_deo/dma_1/sdma_2"

const SA: Assigner = { role: "SA", paths: [] }
const PA: Assigner = { role: "PA", paths: [] }
const UA: Assigner = { role: "UA", paths: [ULB] }

const ok = (role: string, paths: string[], by: Assigner = SA) =>
  expect(() => validateRoleAssignment({ role, paths }, by)).not.toThrow()
const refused = (role: string, paths: string[], message: RegExp, by: Assigner = SA) =>
  expect(() => validateRoleAssignment({ role, paths }, by)).toThrow(message)

describe("levels and ULBs of a path", () => {
  it("reads the level from the depth, and the ULB from the second id", () => {
    expect([CIRCLE, ULB, DMA, SUB].map(levelOfPath)).toEqual(["circle", "ulb", "dma", "sub_dma"])
    expect(ulbOfPath(DMA)).toBe("ulb_deo")
    expect(ulbOfPath(CIRCLE)).toBeNull()
  })
})

describe("validateRoleAssignment — E-RA-01 (levels per role)", () => {
  it("assigns every preset at exactly the levels §4 allows", () => {
    ok("SA", [])
    ok("PA", [])
    ok("MG", [])
    ok("MG", [CIRCLE])
    ok("DE", [CIRCLE])
    ok("UA", [ULB])
    ok("CR", [ULB])
    ok("CR", [DMA])
    ok("CR", [SUB])
    ok("FE", [DMA])
    ok("FE", [SUB])
    ok("VW", [CIRCLE])
    ok("VW", [SUB])
  })

  it("refuses a level the role does not allow, naming it", () => {
    refused("SA", [ULB], /cannot be assigned at ULB level/)
    refused("MG", [ULB], /cannot be assigned at ULB level/)
    refused("UA", [], /cannot be assigned at Project level/)
    refused("UA", [DMA], /cannot be assigned at DMA level/)
    refused("CR", [CIRCLE], /cannot be assigned at Circle level/)
    refused("FE", [ULB], /cannot be assigned at ULB level/)
    refused("VW", [], /cannot be assigned at Project level/)
  })

  it("gives a ULB Admin exactly one ULB", () => {
    refused("UA", [ULB, ULB2], /exactly one ULB/)
  })

  it("refuses an unknown role", () => {
    refused("XX", [ULB], /Unknown role/)
  })
})

describe("validateRoleAssignment — E-RA-02 / 07 (overlap)", () => {
  it("refuses an area already covered by another, naming the covering one", () => {
    expect(() =>
      validateRoleAssignment({ role: "VW", paths: [ULB, DMA] }, SA, (p) => (p === ULB ? "DEO" : p))
    ).toThrow("Already covered by the assignment DEO.")
    refused("FE", [SUB, SUB], /already has access/)
  })

  it("accepts siblings", () => {
    ok("FE", [SUB, SUB2])
  })
})

describe("validateRoleAssignment — BR-P-07 / E-RA-03 (several ULBs)", () => {
  it("lets SA and PA give CR and VW several ULBs", () => {
    ok("CR", [ULB, ULB2], SA)
    ok("VW", [ULB, ULB2], PA)
    ok("VW", [CIRCLE], PA)
  })

  it("never gives FE more than one ULB, even from the Super Admin", () => {
    refused("FE", [DMA, DMA_LKO], /covers one ULB only/)
  })
})

describe("validateRoleAssignment — who may assign (BR-U-01, BR-P-07)", () => {
  it("keeps SA to the Super Admin, and the preset roles to their assigners", () => {
    refused("SA", [], /cannot give people the Super Admin/, PA)
    ok("PA", [], PA)
    refused("UA", [ULB], /cannot give people the ULB Admin/, UA)
  })

  it("lets a ULB Admin give CR, FE and VW only DMAs and Sub-DMAs of their own ULB", () => {
    ok("CR", [DMA], UA)
    refused("CR", [ULB], /only DMAs and Sub-DMAs inside their own ULB/, UA)
    ok("FE", [SUB], UA)
    ok("VW", [DMA], UA)
    refused("VW", [ULB], /only DMAs and Sub-DMAs inside their own ULB/, UA)
    refused("FE", [DMA_LKO], /only DMAs and Sub-DMAs inside their own ULB/, UA)
  })

  it("refuses assigners with no role, or a role that assigns nothing", () => {
    refused("VW", [DMA], /cannot give people/, { role: null, paths: [] })
    refused("VW", [DMA], /cannot give people/, { role: "FE", paths: [DMA] })
  })
})

describe("presets", () => {
  it("has the SRS roles, each with a UAM role name carrying its code", () => {
    expect(WMS_ROLE_PRESETS.map((r) => r.code)).toEqual(["SA", "PA", "MG", "DE", "UA", "CR", "FE", "VW"])
    for (const preset of WMS_ROLE_PRESETS) {
      expect(preset.name).toContain(`(${preset.code})`)
      expect(preset.grants.wms_dma ?? []).toContain("read")
    }
    expect(rolePreset("UA")?.levels).toEqual(["ulb"])
    expect(rolePreset(null)).toBeUndefined()
  })

  it("lets only Circle checkers approve, and only SA / PA set Circles up", () => {
    const approvers = WMS_ROLE_PRESETS.filter((r) => r.grants.wms_circle?.includes("approve"))
    expect(approvers.map((r) => r.code)).toEqual(["SA", "PA", "MG", "UA"])
    const makers = WMS_ROLE_PRESETS.filter((r) => r.grants.wms_circle?.includes("create"))
    expect(makers.map((r) => r.code)).toEqual(["SA", "PA"])
  })
})

/**
 * Guard: nothing in the WMS module may ship without Project isolation.
 *
 * - every WMS model carries `tenant_id` (otherwise its rows belong to no
 *   Project) and a `scope_path`;
 * - every WMS policy carries the `<resource>_tenant_isolation` DENY;
 * - every NETWORK policy (DMA down to meter) carries the
 *   `<resource>_hierarchy_isolation` DENY. Circles, ULBs and team records
 *   are the documented exception (see modules/wms/policy): their scope is
 *   enforced by the service, because a ULB Admin works with the Circle
 *   above their ULB;
 * - no WMS rule lets any role past isolation — not even `super_admin`
 *   (SRS DL-19).
 *
 * Adding a model or policy without them fails CI here.
 */
import { hasHierarchyIsolation, hasTenantIsolation } from "@cortex/authz"
import { modelsMissingTenantColumn } from "@cortex/tenancy"

import { Circle, Consumer, Dma, SmartMeter, SubDma, Ulb } from "../models"
import { WMS_POLICIES, WMS_RESOURCES } from "../policy"

const MODELS = [Circle, Ulb, Dma, SubDma, Consumer, SmartMeter]
const SERVICE_SCOPED = ["wms_circle", "wms_ulb", "wms_team"]

describe("WMS Project isolation guard", () => {
  it("every WMS model has a tenant_id and a scope_path column", () => {
    expect(modelsMissingTenantColumn(MODELS)).toEqual([])
    for (const entity of MODELS) {
      expect(Object.keys(entity.schema)).toContain("scope_path")
    }
  })

  it("every WMS policy denies cross-Project access", () => {
    for (const policy of WMS_POLICIES) {
      expect(hasTenantIsolation(policy.resourceKind, policy.rules)).toBe(true)
    }
  })

  it("every network policy narrows by scope path", () => {
    for (const policy of WMS_POLICIES) {
      expect(hasHierarchyIsolation(policy.resourceKind, policy.rules)).toBe(
        !SERVICE_SCOPED.includes(policy.resourceKind)
      )
    }
  })

  it("lets no role past isolation, super_admin included (DL-19)", () => {
    for (const policy of WMS_POLICIES) {
      for (const rule of policy.rules) {
        if (rule.effect === "EFFECT_ALLOW") {
          expect(rule.roles).toEqual(["user"])
        }
        expect(JSON.stringify(rule.condition ?? {})).not.toMatch(/super_admin/)
      }
    }
  })

  it("covers every WMS resource", () => {
    expect(WMS_POLICIES.map((p) => p.resourceKind).sort()).toEqual([...WMS_RESOURCES].sort())
  })
})

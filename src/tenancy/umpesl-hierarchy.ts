import type { TenancySeed } from "@cortex/tenancy"

/**
 * The UMPESL WMS hierarchy (SRS Module 1, BR-H-01 / BR-T-01):
 *
 *   Platform → **Project** (tenant) → Circle → ULB → DMA → Sub-DMA
 *
 * The Project is the tenant: a hard data boundary. Circles and ULBs are
 * WMS records INSIDE the Project (modules/wms), set up through the one-time
 * Circle approval — not tenants. This file holds the platform level (the
 * Projects) and the demo Circle set-up.
 *
 * Adding a Project is a change here followed by
 * `npx medusa exec ./src/scripts/seed-tenancy.ts` — no code or migration.
 *
 * ⚠️ DEMO DATA: the SRS (v1.1) names the Project (UMPESL AMRUT 2.0, RFQ
 * WMS/LKO/01) and uses Lucknow, Jhansi, Bareilly and Etawah in its examples,
 * but names no Circle and does not list the 17 ULBs. The Circles are the
 * SRS's own placeholders, Circle A and Circle B, until UMPESL supplies the
 * real set-up.
 */

/** The platform group every Project sits in. */
const PLATFORM_GROUP = { code: "CIDROY-WMS", name: "Cidroy WMS", kind: "platform" }

/**
 * The real Projects — base data, seeded on every deployment. The code is
 * the Project's stable key and never changes (UM-FR-003).
 */
export const UMPESL_PLATFORM: TenancySeed = {
  groups: [PLATFORM_GROUP],
  tenants: [{ code: "UMPESL", name: "UMPESL AMRUT 2.0", group: "CIDROY-WMS" }],
}

/**
 * A second, demo-only Project ("Demo", as in SRS AC-UM-01) to show the wall
 * between Projects. Seeded by seed-wms-demo only — never by seed-tenancy.
 */
export const DEMO_PLATFORM: TenancySeed = {
  groups: [PLATFORM_GROUP],
  tenants: [{ code: "DEMO", name: "Demo", group: "CIDROY-WMS" }],
}

/** A ULB of a demo Circle. */
export interface DemoUlb {
  code: string
  name: string
  name_hi: string
}

/** One demo Circle and its ULBs. */
export interface DemoCircle {
  code: string
  name: string
  name_hi: string
  ulbs: DemoUlb[]
}

/**
 * The demo Circle set-up of each Project, keyed by the Project's tenant
 * code. UMPESL uses the SRS's real towns under placeholder Circles; Demo
 * uses the SRS's placeholder ULB "QWE" (AC-UM-40). Demo's Circle A (ULBs
 * xyz and abc) is NOT seeded: it is set up live in the demo (AC-UM-03).
 */
export const DEMO_CIRCLES: Record<string, DemoCircle[]> = {
  UMPESL: [
    {
      code: "A",
      name: "Circle A",
      name_hi: "सर्किल A",
      ulbs: [
        { code: "LKO", name: "Lucknow", name_hi: "लखनऊ" },
        { code: "ETW", name: "Etawah", name_hi: "इटावा" },
      ],
    },
    {
      code: "B",
      name: "Circle B",
      name_hi: "सर्किल B",
      ulbs: [
        { code: "JHS", name: "Jhansi", name_hi: "झाँसी" },
        { code: "BRY", name: "Bareilly", name_hi: "बरेली" },
      ],
    },
  ],
  DEMO: [
    {
      code: "B",
      name: "Circle B",
      name_hi: "सर्किल B",
      ulbs: [{ code: "QWE", name: "QWE", name_hi: "QWE" }],
    },
  ],
}

/** A ULB of the PoC, when each ULB was its own tenant. */
export interface LegacyUlb extends DemoUlb {
  /** The ULB's tenant code from before Projects. */
  legacyTenantCode: string
}

/**
 * The PoC's Circle set-up, used ONLY by migrate-wms-to-projects to move a
 * PoC deployment's data (one tenant per ULB) into the UMPESL Project.
 */
export const LEGACY_CIRCLES: Array<Omit<DemoCircle, "ulbs"> & { ulbs: LegacyUlb[] }> = [
  {
    code: "LKO",
    name: "Lucknow",
    name_hi: "लखनऊ",
    ulbs: [{ code: "LKO", name: "Lucknow", name_hi: "लखनऊ", legacyTenantCode: "ULB-LUCKNOW" }],
  },
  {
    code: "GKP",
    name: "Gorakhpur",
    name_hi: "गोरखपुर",
    ulbs: [
      { code: "GKP", name: "Gorakhpur", name_hi: "गोरखपुर", legacyTenantCode: "ULB-GORAKHPUR" },
      { code: "DEO", name: "Deoria", name_hi: "देवरिया", legacyTenantCode: "ULB-DEORIA" },
    ],
  },
]

/** The tenant group codes and tenant codes used before Projects (PoC). */
export const LEGACY_GROUP_CODES = ["UMPESL", "CIRCLE-LUCKNOW", "CIRCLE-GORAKHPUR"]

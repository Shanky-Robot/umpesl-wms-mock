import type { ExecArgs } from "@medusajs/framework/types"
import {
  runWithTenantContext,
  TENANCY_MODULE,
  type TenancyModuleService,
} from "@cortex/tenancy"

import {
  ConsumerCategory,
  MeterStatus,
  type UlbRecord,
  WMS_MODULE,
  type WmsModuleService,
} from "../modules/wms"
import { applyApprovedCircles } from "../tenancy/apply-circles"
import { DEMO_CIRCLES, DEMO_PLATFORM } from "../tenancy/umpesl-hierarchy"

/**
 * Demo Circle set-up and water network for every Project in DEMO_CIRCLES:
 * the demo-only "Demo" Project first (DEMO_PLATFORM), then per Project its
 * Circles → ULBs (approved), then per ULB: 3 DMAs → 7 Sub-DMAs → 4
 * consumers each (mixed categories) → 1 meter each (mostly active, some
 * installed, a few FAULTY for the figures).
 *
 * Where the SRS gives no real data, the values are PLACEHOLDERS that say
 * so: DMAs and Sub-DMAs are named after their codes (in the SRS code
 * format, `DMA-01`, `DMA-01-A`), consumers are "Consumer <number>", meter
 * makes are "Vendor A" / "Vendor B".
 *
 * The network is written THROUGH the scoped service inside the Project's
 * tenant context, exactly as a Project Admin would create it (stamped with
 * the Project, paths set by the server, references checked).
 *
 * ⚠️ DEMO DATA ONLY. Additive and idempotent: records are matched by code /
 * consumer number / serial; missing ones are created, existing ones renamed
 * to the demo names; nothing is deleted. Run after seed-tenancy:
 *
 *   npx medusa exec ./src/scripts/seed-wms-demo.ts
 */

/** The network every demo ULB gets: DMA numbers and their Sub-DMA letters. */
export const DEMO_NETWORK: Array<{ code: string; subs: string[] }> = [
  { code: "DMA-01", subs: ["A", "B", "C"] },
  { code: "DMA-02", subs: ["A", "B"] },
  { code: "DMA-03", subs: ["A", "B"] },
]

/** Placeholder English and Hindi names for a DMA or Sub-DMA code. */
function placeholderNames(code: string): { name: string; name_hi: string } {
  const label = code.replace(/^DMA-/, "")
  return { name: `DMA ${label}`, name_hi: `डीएमए ${label}` }
}

const CATEGORIES = [
  ConsumerCategory.DOMESTIC,
  ConsumerCategory.DOMESTIC,
  ConsumerCategory.COMMERCIAL,
  ConsumerCategory.INSTITUTIONAL,
]

/** Mostly active; every 7th faulty, every 5th only installed. */
function meterStatus(n: number): MeterStatus {
  if (n % 7 === 0) return MeterStatus.FAULTY
  if (n % 5 === 0) return MeterStatus.INSTALLED
  return MeterStatus.ACTIVE
}

export default async function seedWmsDemo({ container }: ExecArgs) {
  const tenancy = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  const wms = container.resolve<WmsModuleService>(WMS_MODULE)
  await tenancy.applySeed(DEMO_PLATFORM)

  const projects = await tenancy.listTenants(
    { code: Object.keys(DEMO_CIRCLES) },
    { order: { code: "ASC" } }
  )
  for (const project of projects) {
    const circles = DEMO_CIRCLES[project.code]
    const { ulbs, created } = await applyApprovedCircles(wms, project.id, circles)
    console.log(
      `[seed-wms-demo] ${project.code}: +${created.circles} Circles, +${created.ulbs} ULBs`
    )
    await runWithTenantContext(
      {
        kind: "tenant",
        tenantId: project.id,
        tenantCode: project.code,
        membershipId: "seed",
        role: "SA",
        scopePaths: [],
      },
      async () => {
        for (const ulb of ulbs.values()) {
          const counts = await seedUlbNetwork(wms, ulb)
          console.log(
            `[seed-wms-demo] ${project.code} / ${ulb.code}: +${counts.dmas} DMAs, +${counts.subs} Sub-DMAs, ` +
              `+${counts.consumers} consumers, +${counts.meters} meters`
          )
        }
      }
    )
  }
}

/**
 * The demo network of one ULB, written through the scoped service.
 * Consumer numbers and meter serials start with the ULB code.
 */
async function seedUlbNetwork(wms: WmsModuleService, ulb: UlbRecord) {
  const short = ulb.code
  const counts = { dmas: 0, subs: 0, consumers: 0, meters: 0 }
  const [dmas] = await wms.listDmasScoped({ ulb_id: ulb.id }, { take: 500 })
  const dmaByCode = new Map(dmas.map((d) => [d.code, d]))
  let n = 0

  for (const [d, spec] of DEMO_NETWORK.entries()) {
    const names = placeholderNames(spec.code)
    let dma = dmaByCode.get(spec.code)
    if (!dma) {
      dma = {
        ...(await wms.createDmaScoped({ ulb_id: ulb.id, code: spec.code, ...names })),
        in_scope: true,
      }
      counts.dmas++
    } else {
      await wms.updateDmaScoped(dma.id, names)
    }

    const [subs] = await wms.listSubDmasScoped({ dma_id: dma.id }, { take: 500 })
    const subByCode = new Map(subs.map((s) => [s.code, s]))
    for (const [s, suffix] of spec.subs.entries()) {
      const code = `${spec.code}-${suffix}`
      const subNames = placeholderNames(code)
      let sub = subByCode.get(code)
      if (!sub) {
        sub = {
          ...(await wms.createSubDmaScoped({ dma_id: dma.id, code, ...subNames })),
          in_scope: true,
        }
        counts.subs++
      } else {
        await wms.updateSubDmaScoped(sub.id, subNames)
      }

      for (let c = 1; c <= 4; c++) {
        n++
        const tag = `${d + 1}${s + 1}${c}`
        const consumerNumber = `${short}-C${tag}`
        const [[existing]] = await wms.listConsumersScoped(
          { ulb_id: ulb.id, consumer_number: consumerNumber },
          { take: 1 }
        )
        const name = `Consumer ${consumerNumber}`
        const consumer =
          existing ??
          (await wms.createConsumerScoped({
            consumer_number: consumerNumber,
            name,
            category: CATEGORIES[c - 1],
            sub_dma_id: sub.id,
            address: `Placeholder address, ${code}, ${ulb.name}`,
          }))
        if (existing) {
          if (existing.name !== name) await wms.updateConsumerScoped(existing.id, { name })
        } else {
          counts.consumers++
        }

        const serial = `${short}-MTR-${tag}`
        const [[meter]] = await wms.listMetersScoped({ serial }, { take: 1 })
        if (!meter) {
          await wms.createMeterScoped({
            serial,
            vendor: c % 2 ? "Vendor A" : "Vendor B",
            consumer_id: consumer.id,
            installed_at: new Date(),
          })
          counts.meters++
        }
        const status = meterStatus(n)
        const [[current]] = await wms.listMetersScoped({ serial }, { take: 1 })
        if (current && current.status !== status) {
          await wms.updateMeterScoped(current.id, { status })
        }
      }
    }
  }
  return counts
}

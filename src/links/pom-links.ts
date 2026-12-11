/**
 * POM Module Links
 *
 * This file defines the links between POM module and other modules.
 * Links are currently placeholders and will be activated when the linked modules are implemented.
 *
 * Future Links:
 * - PurchaseOrder -> Vendor (SRM module)
 * - PurchaseOrderLineItem -> Part (PIM module)
 * - PurchaseOrder -> Invoice (IR module)
 * - Contract -> Vendor (SRM module)
 */

import { POM_MODULE } from "../modules/pom"

// Export module identifier for use in links
export const POM_LINKS = {
  MODULE: POM_MODULE,

  // Linkable entities
  PURCHASE_ORDER: "purchase_order",
  PURCHASE_ORDER_LINE_ITEM: "purchase_order_line_item",
  PURCHASE_ORDER_DELIVERY: "purchase_order_delivery",
  PURCHASE_ORDER_APPROVAL: "purchase_order_approval",
  CONTRACT: "contract",
} as const

/**
 * Link PurchaseOrder to Vendor (SRM module)
 *
 * This link will be activated when the SRM module is implemented.
 * It allows querying vendor details from a purchase order.
 *
 * Usage:
 * ```typescript
 * const { data } = await query.graph({
 *   entity: "purchase_order",
 *   fields: ["*", "vendor.*"],
 * })
 * ```
 */
// TODO: Uncomment when SRM module is implemented
// export const purchaseOrderVendorLink = defineLink(
//   { linkable: POM_MODULE, field: "purchase_order" },
//   { linkable: SRM_MODULE, field: "vendor" }
// )

/**
 * Link PurchaseOrderLineItem to Part (PIM module)
 *
 * This link will be activated when the PIM module is implemented.
 * It allows querying part details from a line item.
 *
 * Usage:
 * ```typescript
 * const { data } = await query.graph({
 *   entity: "purchase_order_line_item",
 *   fields: ["*", "part.*"],
 * })
 * ```
 */
// TODO: Uncomment when PIM module is implemented
// export const lineItemPartLink = defineLink(
//   { linkable: POM_MODULE, field: "purchase_order_line_item" },
//   { linkable: PIM_MODULE, field: "part" }
// )

/**
 * Link PurchaseOrder to Invoice (IR module)
 *
 * This link will be activated when the IR module is implemented.
 * It allows querying invoices linked to a purchase order.
 *
 * Usage:
 * ```typescript
 * const { data } = await query.graph({
 *   entity: "purchase_order",
 *   fields: ["*", "invoices.*"],
 * })
 * ```
 */
// TODO: Uncomment when IR module is implemented
// export const purchaseOrderInvoiceLink = defineLink(
//   { linkable: POM_MODULE, field: "purchase_order" },
//   { linkable: IR_MODULE, field: "invoice" }
// )

/**
 * Link Contract to Vendor (SRM module)
 *
 * This link will be activated when the SRM module is implemented.
 * It allows querying vendor details from a contract.
 *
 * Usage:
 * ```typescript
 * const { data } = await query.graph({
 *   entity: "contract",
 *   fields: ["*", "vendor.*"],
 * })
 * ```
 */
// TODO: Uncomment when SRM module is implemented
// export const contractVendorLink = defineLink(
//   { linkable: POM_MODULE, field: "contract" },
//   { linkable: SRM_MODULE, field: "vendor" }
// )

/**
 * Example of how to define a link when modules are ready:
 *
 * ```typescript
 * import { defineLink } from "@medusajs/framework/utils"
 * import { POM_MODULE } from "../modules/pom"
 * import { SRM_MODULE } from "../modules/srm"
 *
 * export const purchaseOrderVendorLink = defineLink(
 *   {
 *     linkable: POM_MODULE,
 *     field: "purchase_order",
 *     isList: false,
 *   },
 *   {
 *     linkable: SRM_MODULE,
 *     field: "vendor",
 *     isList: false,
 *   }
 * )
 * ```
 *
 * After defining the link, register it in medusa-config.ts:
 *
 * ```typescript
 * module.exports = defineConfig({
 *   // ... other config
 *   links: [
 *     purchaseOrderVendorLink,
 *   ],
 * })
 * ```
 */

export default {
  POM_LINKS,
}

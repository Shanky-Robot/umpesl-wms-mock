import { model } from "@medusajs/framework/utils"

/**
 * The UoM master (F6.1) — names of the containers goods move in.
 *
 * **Holds no conversion factor and no tier.** A case of bolts and a case of
 * bottles are neither the same count nor necessarily the same rank in their
 * respective ladders, so both live on `product_packaging` instead. What is left
 * here is genuinely global: the name.
 *
 * **There was a `category` column, and it was removed.** It was borrowed from
 * Odoo and SAP, where a UoM category is a *dimensional* family — Count, Weight,
 * Volume — whose job is to make "1 pallet = 500 kg" unrepresentable. Nothing
 * here is measured; every unit is counted, so the guardrail had nothing to
 * guard. What shipped instead was a packaging-*level* label (unit vs logistics)
 * that no code read, which promised a distinction it could not deliver. Bring
 * the column back as Count/Weight/Volume the day catch-weight items arrive.
 *
 * `code` is immutable once any ladder references it — a rename would silently
 * change what historical documents appear to say.
 */
const PackagingUnit = model
  .define("packaging_unit", {
    id: model.id().primaryKey(),

    /** Uppercase, stable, referenced by ladders — e.g. `CASE`. */
    code: model.text().searchable(),
    name: model.text().searchable(),
    description: model.text().nullable(),

    /** Withdraws the unit from new ladders without breaking existing ones. */
    is_active: model.boolean().default(true),
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      // Scoped to live rows so a soft-deleted unit does not block re-adding the
      // same code later.
      on: ["code"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default PackagingUnit

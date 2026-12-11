/**
 * Local mirrors of the data-grid filter / group-by type shapes used by
 * `DataTable.Toolbar`'s optional enhanced props.
 *
 * Defining these types in the app instead of importing them from
 * `@medusajs/ui` keeps the routes free of any fork-only symbols. The
 * fork's enhanced toolbar consumes the runtime arrays through the
 * `filterDefinitions` / `groupByDefinitions` props on `DataTable.Toolbar`,
 * which stock `@medusajs/ui` silently ignores. Mirroring the type here
 * means removing the fork does not break TypeScript builds — there is
 * nothing left to import from `@medusajs/ui` that stock does not provide.
 *
 * Keep the shapes in sync with the fork:
 *   medusa/packages/design-system/ui/src/blocks/data-grid/filters/types.ts
 */

export interface FilterOption {
  label: string
  value: string
}

export interface FilterDefinition {
  /** Field name — must match the data-grid column field. */
  field: string
  /** Display label shown in the toolbar. */
  label: string
  /** Filter input type. */
  type: "text" | "number" | "date" | "select" | "boolean"
  /** Options for `select`-type filters. */
  options?: FilterOption[]
  /** Placeholder text for `text` / `number` inputs. */
  placeholder?: string
}

export interface GroupByDefinition {
  /** Field name — must match the data-grid column field. */
  field: string
  /** Display label shown in the group-by dropdown and chip. */
  label: string
  /** Optional formatter applied to each bucket's representative value. */
  formatValue?: (value: unknown) => string
}

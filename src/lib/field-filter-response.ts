/**
 * Apply field-level filtering to every record in an API response, whatever
 * shape the route used to return it.
 *
 * The field-filter middleware used to recognise only a bare array,
 * `{ data: [...] }` / `{ items: [...] }`, and single records under a fixed list
 * of keys (`purchase_order`, `vendor`, `contract`, `document`, `developer`).
 * Every other shape — notably resource-named keys like `{ vendor_items: [...] }`,
 * `{ indents: [...] }`, `{ grn: {...} }` — was passed through UNFILTERED, so a
 * field hidden by policy (e.g. `vendor_item.unit_price`, F4.1 SC-2) reached
 * principals who must not see it.
 *
 * Now every top-level array of records and every top-level record (an object
 * carrying an `id`) is filtered. This is safe to apply broadly because the UAM
 * filter is deny-list based: fields absent from the module's field registry
 * pass through untouched, so unrelated records are not altered. Scalars and
 * metadata (`count`, `limit`, `offset`, …) are left as they are.
 *
 * Only TOP-LEVEL records are filtered, as before; nested child records (e.g.
 * a GRN's `lines`) are not.
 */

/** One record after filtering, with the field metadata UAM reports for it. */
export interface FilteredRecord {
  data: Record<string, unknown>
  hiddenFields: string[]
  maskedFields: string[]
  viewOnlyFields: string[]
  editableFields: string[]
}

/** The two UAM filter operations, bound to the caller's role context. */
export interface RecordFilters {
  filterArray: (records: Record<string, unknown>[]) => Promise<FilteredRecord[]>
  filterOne: (record: Record<string, unknown>) => Promise<FilteredRecord>
}

/** Field metadata attached to a filtered response as `_fieldMeta`. */
export type FieldMeta = Omit<FilteredRecord, "data">

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  )
}

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.length > 0 && value.every(isPlainObject)
}

function metaOf(record: FilteredRecord): FieldMeta {
  return {
    hiddenFields: record.hiddenFields,
    maskedFields: record.maskedFields,
    viewOnlyFields: record.viewOnlyFields,
    editableFields: record.editableFields,
  }
}

/**
 * Filter every record in `data`.
 *
 * - A bare array of records is returned filtered (no metadata, as before).
 * - An object has each top-level record array and each top-level record
 *   filtered; `_fieldMeta` (from the first filtered record) is added when
 *   anything was filtered.
 * - Anything else is returned unchanged.
 */
export async function filterResponseRecords(
  data: unknown,
  filters: RecordFilters
): Promise<unknown> {
  if (isRecordArray(data)) {
    const filtered = await filters.filterArray(data)
    return filtered.map((f) => f.data)
  }

  if (!isPlainObject(data)) {
    return data
  }

  const out: Record<string, unknown> = {}
  let meta: FieldMeta | null = null

  for (const [key, value] of Object.entries(data)) {
    if (isRecordArray(value)) {
      const filtered = await filters.filterArray(value)
      out[key] = filtered.map((f) => f.data)
      meta ??= filtered.length > 0 ? metaOf(filtered[0]) : null
    } else if (isPlainObject(value) && "id" in value) {
      const filtered = await filters.filterOne(value)
      out[key] = filtered.data
      meta ??= metaOf(filtered)
    } else {
      out[key] = value
    }
  }

  if (meta && !("_fieldMeta" in out)) {
    out._fieldMeta = meta
  }
  return out
}

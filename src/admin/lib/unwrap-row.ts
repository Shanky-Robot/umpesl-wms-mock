/**
 * Read the data row out of a DataTable `onRowClick` argument.
 *
 * **The declared type is wrong about the runtime.** `@medusajs/ui` types the
 * callback as `(event, row: TData) => void`, but what arrives is TanStack's Row
 * *wrapper* — an object of ~43 keys where the data sits at `.original`:
 *
 * ```
 * { id: "iitem_01M0...", index: 4, depth: 0, original: { ...the actual row } }
 * ```
 *
 * So `row.someField` type-checks, compiles, and evaluates to `undefined`. There
 * is no error to notice; the screen simply renders blanks, or a boolean reads
 * false and a detail view silently becomes a create form.
 *
 * Most screens escaped this because they only ever read `row.id`, which the
 * wrapper also has (populated from `getRowId`). Only the screens that reached
 * for a data field — or stored the whole row in state — were affected.
 *
 * Narrowing on the presence of `original` rather than casting means this keeps
 * working if the library is ever corrected to match its own types.
 */
export const unwrapRow = <T extends object>(row: T | { original: T }): T =>
  "original" in row ? row.original : row

/**
 * The UAM field catalogue must reach CerbosFieldAuthService at request time.
 * The startup loader that used to wire it never runs under Medusa v2, so the
 * service filtered against the static fallback — which has no entry for
 * vendor_item — and `vendor_item.unit_price` reached every reader (F4.1 SC-2).
 */
import { UAM_MODULE } from "@cortex/uam"

import type { FieldDefinitionProvider } from "../cerbos-field-auth.service"

const mockSetProvider = jest.fn()
jest.mock("../cerbos-field-auth.service", () => ({
  setFieldDefinitionProvider: (...a: unknown[]) => mockSetProvider(...a),
}))

import {
  createUamFieldDefinitionProvider,
  ensureUamFieldDefinitionProvider,
  resetUamFieldDefinitionProviderForTests,
  rowToFieldDefinition,
  type FieldDefinitionRow,
} from "../uam-field-definition-provider"

const unitPrice: FieldDefinitionRow = {
  field_name: "unit_price",
  display_name: "Unit Price",
  category: "financial",
  sensitivity: "confidential",
  mask_config: { editable: true },
}

function uamWith(rows: FieldDefinitionRow[]) {
  return { getFieldDefinitions: jest.fn(async () => rows) }
}

describe("rowToFieldDefinition", () => {
  it("maps a UAM row, reading editable from mask_config", () => {
    expect(rowToFieldDefinition(unitPrice)).toEqual({
      fieldName: "unit_price",
      displayName: "Unit Price",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
      maskConfig: undefined,
    })
  })

  it("defaults a sparse row to a non-editable internal basic_info field", () => {
    expect(
      rowToFieldDefinition({ field_name: "x", display_name: "X" }),
    ).toMatchObject({ category: "basic_info", sensitivity: "internal", editable: false })
  })
})

describe("createUamFieldDefinitionProvider", () => {
  it("reads a module's catalogue from UAM", async () => {
    const uam = uamWith([unitPrice])
    const provider = createUamFieldDefinitionProvider(uam)
    const fields = await provider.getModuleFields("vendor_item")
    expect(uam.getFieldDefinitions).toHaveBeenCalledWith("vendor_item")
    expect(fields.map((f) => f.fieldName)).toEqual(["unit_price"])
    expect(await provider.getFieldDefinition("vendor_item", "nope")).toBeUndefined()
  })
})

describe("ensureUamFieldDefinitionProvider", () => {
  beforeEach(() => {
    resetUamFieldDefinitionProviderForTests()
    mockSetProvider.mockReset()
  })

  it("wires the UAM catalogue into the field-auth service once", async () => {
    const uam = uamWith([unitPrice])
    const resolve = jest.fn((key: string) => {
      expect(key).toBe(UAM_MODULE)
      return uam
    })
    const scope = { resolve } as unknown as Parameters<
      typeof ensureUamFieldDefinitionProvider
    >[0]

    ensureUamFieldDefinitionProvider(scope)
    ensureUamFieldDefinitionProvider(scope)

    expect(resolve).toHaveBeenCalledTimes(1)
    expect(mockSetProvider).toHaveBeenCalledTimes(1)
    const provider = mockSetProvider.mock.calls[0][0] as FieldDefinitionProvider
    const fields = await provider.getModuleFields("vendor_item")
    expect(fields.map((f) => f.fieldName)).toEqual(["unit_price"])
  })

  it("throws (so callers fail closed) when UAM cannot be resolved", () => {
    const scope = {
      resolve: () => {
        throw new Error("not registered")
      },
    } as unknown as Parameters<typeof ensureUamFieldDefinitionProvider>[0]
    expect(() => ensureUamFieldDefinitionProvider(scope)).toThrow("not registered")
    expect(mockSetProvider).not.toHaveBeenCalled()
  })
})

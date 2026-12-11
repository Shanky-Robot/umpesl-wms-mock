import { DomainEventSchema } from "../types"

describe("DomainEventSchema", () => {
  const validInput = {
    aggregateId: "550e8400-e29b-41d4-a716-446655440000",
    aggregateType: "purchase_order",
    eventType: "pom.purchase_order.created",
    payload: { id: "550e8400-e29b-41d4-a716-446655440000", status: "CREATED" },
  }

  describe("aggregateId", () => {
    it("accepts a valid UUID v4", () => {
      expect(DomainEventSchema.safeParse(validInput).success).toBe(true)
    })
    it("accepts a valid ULID (MedusaJS entity ID)", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateId: "01KMD9Q3P25W3BZMM29600W3W8" }).success).toBe(true)
    })
    it("rejects a non-UUID/non-ULID string", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateId: "not-a-uuid" }).success).toBe(false)
    })
    it("rejects an empty string", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateId: "" }).success).toBe(false)
    })
    it("rejects a numeric value", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateId: 12345 }).success).toBe(false)
    })
    it("rejects null", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateId: null }).success).toBe(false)
    })
  })

  describe("aggregateType", () => {
    it("accepts lowercase snake_case", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "purchase_order" }).success).toBe(true)
    })
    it("accepts single word", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "tender" }).success).toBe(true)
    })
    it("accepts alphanumeric with underscores", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "order_v2" }).success).toBe(true)
    })
    it("rejects uppercase letters", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "PurchaseOrder" }).success).toBe(false)
    })
    it("rejects hyphens", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "purchase-order" }).success).toBe(false)
    })
    it("rejects leading underscore", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "_purchase_order" }).success).toBe(false)
    })
    it("rejects leading number", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "2nd_order" }).success).toBe(false)
    })
    it("rejects strings exceeding 50 characters", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "a".repeat(51) }).success).toBe(false)
    })
    it("accepts exactly 50 characters", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "a".repeat(50) }).success).toBe(true)
    })
    it("rejects empty string", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "" }).success).toBe(false)
    })
    it("rejects spaces", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, aggregateType: "purchase order" }).success).toBe(false)
    })
  })

  describe("eventType", () => {
    it("accepts valid three-segment format (module.entity.action)", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "pom.purchase_order.created" }).success).toBe(true)
    })
    it("accepts segments with numbers", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "pom.order_v2.approved" }).success).toBe(true)
    })
    it("rejects two-segment format", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "purchase_order.created" }).success).toBe(false)
    })
    it("rejects four-segment format", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "pom.purchase_order.line_item.created" }).success).toBe(false)
    })
    it("rejects uppercase segments", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "POM.PurchaseOrder.Created" }).success).toBe(false)
    })
    it("rejects segments with hyphens", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "pom.purchase-order.created" }).success).toBe(false)
    })
    it("rejects empty string", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "" }).success).toBe(false)
    })
    it("rejects strings exceeding 100 characters", () => {
      const longEventType = `${"a".repeat(40)}.${"b".repeat(40)}.${"c".repeat(21)}`
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: longEventType }).success).toBe(false)
    })
    it("rejects segment starting with a number", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, eventType: "pom.2nd_order.created" }).success).toBe(false)
    })
  })

  describe("payload", () => {
    it("accepts a plain object", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: { key: "value" } }).success).toBe(true)
    })
    it("accepts an empty object", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: {} }).success).toBe(true)
    })
    it("accepts nested objects", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: { nested: { deeply: { value: 42 } } } }).success).toBe(true)
    })
    it("accepts arrays in payload", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: { items: [1, 2, 3] } }).success).toBe(true)
    })
    it("rejects null payload", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: null }).success).toBe(false)
    })
    it("rejects string payload", () => {
      expect(DomainEventSchema.safeParse({ ...validInput, payload: "not an object" }).success).toBe(false)
    })
  })

  describe("missing fields", () => {
    it("rejects when aggregateId is missing", () => {
      const { aggregateId, ...rest } = validInput
      expect(DomainEventSchema.safeParse(rest).success).toBe(false)
    })
    it("rejects when aggregateType is missing", () => {
      const { aggregateType, ...rest } = validInput
      expect(DomainEventSchema.safeParse(rest).success).toBe(false)
    })
    it("rejects when eventType is missing", () => {
      const { eventType, ...rest } = validInput
      expect(DomainEventSchema.safeParse(rest).success).toBe(false)
    })
    it("rejects when payload is missing", () => {
      const { payload, ...rest } = validInput
      expect(DomainEventSchema.safeParse(rest).success).toBe(false)
    })
  })
})

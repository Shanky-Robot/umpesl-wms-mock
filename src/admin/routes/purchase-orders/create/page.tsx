import {
  Container,
  Heading,
  Text,
  Button,
  Input,
  Label,
  Textarea,
  Select,
  IconButton,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowLeft, PlusMini, Trash } from "@medusajs/icons"
import { useState, useEffect } from "react"
import { useNavigate, Link } from "react-router-dom"

import { PackAdvice } from "./pack-advice"
import { useDistributionLookups } from "../../../hooks/use-distribution-lookups"

interface LineItemInput {
  id: string
  /** Set when the line was picked from the catalogue; blank for ad-hoc lines. */
  inventory_item_id: string
  part_id: string
  description: string
  quantity_ordered: string
  unit_of_measure: string
  unit_price: string
}

interface VendorOption {
  id: string
  vendor_code: string
  name: string
  lead_time_days: number | null
}

interface CatalogueItem {
  id: string
  sku: string | null
  title: string | null
}

interface Contract {
  id: string
  contract_number: string
  title: string
  vendor_id: string
}

const CreatePurchaseOrderPage = () => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [contracts, setContracts] = useState<Contract[]>([])
  // Warehouses for the destination picker. Stores are excluded: a purchase
  // order is a vendor delivery into a warehouse; a store is served by an
  // indent from one, never directly by a supplier.
  const { warehouses, loading: lookupsLoading } = useDistributionLookups()

  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([])
  const [vendors, setVendors] = useState<VendorOption[]>([])

  // Form state
  const [vendorId, setVendorId] = useState("")
  const [contractId, setContractId] = useState("__none__")
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("")
  const [paymentTerms, setPaymentTerms] = useState("__none__")
  const [currency, setCurrency] = useState("INR")
  /*
   * Where the goods are delivered.
   *
   * Receiving books stock into this location, so an order without one records
   * a receipt that moves nothing — which is what the "no destination" badge on
   * Vendor Receipts was reporting. There was no control for it at all.
   */
  const [locationId, setLocationId] = useState("")
  const [notes, setNotes] = useState("")
  const [lineItems, setLineItems] = useState<LineItemInput[]>([
    {
      id: "1",
      inventory_item_id: "",
      part_id: "",
      description: "",
      quantity_ordered: "",
      unit_of_measure: "EA",
      unit_price: "",
    },
  ])

  // Fetch contracts for dropdown
  useEffect(() => {
    const fetchContracts = async () => {
      try {
        const response = await fetch("/admin/contracts?status=active&limit=100")
        const data = await response.json()
        setContracts(data.contracts || [])
      } catch (error) {
        console.error("Failed to fetch contracts:", error)
      }
    }
    fetchContracts()
  }, [])

  // The catalogue drives the item picker, which is what gives a line its ladder.
  useEffect(() => {
    const fetchCatalogue = async () => {
      try {
        const response = await fetch("/admin/inventory-items?limit=1000", {
          credentials: "include",
        })
        const data = await response.json()
        setCatalogue(data.inventory_items || [])
      } catch (error) {
        // The picker degrades to "not in catalogue"; the form still works.
        console.error("Failed to fetch catalogue:", error)
      }
    }
    fetchCatalogue()
  }, [])

  // Vendors, so the field can be a picker rather than an id box. Typing a raw
  // id is the single easiest way to get a purchase order wrong, and the id is
  // not something anybody knows by heart.
  useEffect(() => {
    const fetchVendors = async () => {
      try {
        const response = await fetch("/admin/vendors?limit=200", {
          credentials: "include",
        })
        const data = await response.json()
        setVendors(data.vendors || [])
      } catch (error) {
        // Falls back to the id field below, so the form still works.
        console.error("Failed to fetch vendors:", error)
      }
    }
    fetchVendors()
  }, [])

  const addLineItem = () => {
    setLineItems([
      ...lineItems,
      {
        id: String(Date.now()),
        inventory_item_id: "",
        part_id: "",
        description: "",
        quantity_ordered: "",
        unit_of_measure: "EA",
        unit_price: "",
      },
    ])
  }

  const removeLineItem = (id: string) => {
    if (lineItems.length === 1) {
      toast.error("At least one line item is required")
      return
    }
    setLineItems(lineItems.filter((item) => item.id !== id))
  }

  const updateLineItem = (id: string, field: keyof LineItemInput, value: string) => {
    setLineItems(
      lineItems.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  /**
   * Attach a line to a catalogue item, filling in what the item already knows.
   *
   * The description is overwritten rather than merged: a line that says one
   * thing and points at another is worse than either alone, and the field stays
   * editable for anyone who wants to qualify it.
   */
  const selectCatalogueItem = async (lineId: string, value: string) => {
    const chosen =
      value === "__custom__" ? null : catalogue.find((row) => row.id === value)

    setLineItems((current) =>
      current.map((line) =>
        line.id === lineId
          ? {
              ...line,
              inventory_item_id: chosen?.id ?? "",
              description: chosen?.title ?? (chosen ? line.description : ""),
              part_id: chosen?.sku ?? line.part_id,
              // Cleared so a stale price from the previous item cannot survive
              // the swap — a wrong price that looks deliberate is the worst
              // outcome here.
              unit_price: "",
            }
          : line
      )
    )

    if (!chosen) {
      return
    }

    // The price is a fact the system already holds: it is what this vendor
    // charges for this item. Asking a buyer to remember it invites a typo on
    // the one field nobody double-checks, and the sourcing screen is where the
    // number is maintained anyway.
    try {
      const params = new URLSearchParams({
        inventory_item_id: chosen.id,
        limit: "50",
      })
      if (vendorId) {
        params.set("vendor_id", vendorId)
      }
      const response = await fetch(`/admin/vendor-items?${params}`, {
        credentials: "include",
      })
      if (!response.ok) {
        return
      }
      const data = await response.json()
      const mappings: {
        unit_price: number | string | null
        is_preferred: boolean
      }[] = data.vendor_items ?? []
      // Preferred supplier first; otherwise whichever mapping exists.
      const source =
        mappings.find((mapping) => mapping.is_preferred) ?? mappings[0]
      if (source?.unit_price != null) {
        setLineItems((current) =>
          current.map((line) =>
            line.id === lineId
              ? { ...line, unit_price: String(source.unit_price) }
              : line
          )
        )
      }
    } catch {
      // Leaves the field empty and editable — better than a guessed price.
    }
  }

  const calculateTotal = () => {
    return lineItems.reduce((sum, item) => {
      const qty = parseFloat(item.quantity_ordered) || 0
      const price = parseFloat(item.unit_price) || 0
      return sum + qty * price
    }, 0)
  }

  const handleContractChange = (value: string) => {
    setContractId(value)
    if (value !== "__none__") {
      const contract = contracts.find((c) => c.id === value)
      if (contract) {
        setVendorId(contract.vendor_id)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validation
    if (!vendorId.trim()) {
      toast.error("Vendor ID is required")
      return
    }
    if (!locationId) {
      // Enforced rather than optional: an order with no destination produces a
      // receipt that records a document and moves no stock, which looks like a
      // working flow right up until someone checks the ledger.
      toast.error("Choose the warehouse this order is delivered to")
      return
    }
    if (!expectedDeliveryDate) {
      toast.error("Expected delivery date is required")
      return
    }

    const validLineItems = lineItems.filter(
      (item) => item.description.trim() && item.quantity_ordered && item.unit_price
    )
    if (validLineItems.length === 0) {
      toast.error("At least one complete line item is required")
      return
    }

    setLoading(true)
    try {
      const response = await fetch("/admin/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendorId,
          location_id: locationId || undefined,
          contract_id: contractId !== "__none__" ? contractId : undefined,
          expected_delivery_date: new Date(expectedDeliveryDate).toISOString(),
          payment_terms: paymentTerms !== "__none__" ? paymentTerms : undefined,
          currency,
          notes: notes || undefined,
          line_items: validLineItems.map((item) => ({
            part_id: item.part_id || undefined,
            // Captured by the item picker all along; it was simply never sent,
            // so receiving had nothing to move stock OF.
            inventory_item_id: item.inventory_item_id || undefined,
            description: item.description,
            quantity_ordered: Number(item.quantity_ordered),
            unit_of_measure: item.unit_of_measure,
            unit_price: Number(item.unit_price),
          })),
        }),
      })

      if (response.ok) {
        const data = await response.json()
        toast.success(`Purchase order ${data.purchase_order.po_number} created`)
        navigate(`/purchase-orders/${data.purchase_order.id}`)
      } else {
        const error = await response.json()
        if (error.errors) {
          toast.error(error.errors[0]?.message || "Validation failed")
        } else {
          toast.error(error.message || "Failed to create purchase order")
        }
      }
    } catch {
      toast.error("Failed to create purchase order")
    } finally {
      setLoading(false)
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
    }).format(amount)
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center gap-4 px-6 py-4">
        <Link to="/purchase-orders">
          <IconButton variant="transparent">
            <ArrowLeft />
          </IconButton>
        </Link>
        <div>
          <Heading level="h1">Create Purchase Order</Heading>
          <Text className="text-ui-fg-subtle">
            Create a new purchase order with line items
          </Text>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {/* Basic Info */}
        <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="contract">Contract (Optional)</Label>
            <Select value={contractId} onValueChange={handleContractChange}>
              <Select.Trigger className="mt-2">
                <Select.Value placeholder="Select a contract" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="__none__">No Contract</Select.Item>
                {contracts.map((contract) => (
                  <Select.Item key={contract.id} value={contract.id}>
                    {contract.contract_number} - {contract.title}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <div>
            <Label htmlFor="locationId">Deliver to *</Label>
            <Select value={locationId} onValueChange={setLocationId}>
              <Select.Trigger id="locationId" className="mt-2">
                <Select.Value
                  placeholder={
                    lookupsLoading ? "Loading…" : "Choose a warehouse"
                  }
                />
              </Select.Trigger>
              <Select.Content>
                {warehouses.map((warehouse) => (
                  <Select.Item
                    key={warehouse.stock_location_id}
                    value={warehouse.stock_location_id}
                  >
                    {warehouse.name ?? warehouse.code}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
            <Text size="small" className="text-ui-fg-subtle mt-1">
              Receiving books the stock into this warehouse.
            </Text>
          </div>
          <div>
            <Label htmlFor="vendorId">Vendor *</Label>
            {vendors.length > 0 ? (
              <Select value={vendorId} onValueChange={setVendorId}>
                <Select.Trigger id="vendorId" className="mt-2">
                  <Select.Value placeholder="Choose a vendor" />
                </Select.Trigger>
                <Select.Content>
                  {vendors.map((vendor) => (
                    <Select.Item key={vendor.id} value={vendor.id}>
                      {vendor.name}
                      {vendor.lead_time_days
                        ? ` · ${vendor.lead_time_days}d lead time`
                        : ""}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            ) : (
              // Only if the vendor list failed to load — better than a form
              // that cannot be submitted at all.
              <Input
                id="vendorId"
                placeholder="Enter vendor ID"
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="mt-2"
                required
              />
            )}
          </div>
          <div>
            <Label htmlFor="expectedDeliveryDate">Expected Delivery Date *</Label>
            <Input
              id="expectedDeliveryDate"
              type="date"
              value={expectedDeliveryDate}
              onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              className="mt-2"
              required
            />
          </div>
          <div>
            <Label htmlFor="paymentTerms">Payment Terms</Label>
            <Select value={paymentTerms} onValueChange={setPaymentTerms}>
              <Select.Trigger className="mt-2">
                <Select.Value placeholder="Select payment terms" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="__none__">None</Select.Item>
                <Select.Item value="NET15">NET 15</Select.Item>
                <Select.Item value="NET30">NET 30</Select.Item>
                <Select.Item value="NET45">NET 45</Select.Item>
                <Select.Item value="NET60">NET 60</Select.Item>
                <Select.Item value="COD">Cash on Delivery</Select.Item>
                <Select.Item value="PREPAID">Prepaid</Select.Item>
              </Select.Content>
            </Select>
          </div>
          <div>
            <Label htmlFor="currency">Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <Select.Trigger className="mt-2">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="INR">INR - Indian Rupee</Select.Item>
                <Select.Item value="USD">USD - US Dollar</Select.Item>
                <Select.Item value="EUR">EUR - Euro</Select.Item>
                <Select.Item value="GBP">GBP - British Pound</Select.Item>
              </Select.Content>
            </Select>
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              placeholder="Add any additional notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-2"
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="px-6 py-4">
          <div className="mb-4 flex items-center justify-between">
            <Heading level="h2">Line Items</Heading>
            <Button type="button" variant="secondary" onClick={addLineItem}>
              <PlusMini />
              Add Item
            </Button>
          </div>

          <div className="space-y-4">
            {lineItems.map((item, _index) => (
              <div
                key={item.id}
                className="bg-ui-bg-subtle grid grid-cols-12 gap-4 rounded-lg p-4"
              >
                <div className="col-span-12 md:col-span-4">
                  <Label>Item *</Label>
                  {/* Picking from the catalogue is what makes the rest of the
                      line intelligent — without an item there is no ladder, so
                      no pack sizes and no advice. Free text stays available for
                      one-off lines the catalogue does not carry. */}
                  <Select
                    value={item.inventory_item_id || "__custom__"}
                    onValueChange={(value) =>
                      void selectCatalogueItem(item.id, value)
                    }
                  >
                    <Select.Trigger className="mt-1">
                      <Select.Value placeholder="Choose an item" />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="__custom__">
                        Not in catalogue — type below
                      </Select.Item>
                      {catalogue.map((row) => (
                        <Select.Item key={row.id} value={row.id}>
                          {row.title ?? row.sku ?? row.id}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                  {/* Only for lines the catalogue does not carry. Showing it
                      alongside a chosen item repeated the same name twice, which
                      read as a rendering fault. */}
                  {!item.inventory_item_id && (
                    <Input
                      placeholder="Item description"
                      value={item.description}
                      onChange={(e) =>
                        updateLineItem(item.id, "description", e.target.value)
                      }
                      className="mt-1"
                    />
                  )}
                </div>
                <div className="col-span-6 md:col-span-2">
                  <Label>Part ID</Label>
                  <Input
                    placeholder="Part ID"
                    value={item.part_id}
                    onChange={(e) => updateLineItem(item.id, "part_id", e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div className="col-span-6 md:col-span-1">
                  <Label>Qty *</Label>
                  <Input
                    type="number"
                    placeholder="0"
                    value={item.quantity_ordered}
                    onChange={(e) => updateLineItem(item.id, "quantity_ordered", e.target.value)}
                    className="mt-1"
                    min="1"
                  />
                </div>
                <div className="col-span-4 md:col-span-1">
                  <Label>UoM</Label>
                  <Select
                    value={item.unit_of_measure}
                    onValueChange={(value) => updateLineItem(item.id, "unit_of_measure", value)}
                  >
                    <Select.Trigger className="mt-1">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="EA">EA</Select.Item>
                      <Select.Item value="SET">SET</Select.Item>
                      <Select.Item value="KG">KG</Select.Item>
                      <Select.Item value="LTR">LTR</Select.Item>
                      <Select.Item value="MTR">MTR</Select.Item>
                      <Select.Item value="BOX">BOX</Select.Item>
                    </Select.Content>
                  </Select>
                </div>
                <div className="col-span-4 md:col-span-2">
                  <Label>Unit Price *</Label>
                  <Input
                    type="number"
                    placeholder="0.00"
                    value={item.unit_price}
                    onChange={(e) => updateLineItem(item.id, "unit_price", e.target.value)}
                    className="mt-1"
                    min="0"
                    step="0.01"
                  />
                  {/* Stays editable — a one-off negotiated rate is a real thing
                      — but says where the number came from, so a buyer knows
                      whether they are confirming or overriding. */}
                  {item.inventory_item_id && item.unit_price && (
                    <Text size="xsmall" className="mt-1 text-ui-fg-muted">
                      From vendor terms
                    </Text>
                  )}
                </div>
                <div className="col-span-3 md:col-span-1">
                  <Label>Total</Label>
                  <Text className="mt-3 font-medium">
                    {formatCurrency(
                      (parseFloat(item.quantity_ordered) || 0) *
                        (parseFloat(item.unit_price) || 0)
                    )}
                  </Text>
                </div>
                <div className="col-span-1 flex items-end justify-end">
                  <IconButton
                    type="button"
                    variant="transparent"
                    onClick={() => removeLineItem(item.id)}
                    className="text-ui-fg-error"
                  >
                    <Trash />
                  </IconButton>
                </div>

                {/* Spans the row: the advice is about the line as a whole, not
                    about the quantity field it sits under. */}
                {item.inventory_item_id && (
                  <div className="col-span-12">
                    <PackAdvice
                      inventoryItemId={item.inventory_item_id}
                      quantity={Number(item.quantity_ordered) || 0}
                      onApply={(baseQuantity) =>
                        updateLineItem(
                          item.id,
                          "quantity_ordered",
                          String(baseQuantity)
                        )
                      }
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="mt-6 flex justify-end">
            <div className="bg-ui-bg-base rounded-lg border p-4">
              <Text className="text-ui-fg-subtle text-sm">Total Amount</Text>
              <Text className="text-xl font-bold">{formatCurrency(calculateTotal())}</Text>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 px-6 py-4">
          <Link to="/purchase-orders">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" disabled={loading}>
            {loading ? "Creating..." : "Create Purchase Order"}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default CreatePurchaseOrderPage

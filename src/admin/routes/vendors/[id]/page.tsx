import {
  Container,
  Heading,
  Button,
  Badge,
  Text,
  Tabs,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
  toast,
} from "@medusajs/ui"
import type {
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import {
  ArrowUturnLeft,
  PencilSquare,
  Check,
  XMark,
  ExclamationCircle,
} from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useParams, useNavigate } from "react-router-dom"
import { DocumentAttachments } from "@medusajs/dashboard"
import {
  errorMessageOf,
  VendorRiskBadge,
  VendorRiskSection,
  type VendorRisk,
} from "./vendor-risk"

/**
 * One item this vendor supplies — a `vendor_item` mapping, plus the item's
 * readable label.
 *
 * The mapping is the thing that makes a vendor orderable for an item at all,
 * so the tab is not a convenience: a vendor with none cannot be chosen by the
 * engine for anything, however good their terms.
 */
interface SuppliedItem {
  id: string
  inventory_item_id: string
  item_label: string
  vendor_sku: string | null
  unit_price: number | null
  lead_time_days: number | null
  min_order_quantity: number | null
  is_preferred: boolean
  is_active: boolean
}

interface Vendor {
  id: string
  vendor_code: string
  name: string
  legal_name: string
  vendor_type: string
  status: string
  gst_number: string | null
  pan_number: string | null
  msme_registered: boolean
  msme_number: string | null
  msme_category: string | null
  primary_contact_name: string
  primary_contact_email: string
  primary_contact_phone: string
  website: string | null
  address_line_1: string
  address_line_2: string | null
  city: string
  state: string
  postal_code: string
  country: string
  bank_name: string | null
  bank_account_number: string | null
  bank_ifsc_code: string | null
  bank_branch: string | null
  payment_terms_default: string
  credit_limit: number | null
  credit_days: number
  rating: number | null
  // Replenishment terms (F5.1). The engine reads these; until now nothing
  // displayed them, so a lead time could be wrong and invisible at once.
  lead_time_days: number | null
  /** DERIVED from measured deliveries — never typed. */
  lead_time_stddev_days: number | null
  lead_time_observation_count: number | null
  order_calendar: string[] | null
  min_order_value: number | null
  total_orders: number
  total_order_value: number
  on_time_delivery_rate: number | null
  quality_rating: number | null
  notes: string | null
  blacklist_reason: string | null
  blacklisted_at: string | null
  risk_level: VendorRisk["risk_level"]
  risk_reason: string | null
  risk_assessed_by: string | null
  risk_assessed_at: string | null
  created_at: string
  updated_at: string
}

interface PurchaseOrder {
  id: string
  po_number: string
  status: string
  order_date: string
  total_amount: number
  currency: string
}

interface Contract {
  id: string
  contract_number: string
  title: string
  status: string
  start_date: string
  end_date: string
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey"> = {
  pending_approval: "blue",
  active: "green",
  inactive: "grey",
  blacklisted: "red",
}

const poStatusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  in_progress: "orange",
  partially_delivered: "orange",
  delivered: "green",
  closed: "purple",
  cancelled: "red",
}

// PO columns
const poColumnHelper = createDataTableColumnHelper<PurchaseOrder>()
const poColumns = [
  poColumnHelper.accessor("po_number", {
    header: "PO Number",
    enableSorting: true,
    sortLabel: "PO Number",
    cell: ({ getValue, row }) => (
      <Link to={`/purchase-orders/${row.original.id}`} className="text-ui-fg-interactive hover:underline">
        {getValue()}
      </Link>
    ),
  }),
  poColumnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) => (
      <Badge color={poStatusColors[getValue()]}>
        {getValue().replace(/_/g, " ")}
      </Badge>
    ),
  }),
  poColumnHelper.accessor("order_date", {
    header: "Order Date",
    enableSorting: true,
    sortLabel: "Order Date",
    cell: ({ getValue }) => new Date(getValue()).toLocaleDateString(),
  }),
  poColumnHelper.accessor("total_amount", {
    header: "Amount",
    enableSorting: true,
    sortLabel: "Amount",
    cell: ({ row }) =>
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: row.original.currency || "INR",
      }).format(row.original.total_amount),
  }),
]

// Contract columns
const contractColumnHelper = createDataTableColumnHelper<Contract>()
const contractColumns = [
  contractColumnHelper.accessor("contract_number", {
    header: "Contract Number",
    enableSorting: true,
    sortLabel: "Contract Number",
    cell: ({ getValue, row }) => (
      <Link to={`/contracts/${row.original.id}`} className="text-ui-fg-interactive hover:underline">
        {getValue()}
      </Link>
    ),
  }),
  contractColumnHelper.accessor("title", {
    header: "Title",
    enableSorting: true,
    sortLabel: "Title",
  }),
  contractColumnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) => (
      <Badge color={getValue() === "active" ? "green" : "grey"}>
        {getValue()}
      </Badge>
    ),
  }),
  contractColumnHelper.accessor("start_date", {
    header: "Start Date",
    enableSorting: true,
    sortLabel: "Start Date",
    cell: ({ getValue }) => new Date(getValue()).toLocaleDateString(),
  }),
  contractColumnHelper.accessor("end_date", {
    header: "End Date",
    enableSorting: true,
    sortLabel: "End Date",
    cell: ({ getValue }) => new Date(getValue()).toLocaleDateString(),
  }),
]

const VendorDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [vendor, setVendor] = useState<Vendor | null>(null)
  const [suppliedItems, setSuppliedItems] = useState<SuppliedItem[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [contracts, setContracts] = useState<Contract[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  // PO DataTable state
  const [poSorting, setPoSorting] = useState<DataTableSortingState | null>(null)
  const [poPagination, setPoPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  // Contract DataTable state
  const [contractSorting, setContractSorting] = useState<DataTableSortingState | null>(null)
  const [contractPagination, setContractPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchVendor = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/admin/vendors/${id}`)
      const data = await response.json()

      if (!response.ok) {
        setError(data.error?.message || data.message || `Error ${response.status}`)
        return
      }

      setVendor(data.vendor)

      try {
        const poResponse = await fetch(`/admin/vendors/${id}/purchase-orders`)
        if (poResponse.ok) {
          const poData = await poResponse.json()
          setPurchaseOrders(poData.purchase_orders || [])
          setContracts(poData.contracts || [])
        }
      } catch {
        // PO history fetch is non-critical
      }

      // What this vendor supplies. Non-critical like the PO history: the page
      // is still useful without it, and failing the whole vendor view because
      // a secondary list did not load would be a worse trade.
      try {
        const [mappingRes, itemRes] = await Promise.all([
          fetch(`/admin/vendor-items?vendor_id=${id}&limit=500`, {
            credentials: "include",
          }),
          fetch("/admin/inventory-items?limit=1000", {
            credentials: "include",
          }),
        ])

        if (mappingRes.ok) {
          const mappingData = await mappingRes.json()
          const itemData = itemRes.ok
            ? await itemRes.json()
            : { inventory_items: [] }

          const labelById = new Map(
            (
              itemData.inventory_items as {
                id: string
                sku: string | null
                title: string | null
              }[]
            ).map((item) => [item.id, item.sku ?? item.title ?? item.id])
          )

          setSuppliedItems(
            (mappingData.vendor_items ?? []).map(
              (mapping: SuppliedItem & { inventory_item_id: string }) => ({
                ...mapping,
                item_label:
                  labelById.get(mapping.inventory_item_id) ??
                  mapping.inventory_item_id,
              })
            )
          )
        }
      } catch {
        // Supplied-items fetch is non-critical
      }
    } catch (err) {
      console.error("Failed to fetch vendor:", err)
      setError("Failed to load vendor. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchVendor()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleActivate = async () => {
    setActionLoading(true)
    try {
      const res = await fetch(`/admin/vendors/${id}/activate`, { method: "POST" })
      // A denial is expected here (risk ceiling, own vendor, own
      // assessment) — show the server's reason instead of doing nothing.
      if (!res.ok) {
        toast.error(await errorMessageOf(res, "Couldn't activate the vendor"))
        return
      }
      fetchVendor()
    } catch (error) {
      console.error("Failed to activate vendor:", error)
    } finally {
      setActionLoading(false)
    }
  }

  const handleDeactivate = async () => {
    setActionLoading(true)
    try {
      await fetch(`/admin/vendors/${id}/deactivate`, { method: "POST" })
      fetchVendor()
    } catch (error) {
      console.error("Failed to deactivate vendor:", error)
    } finally {
      setActionLoading(false)
    }
  }

  const handleBlacklist = async () => {
    const reason = prompt("Enter reason for blacklisting:")
    if (!reason) return

    setActionLoading(true)
    try {
      await fetch(`/admin/vendors/${id}/blacklist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      })
      fetchVendor()
    } catch (error) {
      console.error("Failed to blacklist vendor:", error)
    } finally {
      setActionLoading(false)
    }
  }

  const formatCurrency = (amount: number, currency = "INR") => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
    }).format(amount)
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString()
  }

  const renderRating = (rating: number | null) => {
    if (!rating) return "-"
    const stars = "\u2605".repeat(Math.round(rating)) + "\u2606".repeat(5 - Math.round(rating))
    return <span className="text-yellow-500">{stars}</span>
  }

  // PO table with sorting
  const sortedPOs = useMemo(() => {
    const result = [...purchaseOrders]
    if (poSorting) {
      const { id: sortId, desc } = poSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [purchaseOrders, poSorting])

  const pagedPOs = useMemo(
    () =>
      sortedPOs.slice(
        poPagination.pageIndex * poPagination.pageSize,
        (poPagination.pageIndex + 1) * poPagination.pageSize
      ),
    [sortedPOs, poPagination]
  )

  const poTable = useDataTable({
    data: pagedPOs,
    columns: poColumns,
    getRowId: (row) => row.id,
    rowCount: purchaseOrders.length,
    isLoading: loading,
    sorting: { state: poSorting, onSortingChange: setPoSorting },
    pagination: { state: poPagination, onPaginationChange: setPoPagination },
    onRowClick: (_event, row) => {
      navigate(`/purchase-orders/${row.id}`)
    },
  })

  // Contract table with sorting
  const sortedContracts = useMemo(() => {
    const result = [...contracts]
    if (contractSorting) {
      const { id: sortId, desc } = contractSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [contracts, contractSorting])

  const pagedContracts = useMemo(
    () =>
      sortedContracts.slice(
        contractPagination.pageIndex * contractPagination.pageSize,
        (contractPagination.pageIndex + 1) * contractPagination.pageSize
      ),
    [sortedContracts, contractPagination]
  )

  const contractTable = useDataTable({
    data: pagedContracts,
    columns: contractColumns,
    getRowId: (row) => row.id,
    rowCount: contracts.length,
    isLoading: loading,
    sorting: { state: contractSorting, onSortingChange: setContractSorting },
    pagination: { state: contractPagination, onPaginationChange: setContractPagination },
    onRowClick: (_event, row) => {
      navigate(`/contracts/${row.id}`)
    },
  })

  if (loading) {
    return (
      <Container className="p-6">
        <Text>Loading...</Text>
      </Container>
    )
  }

  if (error || !vendor) {
    return (
      <Container className="p-6">
        <div className="flex flex-col items-center justify-center py-10">
          <Text className="text-ui-fg-error mb-2">{error || "Vendor not found"}</Text>
          <Link to="/vendors">
            <Button variant="secondary">Back to Vendors</Button>
          </Link>
        </div>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/vendors">
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <Heading level="h1">{vendor.name}</Heading>
              <Badge color={statusColors[vendor.status]}>
                {vendor.status.replace(/_/g, " ")}
              </Badge>
              <VendorRiskBadge level={vendor.risk_level} />
            </div>
            <Text className="text-ui-fg-subtle">{vendor.vendor_code}</Text>
          </div>
        </div>
        <div className="flex gap-2">
          {vendor.status === "pending_approval" && (
            <Button variant="primary" onClick={handleActivate} disabled={actionLoading}>
              <Check />
              Approve
            </Button>
          )}
          {vendor.status === "active" && (
            <Button variant="secondary" onClick={handleDeactivate} disabled={actionLoading}>
              <XMark />
              Deactivate
            </Button>
          )}
          {vendor.status === "inactive" && (
            <Button variant="primary" onClick={handleActivate} disabled={actionLoading}>
              <Check />
              Activate
            </Button>
          )}
          {vendor.status !== "blacklisted" && (
            <Button variant="danger" onClick={handleBlacklist} disabled={actionLoading}>
              <ExclamationCircle />
              Blacklist
            </Button>
          )}
          <Link to={`/vendors/${id}/edit`}>
            <Button variant="secondary">
              <PencilSquare />
              Edit
            </Button>
          </Link>
        </div>
      </div>

      {/* Blacklist Warning */}
      {vendor.status === "blacklisted" && (
        <div className="bg-ui-bg-subtle-hover px-6 py-3 flex items-center gap-2">
          <ExclamationCircle className="text-ui-fg-error" />
          <Text className="text-ui-fg-error">
            Blacklisted on {formatDate(vendor.blacklisted_at!)}: {vendor.blacklist_reason}
          </Text>
        </div>
      )}

      {/* Tabs */}
      <div className="px-6 py-4">
        <Tabs defaultValue="overview">
          <Tabs.List>
            <Tabs.Trigger value="overview">Overview</Tabs.Trigger>
            <Tabs.Trigger value="items">Items Supplied ({suppliedItems.length})</Tabs.Trigger>
            <Tabs.Trigger value="orders">Purchase Orders ({purchaseOrders.length})</Tabs.Trigger>
            <Tabs.Trigger value="contracts">Contracts ({contracts.length})</Tabs.Trigger>
            <Tabs.Trigger value="performance">Performance</Tabs.Trigger>
            <Tabs.Trigger value="documents">Documents</Tabs.Trigger>
          </Tabs.List>

          {/* Overview Tab */}
          <Tabs.Content value="overview" className="pt-6">
            <div className="grid grid-cols-2 gap-8">
              {/* Basic Info */}
              <div>
                <Heading level="h3" className="mb-4">Basic Information</Heading>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Legal Name</dt>
                    <dd>{vendor.legal_name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Type</dt>
                    <dd className="capitalize">{vendor.vendor_type.replace(/_/g, " ")}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Website</dt>
                    <dd>{vendor.website || "-"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Payment Terms</dt>
                    <dd>{vendor.payment_terms_default}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Credit Days</dt>
                    <dd>{vendor.credit_days}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Credit Limit</dt>
                    <dd>{vendor.credit_limit ? formatCurrency(vendor.credit_limit) : "-"}</dd>
                  </div>
                </dl>
              </div>

              <VendorRiskSection
                vendorId={vendor.id}
                risk={vendor}
                onSaved={fetchVendor}
              />

              {/* Supply terms — what the replenishment engine actually reads */}
              <div>
                <Heading level="h3" className="mb-4">Supply Terms</Heading>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Lead Time</dt>
                    <dd>
                      {vendor.lead_time_days == null
                        ? "-"
                        : `${vendor.lead_time_days} days`}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Measured Spread</dt>
                    <dd>
                      {/* Below five deliveries the spread is a guess, and the
                          engine buffers pessimistically and says so. Showing
                          the count is how someone knows which they are looking
                          at. */}
                      {vendor.lead_time_stddev_days != null &&
                      (vendor.lead_time_observation_count ?? 0) >= 5 ? (
                        `±${vendor.lead_time_stddev_days} days over ${vendor.lead_time_observation_count} deliveries`
                      ) : (
                        <span className="text-ui-fg-muted">
                          Not yet proven ({vendor.lead_time_observation_count ?? 0}{" "}
                          measured)
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Order Days</dt>
                    <dd>
                      {vendor.order_calendar?.length ? (
                        <span className="uppercase">
                          {vendor.order_calendar.join(", ")}
                        </span>
                      ) : (
                        <span className="text-ui-fg-muted">
                          Any day (assumed)
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Min Order Value</dt>
                    <dd>
                      {vendor.min_order_value
                        ? formatCurrency(vendor.min_order_value)
                        : "-"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Compliance */}
              <div>
                <Heading level="h3" className="mb-4">Compliance</Heading>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">GST Number</dt>
                    <dd>{vendor.gst_number || "-"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">PAN Number</dt>
                    <dd>{vendor.pan_number || "-"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">MSME Registered</dt>
                    <dd>
                      {vendor.msme_registered ? (
                        <Badge color="purple">
                          {vendor.msme_category?.toUpperCase() || "Yes"}
                        </Badge>
                      ) : (
                        "No"
                      )}
                    </dd>
                  </div>
                  {vendor.msme_number && (
                    <div className="flex justify-between">
                      <dt className="text-ui-fg-subtle">MSME Number</dt>
                      <dd>{vendor.msme_number}</dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Contact */}
              <div>
                <Heading level="h3" className="mb-4">Contact</Heading>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Contact Name</dt>
                    <dd>{vendor.primary_contact_name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Email</dt>
                    <dd>
                      <a href={`mailto:${vendor.primary_contact_email}`} className="text-ui-fg-interactive">
                        {vendor.primary_contact_email}
                      </a>
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ui-fg-subtle">Phone</dt>
                    <dd>{vendor.primary_contact_phone}</dd>
                  </div>
                </dl>
              </div>

              {/* Address */}
              <div>
                <Heading level="h3" className="mb-4">Address</Heading>
                <Text>
                  {vendor.address_line_1}
                  {vendor.address_line_2 && <br />}
                  {vendor.address_line_2}
                  <br />
                  {vendor.city}, {vendor.state} {vendor.postal_code}
                  <br />
                  {vendor.country}
                </Text>
              </div>

              {/* Banking */}
              {vendor.bank_name && (
                <div>
                  <Heading level="h3" className="mb-4">Banking</Heading>
                  <dl className="space-y-3">
                    <div className="flex justify-between">
                      <dt className="text-ui-fg-subtle">Bank</dt>
                      <dd>{vendor.bank_name}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ui-fg-subtle">Branch</dt>
                      <dd>{vendor.bank_branch || "-"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ui-fg-subtle">Account</dt>
                      <dd>{vendor.bank_account_number || "-"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ui-fg-subtle">IFSC</dt>
                      <dd>{vendor.bank_ifsc_code || "-"}</dd>
                    </div>
                  </dl>
                </div>
              )}

              {/* Notes */}
              {vendor.notes && (
                <div className="col-span-2">
                  <Heading level="h3" className="mb-4">Notes</Heading>
                  <Text>{vendor.notes}</Text>
                </div>
              )}

              {/* Documents — at-a-glance attachments on the overview. Same
                  widget as the Documents tab; both surfaces share state via
                  the vault, so attaching/removing here updates the tab too. */}
              <div className="col-span-2">
                <DocumentAttachments
                  entityType="vendor"
                  entityId={vendor.id}
                  entityLabel={vendor.vendor_code}
                  title="Documents"
                  description="Contracts, certifications, MSME proofs, and other vendor attachments."
                />
              </div>
            </div>
          </Tabs.Content>

          {/* Purchase Orders Tab */}
          <Tabs.Content value="orders" className="pt-6">
            {purchaseOrders.length === 0 ? (
              <Text className="text-ui-fg-subtle">No purchase orders found</Text>
            ) : (
              <DataTable instance={poTable}>
                <DataTable.Table />
                <DataTable.Pagination />
              </DataTable>
            )}
          </Tabs.Content>

          {/* Contracts Tab */}
          {/* ── Items supplied ────────────────────────────────────────────
              The other half of the sourcing picture. Item Sourcing answers
              "who supplies this item?"; this answers "what does this vendor
              supply?", and without it the only way to find out is to open
              every item in turn. */}
          <Tabs.Content value="items" className="pt-6">
            {suppliedItems.length === 0 ? (
              <div className="flex flex-col items-start gap-2">
                <Text className="text-ui-fg-subtle">
                  No items are mapped to this vendor.
                </Text>
                <Text size="small" className="text-ui-fg-muted">
                  The replenishment engine can only order an item from a vendor
                  it is mapped to, so this vendor will never be chosen for
                  anything until at least one mapping exists. Add them from
                  Item Sourcing.
                </Text>
                <Link to="/vendor-items">
                  <Button variant="secondary" size="small">
                    Go to Item Sourcing
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="txt-compact-small w-full text-left">
                  <thead className="text-ui-fg-subtle border-ui-border-base border-b">
                    <tr>
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Vendor SKU</th>
                      <th className="py-2 pr-4">Unit Price</th>
                      <th className="py-2 pr-4">Lead Time</th>
                      <th className="py-2 pr-4">MOQ</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliedItems.map((mapping) => (
                      <tr
                        key={mapping.id}
                        className="border-ui-border-base border-b last:border-0"
                      >
                        <td className="py-2 pr-4">
                          <Link
                            to={`/items?item=${mapping.inventory_item_id}`}
                            className="text-ui-fg-interactive"
                          >
                            {mapping.item_label}
                          </Link>
                        </td>
                        <td className="py-2 pr-4">{mapping.vendor_sku || "-"}</td>
                        <td className="py-2 pr-4">
                          {mapping.unit_price == null
                            ? "-"
                            : formatCurrency(Number(mapping.unit_price))}
                        </td>
                        <td className="py-2 pr-4">
                          {/* The item override is the meaningful number when
                              set — one vendor rarely has one lead time across
                              their whole catalogue. */}
                          {mapping.lead_time_days != null ? (
                            <span>{mapping.lead_time_days} days</span>
                          ) : (
                            <span className="text-ui-fg-muted">
                              {vendor.lead_time_days ?? "-"} days (vendor
                              default)
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-4">
                          {mapping.min_order_quantity ?? "-"}
                        </td>
                        <td className="py-2">
                          <div className="flex gap-1">
                            {mapping.is_preferred && (
                              <Badge size="2xsmall" color="green">
                                Preferred
                              </Badge>
                            )}
                            {!mapping.is_active && (
                              <Badge size="2xsmall" color="orange">
                                Inactive
                              </Badge>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tabs.Content>

          <Tabs.Content value="contracts" className="pt-6">
            {contracts.length === 0 ? (
              <Text className="text-ui-fg-subtle">No contracts found</Text>
            ) : (
              <DataTable instance={contractTable}>
                <DataTable.Table />
                <DataTable.Pagination />
              </DataTable>
            )}
          </Tabs.Content>

          {/* Performance Tab */}
          <Tabs.Content value="performance" className="pt-6">
            <div className="grid grid-cols-4 gap-6">
              <div className="bg-ui-bg-subtle p-4 rounded-lg">
                <Text className="text-ui-fg-subtle text-sm">Total Orders</Text>
                <Text className="text-2xl font-bold">{vendor.total_orders}</Text>
              </div>
              <div className="bg-ui-bg-subtle p-4 rounded-lg">
                <Text className="text-ui-fg-subtle text-sm">Total Order Value</Text>
                <Text className="text-2xl font-bold">{formatCurrency(vendor.total_order_value)}</Text>
              </div>
              <div className="bg-ui-bg-subtle p-4 rounded-lg">
                <Text className="text-ui-fg-subtle text-sm">On-Time Delivery</Text>
                <Text className="text-2xl font-bold">
                  {vendor.on_time_delivery_rate !== null ? `${vendor.on_time_delivery_rate}%` : "-"}
                </Text>
              </div>
              <div className="bg-ui-bg-subtle p-4 rounded-lg">
                <Text className="text-ui-fg-subtle text-sm">Rating</Text>
                <Text className="text-2xl font-bold">{renderRating(vendor.rating)}</Text>
              </div>
            </div>
          </Tabs.Content>

          {/* Document Attachments — vault-backed, M2M, auto-organised under
              Vendors / {vendor_code} folder. Same widget shipped from
              @medusajs/dashboard, identical UX to the PO detail page. */}
          <Tabs.Content value="documents" className="pt-6">
            <DocumentAttachments
              entityType="vendor"
              entityId={vendor.id}
              entityLabel={vendor.vendor_code}
              title="Vendor documents"
              description="Contracts, certifications, MSME proofs, vendor profile attachments. Files are auto-organised under Vendors / {vendor_code} in the Document Vault and can be linked to multiple records simultaneously."
            />
          </Tabs.Content>
        </Tabs>
      </div>
    </Container>
  )
}

export default VendorDetailPage

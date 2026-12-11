import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  Textarea,
  IconButton,
  Drawer,
  Label,
  Input,
  Select,
  toast,
  Toaster,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import {
  ArrowLeft,
  Check,
  XMark,
  PlusMini,
} from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"
import { DocumentAttachments } from "@medusajs/dashboard"

import { EntityName } from "../../../components/entity-name"

interface LineItem {
  id: string
  part_id: string | null
  description: string
  quantity_ordered: number
  quantity_received: number
  unit_of_measure: string
  unit_price: number
  total_price: number
  status: string
}

interface Delivery {
  id: string
  line_item_id: string
  delivery_date: string
  quantity_delivered: number
  received_by: string
  delivery_note_number: string | null
  quality_check_status: string
}

interface Approval {
  id: string
  approver_id: string
  approval_level: number
  status: string
  comments: string | null
  approved_at: string | null
}

interface Contract {
  id: string
  contract_number: string
  title: string
}

interface PurchaseOrder {
  id: string
  po_number: string
  vendor_id: string
  status: string
  order_date: string
  expected_delivery_date: string
  actual_delivery_date: string | null
  total_amount: number
  currency: string
  payment_terms: string | null
  notes: string | null
  created_by: string
  approved_by: string | null
  approved_at: string | null
  cancelled_at: string | null
  cancellation_reason: string | null
  version: number
  contract_id: string | null
  created_at: string
  line_items: LineItem[]
  deliveries: Delivery[]
  approvals: Approval[]
  contract: Contract | null
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  in_progress: "orange",
  partially_delivered: "orange",
  delivered: "green",
  closed: "purple",
  cancelled: "red",
  pending: "grey",
  partially_received: "orange",
  received: "green",
  passed: "green",
  failed: "red",
  waived: "grey",
  rejected: "red",
}

const formatDate = (dateString: string | null) => {
  if (!dateString) return "-"
  return new Date(dateString).toLocaleDateString()
}

const formatCurrency = (amount: number, currency: string) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
  }).format(amount)
}

// Line Items columns
const lineItemColumnHelper = createDataTableColumnHelper<LineItem>()

// Delivery columns
const deliveryColumnHelper = createDataTableColumnHelper<Delivery>()

// Approval columns
const approvalColumnHelper = createDataTableColumnHelper<Approval>()

const PurchaseOrderDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const _navigate = useNavigate()
  const [po, setPO] = useState<PurchaseOrder | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)

  // Modal states
  const [showApproveModal, setShowApproveModal] = useState(false)
  const [showRejectModal, setShowRejectModal] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [showDeliveryModal, setShowDeliveryModal] = useState(false)
  const [comments, setComments] = useState("")
  const [cancelReason, setCancelReason] = useState("")

  // Delivery form
  const [deliveryLineItemId, setDeliveryLineItemId] = useState("")
  const [deliveryQuantity, setDeliveryQuantity] = useState("")
  const [deliveryDate, setDeliveryDate] = useState("")
  const [deliveryNote, setDeliveryNote] = useState("")
  const [qualityStatus, setQualityStatus] = useState("pending")

  // DataTable states
  const [lineItemSorting, setLineItemSorting] = useState<DataTableSortingState | null>(null)
  const [lineItemPagination, setLineItemPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })
  const [deliverySorting, setDeliverySorting] = useState<DataTableSortingState | null>(null)
  const [deliveryPagination, setDeliveryPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })
  /** Resolved separately — the purchase-order API returns only `vendor_id`. */
  const [vendorName, setVendorName] = useState<string | null>(null)
  const [approvalSorting, setApprovalSorting] = useState<DataTableSortingState | null>(null)
  const [approvalPagination, setApprovalPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchPO = async () => {
    setLoading(true)
    try {
      // The vendor comes back as an id only, so its name is resolved here.
      const [response, vendorRes] = await Promise.all([
        fetch(`/admin/purchase-orders/${id}`),
        fetch("/admin/vendors?limit=200", { credentials: "include" }),
      ])
      const data = await response.json()
      setPO(data.purchase_order)

      if (vendorRes.ok) {
        const vendorData = await vendorRes.json()
        const match = (vendorData.vendors ?? []).find(
          (vendor: { id: string }) =>
            vendor.id === data.purchase_order?.vendor_id
        )
        setVendorName(match?.name ?? null)
      }
    } catch (error) {
      console.error("Failed to fetch purchase order:", error)
      toast.error("Failed to load purchase order")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPO()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleSubmit = async () => {
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/purchase-orders/${id}/submit`, {
        method: "POST",
      })
      if (response.ok) {
        toast.success("Purchase order submitted for approval")
        fetchPO()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to submit")
      }
    } catch {
      toast.error("Failed to submit purchase order")
    } finally {
      setActionLoading(false)
    }
  }

  const handleApprove = async () => {
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/purchase-orders/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comments }),
      })
      if (response.ok) {
        toast.success("Purchase order approved")
        setShowApproveModal(false)
        setComments("")
        fetchPO()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to approve")
      }
    } catch {
      toast.error("Failed to approve purchase order")
    } finally {
      setActionLoading(false)
    }
  }

  const handleReject = async () => {
    if (!comments.trim()) {
      toast.error("Please provide rejection reason")
      return
    }
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/purchase-orders/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comments }),
      })
      if (response.ok) {
        toast.success("Purchase order rejected")
        setShowRejectModal(false)
        setComments("")
        fetchPO()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to reject")
      }
    } catch {
      toast.error("Failed to reject purchase order")
    } finally {
      setActionLoading(false)
    }
  }

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      toast.error("Please provide cancellation reason")
      return
    }
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/purchase-orders/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason }),
      })
      if (response.ok) {
        toast.success("Purchase order cancelled")
        setShowCancelModal(false)
        setCancelReason("")
        fetchPO()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to cancel")
      }
    } catch {
      toast.error("Failed to cancel purchase order")
    } finally {
      setActionLoading(false)
    }
  }

  const handleRecordDelivery = async () => {
    if (!deliveryLineItemId || !deliveryQuantity || !deliveryDate) {
      toast.error("Please fill in all required fields")
      return
    }
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/purchase-orders/${id}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          line_item_id: deliveryLineItemId,
          quantity_delivered: Number(deliveryQuantity),
          delivery_date: new Date(deliveryDate).toISOString(),
          delivery_note_number: deliveryNote || undefined,
          quality_check_status: qualityStatus,
        }),
      })
      if (response.ok) {
        toast.success("Delivery recorded successfully")
        setShowDeliveryModal(false)
        resetDeliveryForm()
        fetchPO()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to record delivery")
      }
    } catch {
      toast.error("Failed to record delivery")
    } finally {
      setActionLoading(false)
    }
  }

  const resetDeliveryForm = () => {
    setDeliveryLineItemId("")
    setDeliveryQuantity("")
    setDeliveryDate("")
    setDeliveryNote("")
    setQualityStatus("pending")
  }

  // Line Items columns (need po for currency formatting)
  const lineItemColumns = useMemo(() => {
    const currency = po?.currency || "INR"
    return [
      lineItemColumnHelper.accessor("description", {
        header: "Description",
        enableSorting: true,
        sortLabel: "Description",
      }),
      lineItemColumnHelper.accessor("part_id", {
        header: "Part ID",
        cell: ({ getValue }) => getValue() || "-",
      }),
      lineItemColumnHelper.accessor("quantity_ordered", {
        header: "Qty Ordered",
        enableSorting: true,
        sortLabel: "Qty Ordered",
      }),
      lineItemColumnHelper.accessor("quantity_received", {
        header: "Qty Received",
        enableSorting: true,
        sortLabel: "Qty Received",
      }),
      lineItemColumnHelper.accessor("unit_of_measure", {
        header: "UoM",
      }),
      lineItemColumnHelper.accessor("unit_price", {
        header: "Unit Price",
        enableSorting: true,
        sortLabel: "Unit Price",
        cell: ({ getValue }) => formatCurrency(getValue(), currency),
      }),
      lineItemColumnHelper.accessor("total_price", {
        header: "Total",
        enableSorting: true,
        sortLabel: "Total",
        cell: ({ getValue }) => (
          <Text className="font-medium">{formatCurrency(getValue(), currency)}</Text>
        ),
      }),
      lineItemColumnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] || "grey"} size="small">
            {getValue().replace(/_/g, " ")}
          </Badge>
        ),
      }),
    ]
  }, [po?.currency])

  const deliveryColumns = useMemo(
    () => [
      deliveryColumnHelper.accessor("delivery_date", {
        header: "Delivery Date",
        enableSorting: true,
        sortLabel: "Delivery Date",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
      deliveryColumnHelper.accessor("delivery_note_number", {
        header: "Delivery Note",
        cell: ({ getValue }) => getValue() || "-",
      }),
      deliveryColumnHelper.accessor("quantity_delivered", {
        header: "Quantity",
        enableSorting: true,
        sortLabel: "Quantity",
      }),
      deliveryColumnHelper.accessor("received_by", {
        header: "Received By",
        enableSorting: true,
        sortLabel: "Received By",
      }),
      deliveryColumnHelper.accessor("quality_check_status", {
        header: "QC Status",
        enableSorting: true,
        sortLabel: "QC Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] || "grey"} size="small">
            {getValue()}
          </Badge>
        ),
      }),
    ],
    []
  )

  const approvalColumns = useMemo(
    () => [
      approvalColumnHelper.accessor("approver_id", {
        header: "Approver",
        enableSorting: true,
        sortLabel: "Approver",
        cell: ({ getValue }) => getValue() || "-",
      }),
      approvalColumnHelper.accessor("approval_level", {
        header: "Level",
        enableSorting: true,
        sortLabel: "Level",
      }),
      approvalColumnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] || "grey"} size="small">
            {getValue()}
          </Badge>
        ),
      }),
      approvalColumnHelper.accessor("comments", {
        header: "Comments",
        cell: ({ getValue }) => getValue() || "-",
      }),
      approvalColumnHelper.accessor("approved_at", {
        header: "Date",
        enableSorting: true,
        sortLabel: "Date",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
    ],
    []
  )

  // Line Items DataTable
  const sortedLineItems = useMemo(() => {
    if (!po) return []
    const result = [...po.line_items]
    if (lineItemSorting) {
      const { id: sortId, desc } = lineItemSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [po, lineItemSorting])

  const pagedLineItems = useMemo(
    () =>
      sortedLineItems.slice(
        lineItemPagination.pageIndex * lineItemPagination.pageSize,
        (lineItemPagination.pageIndex + 1) * lineItemPagination.pageSize
      ),
    [sortedLineItems, lineItemPagination]
  )

  const lineItemTable = useDataTable({
    data: pagedLineItems,
    columns: lineItemColumns,
    getRowId: (row) => row.id,
    rowCount: po?.line_items.length ?? 0,
    isLoading: loading,
    sorting: { state: lineItemSorting, onSortingChange: setLineItemSorting },
    pagination: { state: lineItemPagination, onPaginationChange: setLineItemPagination },
  })

  // Deliveries DataTable
  const sortedDeliveries = useMemo(() => {
    if (!po) return []
    const result = [...po.deliveries]
    if (deliverySorting) {
      const { id: sortId, desc } = deliverySorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [po, deliverySorting])

  const pagedDeliveries = useMemo(
    () =>
      sortedDeliveries.slice(
        deliveryPagination.pageIndex * deliveryPagination.pageSize,
        (deliveryPagination.pageIndex + 1) * deliveryPagination.pageSize
      ),
    [sortedDeliveries, deliveryPagination]
  )

  const deliveryTable = useDataTable({
    data: pagedDeliveries,
    columns: deliveryColumns,
    getRowId: (row) => row.id,
    rowCount: po?.deliveries.length ?? 0,
    isLoading: loading,
    sorting: { state: deliverySorting, onSortingChange: setDeliverySorting },
    pagination: { state: deliveryPagination, onPaginationChange: setDeliveryPagination },
  })

  // Approvals DataTable
  const sortedApprovals = useMemo(() => {
    if (!po) return []
    const result = [...po.approvals]
    if (approvalSorting) {
      const { id: sortId, desc } = approvalSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [po, approvalSorting])

  const pagedApprovals = useMemo(
    () =>
      sortedApprovals.slice(
        approvalPagination.pageIndex * approvalPagination.pageSize,
        (approvalPagination.pageIndex + 1) * approvalPagination.pageSize
      ),
    [sortedApprovals, approvalPagination]
  )

  const approvalTable = useDataTable({
    data: pagedApprovals,
    columns: approvalColumns,
    getRowId: (row) => row.id,
    rowCount: po?.approvals.length ?? 0,
    isLoading: loading,
    sorting: { state: approvalSorting, onSortingChange: setApprovalSorting },
    pagination: { state: approvalPagination, onPaginationChange: setApprovalPagination },
  })

  if (loading) {
    return (
      <Container className="flex items-center justify-center py-20">
        <Text>Loading...</Text>
      </Container>
    )
  }

  if (!po) {
    return (
      <Container className="flex flex-col items-center justify-center py-20">
        <Text>Purchase order not found</Text>
        <Link to="/purchase-orders" className="mt-4">
          <Button variant="secondary">Back to Purchase Orders</Button>
        </Link>
      </Container>
    )
  }

  const canSubmit = po.status === "draft"
  const canApproveReject = po.status === "submitted"
  const canCancel = !["delivered", "closed", "cancelled"].includes(po.status)
  const canRecordDelivery = ["approved", "in_progress", "partially_delivered"].includes(po.status)

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/purchase-orders">
            <IconButton variant="transparent">
              <ArrowLeft />
            </IconButton>
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <Heading level="h1">{po.po_number}</Heading>
              <Badge color={statusColors[po.status] || "grey"} size="small">
                {po.status.replace(/_/g, " ")}
              </Badge>
            </div>
            <div className="text-ui-fg-subtle flex items-center gap-1">
              <Text className="text-ui-fg-subtle">
                Created on {formatDate(po.created_at)} by
              </Text>
              <EntityName kind="user" id={po.created_by} />
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {canSubmit && (
            <Button onClick={handleSubmit} disabled={actionLoading}>
              Submit for Approval
            </Button>
          )}
          {canApproveReject && (
            <>
              <Button
                variant="secondary"
                onClick={() => setShowRejectModal(true)}
                disabled={actionLoading}
              >
                <XMark />
                Reject
              </Button>
              <Button
                onClick={() => setShowApproveModal(true)}
                disabled={actionLoading}
              >
                <Check />
                Approve
              </Button>
            </>
          )}
          {canRecordDelivery && (
            <Button
              variant="secondary"
              onClick={() => setShowDeliveryModal(true)}
              disabled={actionLoading}
            >
              <PlusMini />
              Record Delivery
            </Button>
          )}
          {canCancel && (
            <Button
              variant="danger"
              onClick={() => setShowCancelModal(true)}
              disabled={actionLoading}
            >
              Cancel PO
            </Button>
          )}
        </div>
      </div>

      {/* PO Details */}
      <div className="grid grid-cols-2 gap-6 px-6 py-4 lg:grid-cols-4">
        <div>
          <Text className="text-ui-fg-subtle text-sm">Vendor</Text>
          {/* Falls back to the id only when the vendor has been deleted out
              from under the order — showing nothing would be worse. */}
          <Text className="font-medium">{vendorName ?? po.vendor_id}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Order Date</Text>
          <Text className="font-medium">{formatDate(po.order_date)}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Expected Delivery</Text>
          <Text className="font-medium">{formatDate(po.expected_delivery_date)}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Total Amount</Text>
          <Text className="font-medium">{formatCurrency(po.total_amount, po.currency)}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Payment Terms</Text>
          <Text className="font-medium">{po.payment_terms || "-"}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Version</Text>
          <Text className="font-medium">{po.version}</Text>
        </div>
        {po.contract && (
          <div>
            <Text className="text-ui-fg-subtle text-sm">Contract</Text>
            <Link to={`/contracts/${po.contract.id}`} className="text-ui-fg-interactive hover:underline">
              {po.contract.contract_number}
            </Link>
          </div>
        )}
        {po.approved_by && (
          <div>
            <Text className="text-ui-fg-subtle text-sm">Approved By</Text>
            <div className="flex items-center gap-1">
              <EntityName kind="user" id={po.approved_by} className="font-medium" />
              <Text className="text-ui-fg-subtle">
                on {formatDate(po.approved_at)}
              </Text>
            </div>
          </div>
        )}
        {po.cancellation_reason && (
          <div className="col-span-2">
            <Text className="text-ui-fg-subtle text-sm">Cancellation Reason</Text>
            <Text className="font-medium text-ui-fg-error">{po.cancellation_reason}</Text>
          </div>
        )}
        {po.notes && (
          <div className="col-span-2">
            <Text className="text-ui-fg-subtle text-sm">Notes</Text>
            <Text>{po.notes}</Text>
          </div>
        )}
      </div>

      {/* Line Items */}
      <div className="px-6 py-4">
        <Heading level="h2" className="mb-4">Line Items</Heading>
        <DataTable instance={lineItemTable}>
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      </div>

      {/* Deliveries */}
      {po.deliveries.length > 0 && (
        <div className="px-6 py-4">
          <Heading level="h2" className="mb-4">Deliveries</Heading>
          <DataTable instance={deliveryTable}>
            <DataTable.Table />
            <DataTable.Pagination />
          </DataTable>
        </div>
      )}

      {/* Approvals */}
      {po.approvals.length > 0 && (
        <div className="px-6 py-4">
          <Heading level="h2" className="mb-4">Approval History</Heading>
          <DataTable instance={approvalTable}>
            <DataTable.Table />
            <DataTable.Pagination />
          </DataTable>
        </div>
      )}

      {/* Document Attachments — Gmail-style widget powered by @cortex/document-vault */}
      <div className="px-6 py-6">
        <DocumentAttachments
          entityType="purchase_order"
          entityId={po.id}
          entityLabel={po.po_number}
          title="Attachments"
          description="Documents attached to this purchase order. Uploads are auto-organised under Purchase Orders / {PO #} in the vault."
        />
      </div>

      {/* Approve Modal */}
      <Drawer open={showApproveModal} onOpenChange={setShowApproveModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Approve Purchase Order</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="p-4">
            <Label>Comments (optional)</Label>
            <Textarea
              placeholder="Add approval comments..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="mt-2"
            />
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowApproveModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleApprove} disabled={actionLoading}>
              Approve
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Reject Modal */}
      <Drawer open={showRejectModal} onOpenChange={setShowRejectModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Reject Purchase Order</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="p-4">
            <Label>Rejection Reason *</Label>
            <Textarea
              placeholder="Provide reason for rejection..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="mt-2"
            />
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowRejectModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleReject} disabled={actionLoading}>
              Reject
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Cancel Modal */}
      <Drawer open={showCancelModal} onOpenChange={setShowCancelModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Cancel Purchase Order</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="p-4">
            <Label>Cancellation Reason *</Label>
            <Textarea
              placeholder="Provide reason for cancellation..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-2"
            />
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowCancelModal(false)}>
              Close
            </Button>
            <Button variant="danger" onClick={handleCancel} disabled={actionLoading}>
              Cancel PO
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Record Delivery Modal */}
      <Drawer open={showDeliveryModal} onOpenChange={setShowDeliveryModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Record Delivery</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="space-y-4 p-4">
            <div>
              <Label>Line Item *</Label>
              <Select value={deliveryLineItemId} onValueChange={setDeliveryLineItemId}>
                <Select.Trigger className="mt-2">
                  <Select.Value placeholder="Select line item" />
                </Select.Trigger>
                <Select.Content>
                  {po.line_items
                    .filter((item) => item.status !== "received" && item.status !== "cancelled")
                    .map((item) => (
                      <Select.Item key={item.id} value={item.id}>
                        {item.description} ({item.quantity_ordered - item.quantity_received} remaining)
                      </Select.Item>
                    ))}
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label>Quantity Delivered *</Label>
              <Input
                type="number"
                placeholder="Enter quantity"
                value={deliveryQuantity}
                onChange={(e) => setDeliveryQuantity(e.target.value)}
                className="mt-2"
              />
            </div>
            <div>
              <Label>Delivery Date *</Label>
              <Input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="mt-2"
              />
            </div>
            <div>
              <Label>Delivery Note Number</Label>
              <Input
                placeholder="Enter delivery note number"
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                className="mt-2"
              />
            </div>
            <div>
              <Label>Quality Check Status</Label>
              <Select value={qualityStatus} onValueChange={setQualityStatus}>
                <Select.Trigger className="mt-2">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="pending">Pending</Select.Item>
                  <Select.Item value="passed">Passed</Select.Item>
                  <Select.Item value="failed">Failed</Select.Item>
                  <Select.Item value="waived">Waived</Select.Item>
                </Select.Content>
              </Select>
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowDeliveryModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleRecordDelivery} disabled={actionLoading}>
              Record Delivery
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export default PurchaseOrderDetailPage

import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate } from "../../components/permission-gate"
import {
  Container,
  Heading,
  Button,
  Text,
  Badge,
  Drawer,
  Label,
  Input,
  Textarea,
  toast,
  Toaster,
  IconButton,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type { FilterDefinition } from "../../types/data-grid.types"
import { ArrowPath, Check, XMark, ArrowUturnLeft } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"

/*
 * Deliberately NOT exported, which keeps this out of the sidebar.
 *
 * The screen reads `approval_request` (UAM), while submitting a purchase order
 * writes `purchase_order_approval` (POM). They are two unrelated approval
 * systems and nothing bridges them, so a buyer who submitted a PO came here
 * and found an empty list — the screen was reporting the truth about a table
 * that purchase orders never reach.
 *
 * Hidden rather than deleted: the route still works by URL, and the UAM
 * approvals it shows are real for the flows that do use them. Restore the
 * export once POM writes into `approval_request`, or once this page is pointed
 * at the POM table instead. That is an architecture decision, not a bug fix.
 */
const hiddenFromSidebar = defineRouteConfig({
  label: "Approval Requests",
})
void hiddenFromSidebar

type ApprovalRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "escalated"
  | "expired"

interface ApprovalRequest {
  id: string
  requestor_id: string
  requested_group_id: string | null
  approver_id: string | null
  expiration_date: string | null
  escalation_date: string | null
  entity_type: string
  entity_id: string
  approved: boolean
  approved_at: string | null
  reason: string | null
  rejection_reason: string | null
  status: ApprovalRequestStatus
  escalated_to_id: string | null
  escalated_at: string | null
  created_at: string
  created_by: string | null
}

const STATUS_COLORS: Record<
  ApprovalRequestStatus,
  "grey" | "green" | "red" | "orange" | "blue"
> = {
  pending: "orange",
  approved: "green",
  rejected: "red",
  escalated: "blue",
  expired: "grey",
}

const columnHelper = createDataTableColumnHelper<ApprovalRequest>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Pending", value: "pending" },
      { label: "Approved", value: "approved" },
      { label: "Rejected", value: "rejected" },
      { label: "Escalated", value: "escalated" },
      { label: "Expired", value: "expired" },
    ],
  },
  {
    field: "entity_type",
    label: "Entity Type",
    type: "text",
    placeholder: "Filter by entity type...",
  },
  {
    field: "requestor_id",
    label: "Requestor",
    type: "text",
    placeholder: "Filter by requestor...",
  },
  {
    field: "approver_id",
    label: "Approver",
    type: "text",
    placeholder: "Filter by approver...",
  },
  {
    field: "escalation_date",
    label: "Escalation Date",
    type: "date",
  },
  {
    field: "expiration_date",
    label: "Expiration Date",
    type: "date",
  },
  {
    field: "created_at",
    label: "Created",
    type: "date",
  },
]

const ApprovalRequestsPage = () => {
  const [requests, setRequests] = useState<ApprovalRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [totalCount, setTotalCount] = useState(0)
  const [statusFilter, setStatusFilter] = useState("all")

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  // Create request drawer
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newRequest, setNewRequest] = useState({
    requestor_id: "",
    requested_group_id: "",
    approver_id: "",
    entity_type: "",
    entity_id: "",
    reason: "",
    expiration_date: "",
    escalation_date: "",
  })

  // Reject drawer
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState("")
  const [rejecting, setRejecting] = useState(false)

  // Escalate drawer
  const [escalatingId, setEscalatingId] = useState<string | null>(null)
  const [escalateToId, setEscalateToId] = useState("")
  const [escalating, setEscalating] = useState(false)

  const fetchRequests = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== "all") params.set("filter_status", statusFilter)
      params.set("pageSize", "50")

      const response = await fetch(`/admin/approval-requests?${params}`)
      const data = await response.json()
      setRequests(data.data || [])
      setTotalCount(data.count || 0)
    } catch {
      toast.error("Failed to load approval requests")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRequests()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter])

  const handleApprove = async (reqId: string) => {
    if (!confirm("Approve this request?")) return

    try {
      const response = await fetch(`/admin/approval-requests/${reqId}/approve`, {
        method: "POST",
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to approve request")
        return
      }
      toast.success("Request approved")
      fetchRequests()
    } catch {
      toast.error("Failed to approve request")
    }
  }

  const handleReject = async () => {
    if (!rejectingId || !rejectionReason.trim()) {
      toast.error("Rejection reason is required")
      return
    }

    setRejecting(true)
    try {
      const response = await fetch(`/admin/approval-requests/${rejectingId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejection_reason: rejectionReason.trim() }),
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to reject request")
        return
      }
      toast.success("Request rejected")
      setRejectingId(null)
      setRejectionReason("")
      fetchRequests()
    } catch {
      toast.error("Failed to reject request")
    } finally {
      setRejecting(false)
    }
  }

  const handleEscalate = async () => {
    if (!escalatingId || !escalateToId.trim()) {
      toast.error("Target user ID is required")
      return
    }

    setEscalating(true)
    try {
      const response = await fetch(`/admin/approval-requests/${escalatingId}/escalate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escalated_to_id: escalateToId.trim() }),
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to escalate request")
        return
      }
      toast.success("Request escalated")
      setEscalatingId(null)
      setEscalateToId("")
      fetchRequests()
    } catch {
      toast.error("Failed to escalate request")
    } finally {
      setEscalating(false)
    }
  }

  const handleCreate = async () => {
    if (!newRequest.requestor_id.trim() || !newRequest.entity_type.trim() || !newRequest.entity_id.trim()) {
      toast.error("Requestor ID, entity type, and entity ID are required")
      return
    }

    setCreating(true)
    try {
      const body: Record<string, unknown> = {
        requestor_id: newRequest.requestor_id.trim(),
        entity_type: newRequest.entity_type.trim(),
        entity_id: newRequest.entity_id.trim(),
      }
      if (newRequest.requested_group_id.trim()) body.requested_group_id = newRequest.requested_group_id.trim()
      if (newRequest.approver_id.trim()) body.approver_id = newRequest.approver_id.trim()
      if (newRequest.reason.trim()) body.reason = newRequest.reason.trim()
      if (newRequest.expiration_date) body.expiration_date = new Date(newRequest.expiration_date).toISOString()
      if (newRequest.escalation_date) body.escalation_date = new Date(newRequest.escalation_date).toISOString()

      const response = await fetch("/admin/approval-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to create request")
        return
      }
      toast.success("Approval request created")
      setShowCreate(false)
      setNewRequest({
        requestor_id: "",
        requested_group_id: "",
        approver_id: "",
        entity_type: "",
        entity_id: "",
        reason: "",
        expiration_date: "",
        escalation_date: "",
      })
      fetchRequests()
    } catch {
      toast.error("Failed to create request")
    } finally {
      setCreating(false)
    }
  }

  // Table columns with inline action handlers
  const tableColumns = useMemo(() => [
    columnHelper.accessor("status", {
      header: "Status",
      enableSorting: true,
      sortLabel: "Status",
      cell: ({ row }) => {
        const req = row.original
        const isPending = req.status === "pending" || req.status === "escalated"
        const isOverdue =
          req.escalation_date &&
          new Date(req.escalation_date) < new Date() &&
          isPending

        return (
          <div className="flex flex-col gap-1">
            <Badge
              color={STATUS_COLORS[req.status] || "grey"}
              size="small"
            >
              {req.status}
            </Badge>
            {isOverdue && (
              <Badge color="red" size="small">
                overdue
              </Badge>
            )}
          </div>
        )
      },
    }),
    columnHelper.accessor("entity_type", {
      header: "Entity",
      enableSorting: true,
      sortLabel: "Entity",
      cell: ({ row }) => (
        <div>
          <Text className="text-sm font-medium">{row.original.entity_type}</Text>
          <Text className="text-ui-fg-muted font-mono text-xs">
            {row.original.entity_id}
          </Text>
        </div>
      ),
    }),
    columnHelper.accessor("requestor_id", {
      header: "Requestor",
      enableSorting: true,
      sortLabel: "Requestor",
      cell: ({ getValue }) => (
        <Text className="font-mono text-xs">{getValue()}</Text>
      ),
    }),
    columnHelper.display({
      id: "approver",
      header: "Approver",
      cell: ({ row }) => (
        <Text className="font-mono text-xs">
          {row.original.approver_id || row.original.requested_group_id || "\u2014"}
        </Text>
      ),
    }),
    columnHelper.display({
      id: "reason_col",
      header: "Reason",
      cell: ({ row }) => (
        <Text className="text-ui-fg-subtle text-sm">
          {row.original.reason || row.original.rejection_reason || "\u2014"}
        </Text>
      ),
    }),
    columnHelper.accessor("escalation_date", {
      header: "Escalation Date",
      enableSorting: true,
      sortLabel: "Escalation Date",
      cell: ({ row }) => {
        const req = row.original
        const isPending = req.status === "pending" || req.status === "escalated"
        const isOverdue =
          req.escalation_date &&
          new Date(req.escalation_date) < new Date() &&
          isPending

        if (!req.escalation_date) {
          return <Text className="text-ui-fg-muted text-sm">{"\u2014"}</Text>
        }
        return (
          <Text
            className={`text-sm ${isOverdue ? "text-red-500" : "text-ui-fg-subtle"}`}
          >
            {new Date(req.escalation_date).toLocaleDateString()}
          </Text>
        )
      },
    }),
    columnHelper.display({
      id: "expiry",
      header: "Expiry",
      cell: ({ row }) =>
        row.original.expiration_date ? (
          <Text className="text-ui-fg-subtle text-sm">
            {new Date(row.original.expiration_date).toLocaleDateString()}
          </Text>
        ) : (
          <Text className="text-ui-fg-muted text-sm">{"\u2014"}</Text>
        ),
    }),
    columnHelper.accessor("created_at", {
      header: "Created",
      enableSorting: true,
      sortLabel: "Created",
      cell: ({ getValue }) => (
        <Text className="text-ui-fg-subtle text-sm">
          {new Date(getValue()).toLocaleDateString()}
        </Text>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const req = row.original
        const isPending = req.status === "pending" || req.status === "escalated"
        if (!isPending) return null

        return (
          <div className="flex gap-1">
            <IconButton
              variant="transparent"
              onClick={() => handleApprove(req.id)}
              title="Approve"
            >
              <Check className="text-green-500" />
            </IconButton>
            <IconButton
              variant="transparent"
              onClick={() => {
                setRejectingId(req.id)
                setRejectionReason("")
              }}
              title="Reject"
            >
              <XMark className="text-ui-fg-error" />
            </IconButton>
            <IconButton
              variant="transparent"
              onClick={() => {
                setEscalatingId(req.id)
                setEscalateToId("")
              }}
              title="Escalate"
            >
              <ArrowUturnLeft className="text-ui-fg-subtle" />
            </IconButton>
          </div>
        )
      },
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [])

  // Client-side search/filter/sort
  const processedRequests = useMemo(() => {
    let result = [...requests]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (req) =>
          req.entity_type.toLowerCase().includes(term) ||
          req.entity_id.toLowerCase().includes(term) ||
          req.requestor_id.toLowerCase().includes(term) ||
          req.status.toLowerCase().includes(term) ||
          (req.approver_id && req.approver_id.toLowerCase().includes(term)) ||
          (req.reason && req.reason.toLowerCase().includes(term))
      )
    }

    for (const [field, value] of Object.entries(filtering)) {
      if (!value) continue
      result = result.filter((row) => {
        const cellVal = String(
          (row as unknown as Record<string, unknown>)[field] ?? ""
        ).toLowerCase()
        if (typeof value === "string") return cellVal.includes(value.toLowerCase())
        if (typeof value === "object" && "$eq" in value) return cellVal === String(value.$eq).toLowerCase()
        return true
      })
    }

    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[id] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[id] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }

    return result
  }, [requests, search, filtering, sorting])

  const pagedRequests = useMemo(
    () =>
      processedRequests.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
      ),
    [processedRequests, pagination]
  )

  const table = useDataTable({
    data: pagedRequests,
    columns: tableColumns,
    getRowId: (row) => row.id,
    rowCount: processedRequests.length,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Approval Requests</Heading>
          <Text className="text-ui-fg-subtle">
            {totalCount} total request{totalCount !== 1 ? "s" : ""}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <IconButton variant="transparent" onClick={fetchRequests}>
            <ArrowPath />
          </IconButton>
          <Button variant="secondary" onClick={() => setShowCreate(true)}>
            New Request
          </Button>
        </div>
      </div>

      {/* DataTable */}
      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="entity_type"
          searchPlaceholder="Search requests..."
          savedViewsKey="approval-requests-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>

      {/* Create Request Drawer */}
      <Drawer open={showCreate} onOpenChange={setShowCreate}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>New Approval Request</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="space-y-4">
            <div>
              <Label>Requestor ID <span className="text-red-500">*</span></Label>
              <Input
                className="mt-2"
                value={newRequest.requestor_id}
                onChange={(e) => setNewRequest((p) => ({ ...p, requestor_id: e.target.value }))}
                placeholder="User ID of the requestor"
              />
            </div>
            <div>
              <Label>Entity Type <span className="text-red-500">*</span></Label>
              <Input
                className="mt-2"
                value={newRequest.entity_type}
                onChange={(e) => setNewRequest((p) => ({ ...p, entity_type: e.target.value }))}
                placeholder="e.g. PurchaseOrder"
              />
            </div>
            <div>
              <Label>Entity ID <span className="text-red-500">*</span></Label>
              <Input
                className="mt-2"
                value={newRequest.entity_id}
                onChange={(e) => setNewRequest((p) => ({ ...p, entity_id: e.target.value }))}
                placeholder="Record ID needing approval"
              />
            </div>
            <div>
              <Label>Requested Group ID</Label>
              <Input
                className="mt-2"
                value={newRequest.requested_group_id}
                onChange={(e) => setNewRequest((p) => ({ ...p, requested_group_id: e.target.value }))}
                placeholder="Role ID or group to handle approval"
              />
            </div>
            <div>
              <Label>Approver ID</Label>
              <Input
                className="mt-2"
                value={newRequest.approver_id}
                onChange={(e) => setNewRequest((p) => ({ ...p, approver_id: e.target.value }))}
                placeholder="Specific user to approve (optional)"
              />
            </div>
            <div>
              <Label>Reason</Label>
              <Textarea
                className="mt-2"
                value={newRequest.reason}
                onChange={(e) => setNewRequest((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Reason for this request..."
              />
            </div>
            <div>
              <Label>Escalation Date</Label>
              <Input
                className="mt-2"
                type="datetime-local"
                value={newRequest.escalation_date}
                onChange={(e) => setNewRequest((p) => ({ ...p, escalation_date: e.target.value }))}
              />
              <Text className="text-ui-fg-subtle mt-1 text-xs">
                Auto-escalate to senior if not approved by this date
              </Text>
            </div>
            <div>
              <Label>Expiration Date</Label>
              <Input
                className="mt-2"
                type="datetime-local"
                value={newRequest.expiration_date}
                onChange={(e) => setNewRequest((p) => ({ ...p, expiration_date: e.target.value }))}
              />
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={creating}>
              {creating ? "Creating..." : "Create Request"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Reject Drawer */}
      <Drawer open={!!rejectingId} onOpenChange={(open) => !open && setRejectingId(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Reject Request</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            <Label>Rejection Reason <span className="text-red-500">*</span></Label>
            <Textarea
              className="mt-2"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain why this request is being rejected..."
              rows={4}
            />
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setRejectingId(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleReject} disabled={rejecting}>
              {rejecting ? "Rejecting..." : "Reject"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Escalate Drawer */}
      <Drawer
        open={!!escalatingId}
        onOpenChange={(open) => !open && setEscalatingId(null)}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Escalate Request</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            <Label>Escalate To (User ID) <span className="text-red-500">*</span></Label>
            <Input
              className="mt-2"
              value={escalateToId}
              onChange={(e) => setEscalateToId(e.target.value)}
              placeholder="Senior approver's user ID"
            />
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setEscalatingId(null)}>
              Cancel
            </Button>
            <Button onClick={handleEscalate} disabled={escalating}>
              {escalating ? "Escalating..." : "Escalate"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

const ApprovalRequestsPageGated = () => (
  <ModuleGate resource="role" label="Approval Requests">
    <ApprovalRequestsPage />
  </ModuleGate>
)

export default ApprovalRequestsPageGated

import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  IconButton,
  Drawer,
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
import { ArrowLeft, Check } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"

interface PurchaseOrder {
  id: string
  po_number: string
  status: string
  total_amount: number
  created_at: string
}

interface Contract {
  id: string
  contract_number: string
  vendor_id: string
  title: string
  description: string | null
  status: string
  start_date: string
  end_date: string
  total_value: number
  currency: string
  terms_and_conditions: string | null
  created_at: string
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  draft: "grey",
  active: "green",
  expired: "orange",
  terminated: "red",
  submitted: "blue",
  approved: "green",
  in_progress: "orange",
  partially_delivered: "orange",
  delivered: "green",
  closed: "purple",
  cancelled: "red",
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

// PO columns
const poColumnHelper = createDataTableColumnHelper<PurchaseOrder>()

const ContractDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [contract, setContract] = useState<Contract | null>(null)
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [showActivateModal, setShowActivateModal] = useState(false)
  const [showTerminateModal, setShowTerminateModal] = useState(false)

  // PO DataTable state
  const [poSorting, setPoSorting] = useState<DataTableSortingState | null>(null)
  const [poPagination, setPoPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchContract = async () => {
    setLoading(true)
    try {
      const [contractRes, posRes] = await Promise.all([
        fetch(`/admin/contracts/${id}`),
        fetch(`/admin/contracts/${id}/purchase-orders`),
      ])

      const contractData = await contractRes.json()
      const posData = await posRes.json()

      setContract(contractData.contract)
      setPurchaseOrders(posData.purchase_orders || [])
    } catch (error) {
      console.error("Failed to fetch contract:", error)
      toast.error("Failed to load contract")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchContract()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleActivate = async () => {
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/contracts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "active" }),
      })
      if (response.ok) {
        toast.success("Contract activated")
        setShowActivateModal(false)
        fetchContract()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to activate")
      }
    } catch {
      toast.error("Failed to activate contract")
    } finally {
      setActionLoading(false)
    }
  }

  const handleTerminate = async () => {
    setActionLoading(true)
    try {
      const response = await fetch(`/admin/contracts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "terminated" }),
      })
      if (response.ok) {
        toast.success("Contract terminated")
        setShowTerminateModal(false)
        fetchContract()
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to terminate")
      }
    } catch {
      toast.error("Failed to terminate contract")
    } finally {
      setActionLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this contract?")) return

    setActionLoading(true)
    try {
      const response = await fetch(`/admin/contracts/${id}`, {
        method: "DELETE",
      })
      if (response.ok) {
        toast.success("Contract deleted")
        navigate("/contracts")
      } else {
        const error = await response.json()
        toast.error(error.message || "Failed to delete")
      }
    } catch {
      toast.error("Failed to delete contract")
    } finally {
      setActionLoading(false)
    }
  }

  const getDaysRemaining = () => {
    if (!contract) return 0
    const end = new Date(contract.end_date)
    const now = new Date()
    return Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  }

  const getTotalPOValue = () => {
    return purchaseOrders.reduce((sum, po) => sum + Number(po.total_amount), 0)
  }

  // PO columns (need contract for currency)
  const poColumns = useMemo(() => {
    const currency = contract?.currency || "INR"
    return [
      poColumnHelper.accessor("po_number", {
        header: "PO Number",
        enableSorting: true,
        sortLabel: "PO Number",
        cell: ({ getValue, row }) => (
          <Link
            to={`/purchase-orders/${row.original.id}`}
            className="text-ui-fg-interactive hover:underline"
          >
            {getValue()}
          </Link>
        ),
      }),
      poColumnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] || "grey"} size="small">
            {getValue().replace(/_/g, " ")}
          </Badge>
        ),
      }),
      poColumnHelper.accessor("total_amount", {
        header: "Amount",
        enableSorting: true,
        sortLabel: "Amount",
        cell: ({ getValue }) => (
          <Text className="font-medium">
            {formatCurrency(getValue(), currency)}
          </Text>
        ),
      }),
      poColumnHelper.accessor("created_at", {
        header: "Created",
        enableSorting: true,
        sortLabel: "Created",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
    ]
  }, [contract?.currency])

  // PO sorting & pagination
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

  if (loading) {
    return (
      <Container className="flex items-center justify-center py-20">
        <Text>Loading...</Text>
      </Container>
    )
  }

  if (!contract) {
    return (
      <Container className="flex flex-col items-center justify-center py-20">
        <Text>Contract not found</Text>
        <Link to="/contracts" className="mt-4">
          <Button variant="secondary">Back to Contracts</Button>
        </Link>
      </Container>
    )
  }

  const canActivate = contract.status === "draft"
  const canTerminate = contract.status === "active"
  const canDelete = contract.status === "draft" && purchaseOrders.length === 0

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/contracts">
            <IconButton variant="transparent">
              <ArrowLeft />
            </IconButton>
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <Heading level="h1">{contract.contract_number}</Heading>
              <Badge color={statusColors[contract.status] || "grey"} size="small">
                {contract.status}
              </Badge>
            </div>
            <Text className="text-ui-fg-subtle">{contract.title}</Text>
          </div>
        </div>
        <div className="flex gap-2">
          {canActivate && (
            <Button onClick={() => setShowActivateModal(true)} disabled={actionLoading}>
              <Check />
              Activate
            </Button>
          )}
          {canTerminate && (
            <Button
              variant="danger"
              onClick={() => setShowTerminateModal(true)}
              disabled={actionLoading}
            >
              Terminate
            </Button>
          )}
          {canDelete && (
            <Button variant="danger" onClick={handleDelete} disabled={actionLoading}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Contract Details */}
      <div className="grid grid-cols-2 gap-6 px-6 py-4 lg:grid-cols-4">
        <div>
          <Text className="text-ui-fg-subtle text-sm">Vendor ID</Text>
          <Text className="font-medium">{contract.vendor_id}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Start Date</Text>
          <Text className="font-medium">{formatDate(contract.start_date)}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">End Date</Text>
          <Text className="font-medium">{formatDate(contract.end_date)}</Text>
        </div>
        <div>
          <Text className="text-ui-fg-subtle text-sm">Total Value</Text>
          <Text className="font-medium">{formatCurrency(contract.total_value, contract.currency)}</Text>
        </div>
        {contract.status === "active" && (
          <>
            <div>
              <Text className="text-ui-fg-subtle text-sm">Days Remaining</Text>
              <Text className={`font-medium ${getDaysRemaining() <= 30 ? "text-ui-fg-error" : ""}`}>
                {getDaysRemaining()} days
              </Text>
            </div>
            <div>
              <Text className="text-ui-fg-subtle text-sm">PO Value Used</Text>
              <Text className="font-medium">
                {formatCurrency(getTotalPOValue(), contract.currency)} of{" "}
                {formatCurrency(contract.total_value, contract.currency)}
              </Text>
            </div>
          </>
        )}
        {contract.description && (
          <div className="col-span-2 lg:col-span-4">
            <Text className="text-ui-fg-subtle text-sm">Description</Text>
            <Text>{contract.description}</Text>
          </div>
        )}
        {contract.terms_and_conditions && (
          <div className="col-span-2 lg:col-span-4">
            <Text className="text-ui-fg-subtle text-sm">Terms & Conditions</Text>
            <Text className="whitespace-pre-wrap">{contract.terms_and_conditions}</Text>
          </div>
        )}
      </div>

      {/* Purchase Orders */}
      <div className="px-6 py-4">
        <div className="mb-4 flex items-center justify-between">
          <Heading level="h2">Purchase Orders ({purchaseOrders.length})</Heading>
          {contract.status === "active" && (
            <Link to={`/purchase-orders/create?contract_id=${contract.id}`}>
              <Button variant="secondary">Create PO</Button>
            </Link>
          )}
        </div>

        {purchaseOrders.length === 0 ? (
          <div className="bg-ui-bg-subtle flex flex-col items-center justify-center rounded-lg py-10">
            <Text className="text-ui-fg-subtle">No purchase orders linked to this contract</Text>
          </div>
        ) : (
          <DataTable instance={poTable}>
            <DataTable.Table />
            <DataTable.Pagination />
          </DataTable>
        )}
      </div>

      {/* Activate Modal */}
      <Drawer open={showActivateModal} onOpenChange={setShowActivateModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Activate Contract</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="p-4">
            <Text>
              Are you sure you want to activate contract {contract.contract_number}?
            </Text>
            <Text className="text-ui-fg-subtle mt-2">
              Once activated, you can create purchase orders against this contract.
            </Text>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowActivateModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleActivate} disabled={actionLoading}>
              Activate
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Terminate Modal */}
      <Drawer open={showTerminateModal} onOpenChange={setShowTerminateModal}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Terminate Contract</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="p-4">
            <Text>
              Are you sure you want to terminate contract {contract.contract_number}?
            </Text>
            <Text className="text-ui-fg-subtle mt-2">
              This action will prevent new purchase orders from being created against this contract.
              Existing purchase orders will not be affected.
            </Text>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setShowTerminateModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleTerminate} disabled={actionLoading}>
              Terminate
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export default ContractDetailPage

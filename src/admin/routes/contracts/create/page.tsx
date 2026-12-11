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
import { ArrowLeft } from "@medusajs/icons"
import { useState } from "react"
import { useNavigate, Link } from "react-router-dom"

const CreateContractPage = () => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)

  // Form state
  const [vendorId, setVendorId] = useState("")
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [totalValue, setTotalValue] = useState("")
  const [currency, setCurrency] = useState("INR")
  const [termsAndConditions, setTermsAndConditions] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validation
    if (!vendorId.trim()) {
      toast.error("Vendor ID is required")
      return
    }
    if (!title.trim()) {
      toast.error("Title is required")
      return
    }
    if (!startDate) {
      toast.error("Start date is required")
      return
    }
    if (!endDate) {
      toast.error("End date is required")
      return
    }

    const start = new Date(startDate)
    const end = new Date(endDate)
    if (end <= start) {
      toast.error("End date must be after start date")
      return
    }

    setLoading(true)
    try {
      const response = await fetch("/admin/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendorId,
          title,
          description: description || undefined,
          start_date: new Date(startDate).toISOString(),
          end_date: new Date(endDate).toISOString(),
          total_value: totalValue ? Number(totalValue) : 0,
          currency,
          terms_and_conditions: termsAndConditions || undefined,
        }),
      })

      if (response.ok) {
        const data = await response.json()
        toast.success(`Contract ${data.contract.contract_number} created`)
        navigate(`/contracts/${data.contract.id}`)
      } else {
        const error = await response.json()
        if (error.errors) {
          toast.error(error.errors[0]?.message || "Validation failed")
        } else {
          toast.error(error.message || "Failed to create contract")
        }
      }
    } catch {
      toast.error("Failed to create contract")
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
        <Link to="/contracts">
          <IconButton variant="transparent">
            <ArrowLeft />
          </IconButton>
        </Link>
        <div>
          <Heading level="h1">Create Contract</Heading>
          <Text className="text-ui-fg-subtle">
            Create a new vendor contract
          </Text>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {/* Contract Info */}
        <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2">
          <div>
            <Label htmlFor="vendorId">Vendor ID *</Label>
            <Input
              id="vendorId"
              placeholder="Enter vendor ID"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="mt-2"
              required
            />
          </div>
          <div>
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              placeholder="Contract title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-2"
              required
            />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              placeholder="Contract description..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="startDate">Start Date *</Label>
            <Input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-2"
              required
            />
          </div>
          <div>
            <Label htmlFor="endDate">End Date *</Label>
            <Input
              id="endDate"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-2"
              required
            />
          </div>
          <div>
            <Label htmlFor="totalValue">Total Value</Label>
            <Input
              id="totalValue"
              type="number"
              placeholder="0.00"
              value={totalValue}
              onChange={(e) => setTotalValue(e.target.value)}
              className="mt-2"
              min="0"
              step="0.01"
            />
            {totalValue && (
              <Text className="text-ui-fg-subtle mt-1 text-sm">
                {formatCurrency(Number(totalValue))}
              </Text>
            )}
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
          <div className="md:col-span-2">
            <Label htmlFor="termsAndConditions">Terms & Conditions</Label>
            <Textarea
              id="termsAndConditions"
              placeholder="Enter contract terms and conditions..."
              value={termsAndConditions}
              onChange={(e) => setTermsAndConditions(e.target.value)}
              className="mt-2"
              rows={6}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 px-6 py-4">
          <Link to="/contracts">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" disabled={loading}>
            {loading ? "Creating..." : "Create Contract"}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default CreateContractPage

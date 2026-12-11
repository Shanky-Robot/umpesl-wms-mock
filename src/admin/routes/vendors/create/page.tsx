import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Label,
  Select,
  Textarea,
  Switch,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowUturnLeft, PlusMini } from "@medusajs/icons"
import { useState, type KeyboardEvent } from "react"
import { Link, useNavigate } from "react-router-dom"

const CreateVendorPage = () => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    legal_name: "",
    vendor_type: "distributor",
    gst_number: "",
    pan_number: "",
    msme_registered: false,
    msme_number: "",
    msme_category: "",
    primary_contact_name: "",
    primary_contact_email: "",
    primary_contact_phone: "",
    website: "",
    address_line_1: "",
    address_line_2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "IN",
    bank_name: "",
    bank_account_number: "",
    bank_ifsc_code: "",
    bank_branch: "",
    payment_terms_default: "Net 30",
    credit_limit: "",
    credit_days: "30",
    notes: "",
  })

  const handleChange = (field: string, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  // Prevent Enter key from submitting the form (except in textarea)
  const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault()
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const response = await fetch("/admin/vendors", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          credit_limit: formData.credit_limit ? Number(formData.credit_limit) : null,
          credit_days: Number(formData.credit_days),
          gst_number: formData.gst_number || null,
          pan_number: formData.pan_number || null,
          msme_number: formData.msme_number || null,
          msme_category: formData.msme_category || null,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to create vendor")
      }

      toast.success("Vendor created successfully")
      navigate(`/vendors/${data.vendor.id}`)
    } catch (err) {
      const message = (err as Error).message
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/vendors">
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <Heading level="h1">Add New Vendor</Heading>
            <Text className="text-ui-fg-subtle">
              Enter vendor details and compliance information
            </Text>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
        {error && (
          <div className="bg-ui-bg-subtle-hover px-6 py-3">
            <Text className="text-ui-fg-error">{error}</Text>
          </div>
        )}

        {/* Basic Information */}
        <div className="px-6 py-6">
          <Heading level="h2" className="mb-4">Basic Information</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="name">Vendor Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => handleChange("name", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="legal_name">Legal Name</Label>
              <Input
                id="legal_name"
                value={formData.legal_name}
                onChange={(e) => handleChange("legal_name", e.target.value)}
                placeholder="Same as vendor name if blank"
              />
            </div>
            <div>
              <Label htmlFor="vendor_type">Vendor Type *</Label>
              <Select
                value={formData.vendor_type}
                onValueChange={(value) => handleChange("vendor_type", value)}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="manufacturer">Manufacturer</Select.Item>
                  <Select.Item value="distributor">Distributor</Select.Item>
                  <Select.Item value="service_provider">Service Provider</Select.Item>
                  <Select.Item value="oem">OEM</Select.Item>
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label htmlFor="website">Website</Label>
              <Input
                id="website"
                type="url"
                value={formData.website}
                onChange={(e) => handleChange("website", e.target.value)}
                placeholder="https://"
              />
            </div>
          </div>
        </div>

        {/* Compliance Information */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Compliance Information</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="gst_number">GST Number</Label>
              <Input
                id="gst_number"
                value={formData.gst_number}
                onChange={(e) => handleChange("gst_number", e.target.value.toUpperCase())}
                placeholder="22AAAAA0000A1Z5"
                maxLength={15}
              />
            </div>
            <div>
              <Label htmlFor="pan_number">PAN Number</Label>
              <Input
                id="pan_number"
                value={formData.pan_number}
                onChange={(e) => handleChange("pan_number", e.target.value.toUpperCase())}
                placeholder="AAAAA0000A"
                maxLength={10}
              />
            </div>
            <div className="col-span-2">
              <div className="flex items-center gap-4">
                <Switch
                  checked={formData.msme_registered}
                  onCheckedChange={(checked) => handleChange("msme_registered", checked)}
                />
                <Label>MSME Registered</Label>
              </div>
            </div>
            {formData.msme_registered && (
              <>
                <div>
                  <Label htmlFor="msme_number">MSME/Udyam Number</Label>
                  <Input
                    id="msme_number"
                    value={formData.msme_number}
                    onChange={(e) => handleChange("msme_number", e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="msme_category">MSME Category</Label>
                  <Select
                    value={formData.msme_category}
                    onValueChange={(value) => handleChange("msme_category", value)}
                  >
                    <Select.Trigger>
                      <Select.Value placeholder="Select category" />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="micro">Micro</Select.Item>
                      <Select.Item value="small">Small</Select.Item>
                      <Select.Item value="medium">Medium</Select.Item>
                    </Select.Content>
                  </Select>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Contact Information */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Contact Information</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="primary_contact_name">Contact Name *</Label>
              <Input
                id="primary_contact_name"
                value={formData.primary_contact_name}
                onChange={(e) => handleChange("primary_contact_name", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="primary_contact_email">Contact Email *</Label>
              <Input
                id="primary_contact_email"
                type="email"
                value={formData.primary_contact_email}
                onChange={(e) => handleChange("primary_contact_email", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="primary_contact_phone">Contact Phone *</Label>
              <Input
                id="primary_contact_phone"
                value={formData.primary_contact_phone}
                onChange={(e) => handleChange("primary_contact_phone", e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        {/* Address */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Address</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <Label htmlFor="address_line_1">Address Line 1 *</Label>
              <Input
                id="address_line_1"
                value={formData.address_line_1}
                onChange={(e) => handleChange("address_line_1", e.target.value)}
                required
              />
            </div>
            <div className="col-span-2">
              <Label htmlFor="address_line_2">Address Line 2</Label>
              <Input
                id="address_line_2"
                value={formData.address_line_2}
                onChange={(e) => handleChange("address_line_2", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="city">City *</Label>
              <Input
                id="city"
                value={formData.city}
                onChange={(e) => handleChange("city", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="state">State *</Label>
              <Input
                id="state"
                value={formData.state}
                onChange={(e) => handleChange("state", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="postal_code">Postal Code *</Label>
              <Input
                id="postal_code"
                value={formData.postal_code}
                onChange={(e) => handleChange("postal_code", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="country">Country</Label>
              <Input
                id="country"
                value={formData.country}
                onChange={(e) => handleChange("country", e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Banking Details */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Banking Details</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="bank_name">Bank Name</Label>
              <Input
                id="bank_name"
                value={formData.bank_name}
                onChange={(e) => handleChange("bank_name", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bank_branch">Branch</Label>
              <Input
                id="bank_branch"
                value={formData.bank_branch}
                onChange={(e) => handleChange("bank_branch", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bank_account_number">Account Number</Label>
              <Input
                id="bank_account_number"
                value={formData.bank_account_number}
                onChange={(e) => handleChange("bank_account_number", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bank_ifsc_code">IFSC Code</Label>
              <Input
                id="bank_ifsc_code"
                value={formData.bank_ifsc_code}
                onChange={(e) => handleChange("bank_ifsc_code", e.target.value.toUpperCase())}
              />
            </div>
          </div>
        </div>

        {/* Commercial Terms */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Commercial Terms</Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="payment_terms_default">Payment Terms</Label>
              <Select
                value={formData.payment_terms_default}
                onValueChange={(value) => handleChange("payment_terms_default", value)}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="Advance">Advance Payment</Select.Item>
                  <Select.Item value="Net 15">Net 15</Select.Item>
                  <Select.Item value="Net 30">Net 30</Select.Item>
                  <Select.Item value="Net 45">Net 45</Select.Item>
                  <Select.Item value="Net 60">Net 60</Select.Item>
                  <Select.Item value="Net 90">Net 90</Select.Item>
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label htmlFor="credit_days">Credit Days</Label>
              <Input
                id="credit_days"
                type="number"
                value={formData.credit_days}
                onChange={(e) => handleChange("credit_days", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="credit_limit">Credit Limit (INR)</Label>
              <Input
                id="credit_limit"
                type="number"
                value={formData.credit_limit}
                onChange={(e) => handleChange("credit_limit", e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">Additional Notes</Heading>
          <Textarea
            value={formData.notes}
            onChange={(e) => handleChange("notes", e.target.value)}
            placeholder="Any additional notes about this vendor..."
            rows={4}
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-4 px-6 py-4 border-t">
          <Link to="/vendors">
            <Button type="button" variant="secondary">Cancel</Button>
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? "Creating..." : (
              <>
                <PlusMini />
                Create Vendor
              </>
            )}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default CreateVendorPage

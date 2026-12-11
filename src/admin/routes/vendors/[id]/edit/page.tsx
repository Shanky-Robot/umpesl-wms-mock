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
import { ArrowUturnLeft } from "@medusajs/icons"
import { useEffect, useState, type KeyboardEvent } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"

interface VendorFormData {
  name: string
  legal_name: string
  vendor_type: string
  gst_number: string
  pan_number: string
  msme_registered: boolean
  msme_number: string
  msme_category: string
  primary_contact_name: string
  primary_contact_email: string
  primary_contact_phone: string
  website: string
  address_line_1: string
  address_line_2: string
  city: string
  state: string
  postal_code: string
  country: string
  bank_name: string
  bank_account_number: string
  bank_ifsc_code: string
  bank_branch: string
  payment_terms_default: string
  /** Days from order to delivery — what sizes the engine's protection period. */
  lead_time_days: string
  /** Weekdays the vendor accepts orders; empty means no calendar. */
  order_calendar: string[]
  min_order_value: string
  credit_limit: string
  credit_days: string
  notes: string
}

const EditVendorPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [formData, setFormData] = useState<VendorFormData>({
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
    lead_time_days: "7",
    order_calendar: [],
    min_order_value: "",
    credit_limit: "",
    credit_days: "30",
    notes: "",
  })

  useEffect(() => {
    const fetchVendor = async () => {
      try {
        const response = await fetch(`/admin/vendors/${id}`)
        const data = await response.json()

        if (!response.ok) {
          setError(data.message || data.error || "Failed to load vendor")
          return
        }

        const v = data.vendor
        if (!v) {
          setError("Vendor not found")
          return
        }

        setFormData({
          name: v.name || "",
          legal_name: v.legal_name || "",
          vendor_type: v.vendor_type || "distributor",
          gst_number: v.gst_number || "",
          pan_number: v.pan_number || "",
          msme_registered: v.msme_registered || false,
          msme_number: v.msme_number || "",
          msme_category: v.msme_category || "",
          primary_contact_name: v.primary_contact_name || "",
          primary_contact_email: v.primary_contact_email || "",
          primary_contact_phone: v.primary_contact_phone || "",
          website: v.website || "",
          address_line_1: v.address_line_1 || "",
          address_line_2: v.address_line_2 || "",
          city: v.city || "",
          state: v.state || "",
          postal_code: v.postal_code || "",
          country: v.country || "IN",
          bank_name: v.bank_name || "",
          bank_account_number: v.bank_account_number || "",
          bank_ifsc_code: v.bank_ifsc_code || "",
          bank_branch: v.bank_branch || "",
          payment_terms_default: v.payment_terms_default || "Net 30",
          lead_time_days:
            v.lead_time_days != null ? String(v.lead_time_days) : "7",
          order_calendar: Array.isArray(v.order_calendar) ? v.order_calendar : [],
          min_order_value:
            v.min_order_value != null ? String(v.min_order_value) : "",
          credit_limit: v.credit_limit != null ? String(v.credit_limit) : "",
          credit_days: v.credit_days != null ? String(v.credit_days) : "30",
          notes: v.notes || "",
        })
      } catch (err) {
        console.error("Failed to fetch vendor:", err)
        setError("Failed to load vendor")
      } finally {
        setFetching(false)
      }
    }

    fetchVendor()
  }, [id])

  // `string[]` is here for the order calendar, which is a set of weekdays
  // rather than a single value.
  const handleChange = (field: string, value: string | boolean | string[]) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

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
      const response = await fetch(`/admin/vendors/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          credit_limit: formData.credit_limit ? Number(formData.credit_limit) : null,
          credit_days: Number(formData.credit_days),
          lead_time_days: Number(formData.lead_time_days),
          // Null rather than an empty array: "no calendar" has one
          // representation, and the engine labels it as an assumption.
          order_calendar: formData.order_calendar.length
            ? formData.order_calendar
            : null,
          min_order_value: formData.min_order_value
            ? Number(formData.min_order_value)
            : null,
          gst_number: formData.gst_number || null,
          pan_number: formData.pan_number || null,
          msme_number: formData.msme_number || null,
          msme_category: formData.msme_category || null,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to update vendor")
      }

      toast.success("Vendor updated successfully")
      navigate(`/vendors/${id}`)
    } catch (err) {
      const message = (err as Error).message
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  if (fetching) {
    return (
      <Container className="p-6">
        <Text>Loading vendor...</Text>
      </Container>
    )
  }

  if (error && !formData.name) {
    return (
      <Container className="p-6">
        <div className="flex flex-col items-center justify-center py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Link to="/vendors">
            <Button variant="secondary">Back to Vendors</Button>
          </Link>
        </div>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to={`/vendors/${id}`}>
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <Heading level="h1">Edit Vendor</Heading>
            <Text className="text-ui-fg-subtle">
              Update vendor details and compliance information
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
          {/* ── Supply terms ──────────────────────────────────────────────
              These drive the replenishment engine directly: the lead time
              sizes the protection period, and the order days decide R — the
              wait until this vendor will next accept an order. Both existed
              on the model and were settable nowhere. */}
          <Heading level="h2" className="mb-4">Supply Terms</Heading>
          <div className="mb-8 grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="lead_time_days">Lead Time (days)</Label>
              <Input
                id="lead_time_days"
                type="number"
                min={0}
                value={formData.lead_time_days}
                onChange={(event) =>
                  handleChange("lead_time_days", event.target.value)
                }
              />
              <Text size="small" className="text-ui-fg-subtle mt-1">
                Order to delivery. An item can override this where you know it
                differs — one supplier rarely has one lead time across their
                whole catalogue.
              </Text>
            </div>

            <div>
              <Label htmlFor="min_order_value">Minimum Order Value</Label>
              <Input
                id="min_order_value"
                type="number"
                min={0}
                placeholder="none"
                value={formData.min_order_value}
                onChange={(event) =>
                  handleChange("min_order_value", event.target.value)
                }
              />
              <Text size="small" className="text-ui-fg-subtle mt-1">
                Assessed across the whole order, not per line.
              </Text>
            </div>

            <div className="col-span-2">
              <Label>Order Days</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const).map(
                  (day) => {
                    const selected = formData.order_calendar.includes(day)
                    return (
                      <Button
                        key={day}
                        type="button"
                        size="small"
                        variant={selected ? "primary" : "secondary"}
                        onClick={() =>
                          handleChange(
                            "order_calendar",
                            selected
                              ? formData.order_calendar.filter((d) => d !== day)
                              : [...formData.order_calendar, day]
                          )
                        }
                      >
                        {day.toUpperCase()}
                      </Button>
                    )
                  }
                )}
              </div>
              <Text size="small" className="text-ui-fg-subtle mt-2">
                {formData.order_calendar.length === 0
                  ? "None selected — the engine will assume orders can be placed any day and flag that it assumed it."
                  : "The engine will recommend ordering on the last of these days that still leaves time for delivery."}
              </Text>
            </div>
          </div>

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
          <Link to={`/vendors/${id}`}>
            <Button type="button" variant="secondary">Cancel</Button>
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default EditVendorPage

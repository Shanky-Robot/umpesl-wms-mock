import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { Modules } from "@medusajs/framework/utils"
import { POM_MODULE } from "../../../../modules/pom"
import { POM_EVENTS } from "../../../../modules/pom/types"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"

const UpdateContractSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional().nullable(),
  start_date: z.string().datetime().optional(),
  end_date: z.string().datetime().optional(),
  total_value: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  status: z.enum(["draft", "active", "expired", "terminated"]).optional(),
  terms_and_conditions: z.string().optional().nullable(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route GET /admin/contracts/:id
 * @description Get contract details
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    const contract = await pomService.retrieveContract(id)
    res.json({ contract })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Contract ${id} not found`, 404)
  }
}

/**
 * @route PUT /admin/contracts/:id
 * @description Update a contract
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:update
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)
  const eventBus = req.scope.resolve(Modules.EVENT_BUS)

  try {
    const body = UpdateContractSchema.parse(req.body)

    const existingContract = await pomService.retrieveContract(id)

    // Check if can update based on status
    if (existingContract.status !== "draft" && body.status !== "terminated") {
      // Only certain fields can be updated for active contracts
      const allowedFields = ["description", "terms_and_conditions", "metadata"]
      const attemptedFields = Object.keys(body)
      const disallowedFields = attemptedFields.filter(
        (f) => !allowedFields.includes(f)
      )

      if (disallowedFields.length > 0) {
        sendError(res, ApiErrorCode.INVALID_STATE, `Cannot update fields [${disallowedFields.join(", ")}] for contract with status ${existingContract.status}`, 400)
        return
      }
    }

    const updateData: Record<string, unknown> = {}

    if (body.title !== undefined) updateData.title = body.title
    if (body.description !== undefined) updateData.description = body.description
    if (body.start_date !== undefined) {
      updateData.start_date = new Date(body.start_date)
    }
    if (body.end_date !== undefined) {
      updateData.end_date = new Date(body.end_date)
    }
    if (body.total_value !== undefined) updateData.total_value = body.total_value
    if (body.currency !== undefined) updateData.currency = body.currency
    if (body.terms_and_conditions !== undefined) {
      updateData.terms_and_conditions = body.terms_and_conditions
    }
    if (body.metadata !== undefined) updateData.metadata = body.metadata

    // Handle status changes
    if (body.status !== undefined) {
      updateData.status = body.status

      // Emit appropriate event for status change
      if (body.status === "active" && existingContract.status === "draft") {
        await eventBus.emit({
          name: POM_EVENTS.CONTRACT_ACTIVATED,
          data: {
            id,
            contract_number: existingContract.contract_number,
            vendor_id: existingContract.vendor_id,
          },
        })
      } else if (body.status === "terminated") {
        await eventBus.emit({
          name: POM_EVENTS.CONTRACT_TERMINATED,
          data: {
            id,
            contract_number: existingContract.contract_number,
            vendor_id: existingContract.vendor_id,
          },
        })
      }
    }

    // Validate dates if both are provided
    const startDate = body.start_date
      ? new Date(body.start_date)
      : existingContract.start_date
    const endDate = body.end_date
      ? new Date(body.end_date)
      : existingContract.end_date

    if (new Date(endDate) <= new Date(startDate)) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "End date must be after start date", 400)
      return
    }

    const updated = await pomService.updateContracts({
      selector: { id },
      data: updateData,
    })

    res.json({ contract: updated[0] })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Contract ${id} not found`, 404)
  }
}

/**
 * @route DELETE /admin/contracts/:id
 * @description Delete a contract (draft only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:delete
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    const existingContract = await pomService.retrieveContract(id)

    if (existingContract.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot delete contract with status ${existingContract.status}. Only draft contracts can be deleted.`, 400)
      return
    }

    // Check if any POs are linked to this contract
    const linkedPOs = await pomService.listPurchaseOrders({
      contract_id: id,
    })

    if (linkedPOs.length > 0) {
      sendError(res, ApiErrorCode.CONFLICT, `Cannot delete contract with ${linkedPOs.length} linked purchase orders`, 409)
      return
    }

    await pomService.deleteContracts([id])

    res.json({ id, deleted: true })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Contract ${id} not found`, 404)
  }
}

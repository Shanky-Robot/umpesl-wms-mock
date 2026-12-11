import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { Modules } from "@medusajs/framework/utils"
import { POM_MODULE } from "../../../modules/pom"
import { POM_EVENTS } from "../../../modules/pom/types"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"

const CreateContractSchema = z.object({
  vendor_id: z.string().min(1, "Vendor ID is required"),
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  start_date: z.string().datetime(),
  end_date: z.string().datetime(),
  total_value: z.number().nonnegative().optional(),
  currency: z.string().optional().default("INR"),
  terms_and_conditions: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  status: z.string().optional(),
  vendor_id: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(20),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/contracts
 * @description List all contracts with filters
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pomService = req.scope.resolve(POM_MODULE)
    const query = ListQuerySchema.parse(req.query)

    const filters: Record<string, unknown> = {}

    if (query.status) {
      filters.status = query.status
    }

    if (query.vendor_id) {
      filters.vendor_id = query.vendor_id
    }

    const [contracts, count] = await Promise.all([
      pomService.listContracts(
        filters,
        {
          skip: query.offset,
          take: query.limit,
          order: { created_at: "DESC" },
        }
      ),
      pomService.listAndCountContracts(filters).then(([, total]) => total),
    ])

    res.json({
      contracts,
      count,
      limit: query.limit,
      offset: query.offset,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

/**
 * @route POST /admin/contracts
 * @description Create a new contract
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:create
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pomService = req.scope.resolve(POM_MODULE)
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    const body = CreateContractSchema.parse(req.body)

    // Validate dates
    const startDate = new Date(body.start_date)
    const endDate = new Date(body.end_date)

    if (endDate <= startDate) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "End date must be after start date", 400)
      return
    }

    // Generate contract number
    const contractNumber = await pomService.generateContractNumber()

    const contract = await pomService.createContracts({
      contract_number: contractNumber,
      vendor_id: body.vendor_id,
      title: body.title,
      description: body.description,
      start_date: startDate,
      end_date: endDate,
      total_value: body.total_value || 0,
      currency: body.currency,
      status: "draft",
      terms_and_conditions: body.terms_and_conditions,
      metadata: body.metadata,
    })

    // Emit event
    await eventBus.emit({
      name: POM_EVENTS.CONTRACT_CREATED,
      data: {
        id: contract.id,
        contract_number: contract.contract_number,
        vendor_id: contract.vendor_id,
        title: contract.title,
      },
    })

    res.status(201).json({ contract })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

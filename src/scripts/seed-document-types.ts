/**
 * Seed compliance document types for the Document Vault (F3.1).
 *
 * Run: pnpm medusa exec src/scripts/seed-document-types.ts
 *
 * Idempotent — uses INSERT ... ON CONFLICT (code) DO UPDATE so it is safe to
 * run multiple times. Existing records are updated if their name or
 * expiry_tracking differs from what is defined here.
 */

import { MedusaContainer } from "@medusajs/framework"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { logger } from "../lib/logger"
import type { DocumentVaultModuleService } from "@cortex/document-vault"

const COMPLIANCE_DOCUMENT_TYPES = [
  {
    code: "PAN_GST",
    name: "PAN / GST Certificate",
    description: "PAN card or GST registration certificate",
    expiry_tracking: true,
    icon: "file-check",
    color: "#4CAF50",
  },
  {
    code: "MSME",
    name: "MSME Registration",
    description: "Micro, Small & Medium Enterprises registration certificate",
    expiry_tracking: true,
    icon: "building",
    color: "#2196F3",
  },
  {
    code: "MII",
    name: "Make in India Certificate",
    description: "Make in India compliance certificate",
    expiry_tracking: true,
    icon: "flag",
    color: "#FF9800",
  },
  {
    code: "ISO_9001",
    name: "ISO 9001 Certification",
    description: "ISO 9001 Quality Management System certification",
    expiry_tracking: true,
    icon: "award",
    color: "#9C27B0",
  },
  {
    code: "WORK_ORDER",
    name: "Work Order",
    description: "Work order document",
    expiry_tracking: false,
    icon: "file-text",
    color: "#607D8B",
  },
] as const

export default async function seedDocumentTypes(container: MedusaContainer) {
  const dmsService = container.resolve<DocumentVaultModuleService>(DMS_MODULE)

  logger.info("[Seed] Starting compliance document type seeding...")

  for (const typeData of COMPLIANCE_DOCUMENT_TYPES) {
    try {
      // Check if the code already exists
      const existing = await dmsService.listDocumentTypes({ code: typeData.code })

      if (existing.length > 0) {
        // Update to ensure expiry_tracking and name are current
        await dmsService.updateDocumentTypes(
          { code: typeData.code },
          {
            name: typeData.name,
            description: typeData.description,
            expiry_tracking: typeData.expiry_tracking,
            icon: typeData.icon,
            color: typeData.color,
          },
        )
        logger.info(`[Seed] Updated document type: ${typeData.code}`)
      } else {
        await dmsService.createDocumentTypes({
          ...typeData,
          processor_config: {},
          metadata_schema: {},
          is_active: true,
        })
        logger.info(`[Seed] Created document type: ${typeData.code}`)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error(`[Seed] Failed to seed document type ${typeData.code}: ${msg}`)
      throw err
    }
  }

  logger.info(`[Seed] Compliance document type seeding complete — ${COMPLIANCE_DOCUMENT_TYPES.length} types processed.`)
}

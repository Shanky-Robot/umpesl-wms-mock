/**
 * Document Vault — sharing & authorization logic (re-export).
 *
 * The portable logic ships from the fork module (`@cortex/document-vault`).
 * This file re-exports it under the local module path so consumer code (the
 * authorization middleware, the public share-link route, and the unit tests)
 * imports from one place. To customize for cortex-base specifically, wrap the
 * re-exported functions here rather than forking the package.
 */

export {
  computeAuthzAttributes,
  isShareActive,
  sharePermissionToActions,
  effectiveSharePermission,
  evaluateShareToken,
  type SharePermissionTier,
  type DocumentSensitivityValue,
  type ShareRow,
  type DocumentRow,
  type DocumentAuthzAttributes,
  type ShareTokenStatus,
  type EvaluateShareTokenOptions,
  type ShareTokenResult,
} from "@cortex/document-vault"

/**
 * Phase 5 — smallest secure permission model that fits the existing
 * architecture (single operator credential, HMAC admin cookie).
 *
 * There is exactly ONE authenticated admin role in this build: `operator`
 * (the ADMIN_PASSWORD holder). The matrix below is therefore a single row
 * — but every protected route references a PERMISSION KEY through
 * `requirePermission`, so:
 *  - the server validates authorization for every protected action (never
 *    the UI), and
 *  - adding a second role later means adding a row, not rewriting routes.
 *
 * Least privilege in practice: every route names its required permission
 * key explicitly; unknown roles/permissions always deny (fail-closed).
 * Roles below exist so tests (and future work) can prove least privilege:
 * a session carrying `supportAgent` is denied send.communications
 * end-to-end.
 */

export const PERMISSION_KEYS = [
  'view.overview',
  'view.analytics',
  'manage.subscriptions',
  'manage.support',
  'send.communications',
  'review.security',
  'manage.settings',
]

export const ROLES = {
  operator: {
    'view.overview': true,
    'view.analytics': true,
    'manage.subscriptions': true,
    'manage.support': true,
    'send.communications': true,
    'review.security': true,
    'manage.settings': true,
  },
  supportAgent: {
    'view.overview': true,
    'manage.support': true,
    'review.security': true,
  },
  auditor: {
    'view.overview': true,
    'view.analytics': true,
    'review.security': true,
  },
}

/** The role any valid admin session carries in this build (documented). */
export const DEFAULT_ADMIN_ROLE = 'operator'

/**
 * Pure authorization decision: true exactly when the role exists AND names
 * the permission key positively. Unknown roles/permissions deny.
 */
export const requirePermission = (role, permission) => {
  const def = ROLES[role]
  if (!def) return false
  return def[permission] === true
}

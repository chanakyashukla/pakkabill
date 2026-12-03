/**
 * PakkaBill — role-based access control for administrative functions.
 *
 * Backend-enforced: every administrative API route checks a permission here.
 * Hiding a button in the UI is never the control.
 */
export const ROLES = {
  super_admin: {
    label: 'Super Admin',
    perms: ['*'],
  },
  seller_ops: {
    label: 'Provider Operations',
    perms: ['provider.view', 'provider.create', 'provider.update', 'provider.status', 'kyc.view', 'docs.request', 'support.view'],
  },
  kyc_reviewer: {
    label: 'KYC Reviewer',
    perms: ['provider.view', 'kyc.view', 'kyc.review', 'docs.request'],
  },
  finance_admin: {
    label: 'Finance Administrator',
    perms: ['provider.view', 'finance.view', 'finance.export', 'audit.view'],
  },
  support_agent: {
    label: 'Support Agent',
    perms: ['provider.view', 'support.view', 'support.manage', 'credential.reset', 'session.revoke', 'docs.request'],
  },
  auditor: {
    label: 'Auditor (read-only)',
    perms: ['provider.view', 'finance.view', 'audit.view', 'kyc.view'],
  },
};

export function roleLabel(role) {
  return ROLES[role]?.label || role;
}

export function can(admin, perm) {
  const role = ROLES[admin?.role || 'super_admin'] || ROLES.super_admin;
  return role.perms.includes('*') || role.perms.includes(perm);
}

/** Middleware-style check: returns null when allowed, or an error string. */
export function requirePerm(admin, perm) {
  if (!admin) return 'Not logged in';
  if (!can(admin, perm)) return `${roleLabel(admin.role)} is not permitted to: ${perm}`;
  return null;
}

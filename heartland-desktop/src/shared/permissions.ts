/**
 * Permission catalogue and role defaults. Shared by main (enforcement) and
 * renderer (UI hints only - the main process is the authority).
 */
export const PERMISSIONS = [
  { key: 'users.manage', label: 'Manage users and permissions', group: 'Administration' },
  { key: 'audit.view', label: 'View audit logs', group: 'Administration' },
  { key: 'settings.manage', label: 'Manage settings', group: 'Administration' },
  { key: 'standards.manage', label: 'Manage standards registry', group: 'Administration' },
  { key: 'backups.manage', label: 'Manage backups and restore', group: 'Administration' },
  { key: 'projects.create', label: 'Create and assign projects', group: 'Projects' },
  { key: 'projects.viewAll', label: 'View all projects', group: 'Projects' },
  { key: 'projects.viewAssigned', label: 'View assigned projects', group: 'Projects' },
  { key: 'projects.edit', label: 'Edit, archive and restore projects', group: 'Projects' },
  { key: 'clients.manage', label: 'Manage clients', group: 'Projects' },
  { key: 'locations.register', label: 'Register investigation locations and boreholes', group: 'Data entry' },
  { key: 'samples.register', label: 'Register samples', group: 'Data entry' },
  { key: 'measurements.enter', label: 'Enter field and laboratory measurements', group: 'Data entry' },
  { key: 'attachments.upload', label: 'Upload photographs and documents', group: 'Data entry' },
  { key: 'results.submit', label: 'Submit results for review', group: 'Data entry' },
  { key: 'results.review', label: 'Review results and verify calculations', group: 'Engineering' },
  { key: 'results.requestCorrection', label: 'Request corrections', group: 'Engineering' },
  { key: 'results.approve', label: 'Approve tests within authority', group: 'Engineering' },
  { key: 'reports.approve', label: 'Approve final reports', group: 'Reports' },
  { key: 'reports.generate', label: 'Generate reports', group: 'Reports' }
] as const

export type PermissionKey = (typeof PERMISSIONS)[number]['key']
export const ALL_PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[]

export const ROLES = ['DIRECTOR', 'ENGINEER', 'TECHNICIAN'] as const
export type RoleName = (typeof ROLES)[number]

export const ROLE_LABELS: Record<RoleName, string> = {
  DIRECTOR: 'Director',
  ENGINEER: 'Engineer',
  TECHNICIAN: 'Technician'
}

export const ROLE_DEFAULTS: Record<RoleName, PermissionKey[]> = {
  DIRECTOR: [...ALL_PERMISSION_KEYS],
  ENGINEER: [
    'projects.viewAssigned',
    'results.review',
    'results.requestCorrection',
    'results.approve',
    'reports.generate',
    'attachments.upload',
    'locations.register'
  ],
  TECHNICIAN: [
    'projects.viewAssigned',
    'locations.register',
    'samples.register',
    'measurements.enter',
    'attachments.upload',
    'results.submit'
  ]
}

/** Effective permissions = role defaults, then per-user explicit grants/denies. */
export function resolvePermissions(
  role: RoleName,
  overrides: { permission: PermissionKey; granted: boolean }[]
): PermissionKey[] {
  const set = new Set<PermissionKey>(ROLE_DEFAULTS[role])
  for (const o of overrides) {
    if (o.granted) set.add(o.permission)
    else set.delete(o.permission)
  }
  return [...set]
}

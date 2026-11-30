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
  { key: 'workflow.manage', label: 'Manage project workflow activities, dependencies and assignments', group: 'Projects' },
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
  { key: 'reports.generate', label: 'Generate reports', group: 'Reports' },
  { key: 'qms.view', label: 'View Quality & Compliance records and controlled documents', group: 'Quality & Compliance' },
  { key: 'qms.frameworks.manage', label: 'Manage compliance frameworks and requirements register', group: 'Quality & Compliance' },
  { key: 'qms.assess', label: 'Assess compliance requirements and record gaps', group: 'Quality & Compliance' },
  { key: 'qms.documents.manage', label: 'Create and revise controlled documents', group: 'Quality & Compliance' },
  { key: 'qms.documents.approve', label: 'Approve, publish and withdraw controlled documents', group: 'Quality & Compliance' },
  { key: 'qms.equipment.manage', label: 'Manage equipment register, calibrations, verifications and maintenance', group: 'Quality & Compliance' },
  { key: 'qms.evidence.manage', label: 'Upload and link compliance evidence records', group: 'Quality & Compliance' },
  { key: 'inventory.view', label: 'View laboratory, stationery and office equipment inventory', group: 'Inventory' },
  { key: 'inventory.manage', label: 'Manage inventory items, stock adjustments, QMS sync and exports', group: 'Inventory' },
  { key: 'environment.view', label: 'View temperature and humidity monitoring logs (HEL/F/20a)', group: 'Environmental Monitoring' },
  { key: 'environment.record', label: 'Record and edit daily temperature and humidity readings', group: 'Environmental Monitoring' },
  { key: 'environment.approve', label: 'Review, approve and reopen monthly monitoring logs', group: 'Environmental Monitoring' },
  { key: 'balance.view', label: 'View balance verification records and control cards (HEL/F/15 C)', group: 'Balance Verification' },
  { key: 'balance.record', label: 'Record and edit daily balance verification weights', group: 'Balance Verification' },
  { key: 'balance.approve', label: 'Prepare, approve and reopen balance verification control cards', group: 'Balance Verification' },
  { key: 'equipverif.view', label: 'View equipment dimensional verification logs (HEL/F/15d)', group: 'Equipment Verification' },
  { key: 'equipverif.record', label: 'Create and edit equipment verification measurements', group: 'Equipment Verification' },
  { key: 'equipverif.approve', label: 'Approve and reopen equipment verification forms', group: 'Equipment Verification' }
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
    'workflow.manage',
    'results.review',
    'results.requestCorrection',
    'results.approve',
    'reports.generate',
    'attachments.upload',
    'locations.register',
    'qms.view',
    'qms.assess',
    'qms.documents.manage',
    'qms.equipment.manage',
    'qms.evidence.manage',
    'inventory.view',
    'inventory.manage',
    'environment.view',
    'environment.record',
    'environment.approve',
    'balance.view',
    'balance.record',
    'balance.approve',
    'equipverif.view',
    'equipverif.record',
    'equipverif.approve'
  ],
  TECHNICIAN: [
    'projects.viewAssigned',
    'locations.register',
    'samples.register',
    'measurements.enter',
    'attachments.upload',
    'results.submit',
    'qms.view',
    'inventory.view',
    'environment.view',
    'environment.record',
    'balance.view',
    'balance.record',
    'equipverif.view',
    'equipverif.record'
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

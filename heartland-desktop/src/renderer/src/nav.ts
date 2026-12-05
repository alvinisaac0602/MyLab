import {
  LayoutDashboard,
  FolderKanban,
  Building2,
  MapPinned,
  FlaskConical,
  TestTubes,
  Calculator,
  ShieldCheck,
  FileText,
  Users,
  Settings,
  DatabaseBackup,
  ClipboardCheck,
  Package,
  Thermometer,
  Scale,
  Ruler,
  type LucideIcon
} from 'lucide-react'
import type { PermissionKey } from '@shared/permissions'

export interface NavModule {
  path: string
  label: string
  icon: LucideIcon
  /** Phase in which the module becomes functional; undefined = available now. */
  phase?: number
  description?: string
  /** Visible if the user holds ANY of these. */
  anyOf?: PermissionKey[]
  /** Optional keyboard shortcut or category badge */
  badge?: string
  /** Search keywords for Command Palette */
  keywords?: string[]
}

export interface NavSection {
  id: string
  title: string
  collapsible?: boolean
  defaultOpen?: boolean
  items: NavModule[]
}

export const NAV: NavModule[] = [
  {
    path: '/projects',
    label: 'Projects',
    icon: FolderKanban,
    description: 'Project home: open active projects, add tests, analyze results & generate reports.',
    keywords: ['home', 'sites', 'contracts', 'investigations', 'boreholes']
  },
  {
    path: '/dashboard',
    label: 'Overview',
    icon: LayoutDashboard,
    description: 'Laboratory workstation KPIs, sample pipeline, audit chain & system health.',
    keywords: ['dashboard', 'overview', 'stats', 'metrics', 'activity']
  },
  {
    path: '/clients',
    label: 'Clients',
    icon: Building2,
    anyOf: ['clients.manage', 'projects.create'],
    description: 'Client directory linked to projects and billing contacts.',
    keywords: ['customers', 'authorities', 'companies', 'contacts']
  },
  {
    path: '/samples',
    label: 'Samples',
    icon: TestTubes,
    description: 'Sample register traceable to projects, boreholes and test allocations.',
    keywords: ['specimens', 'materials', 'cores', 'soil', 'aggregate']
  },
  {
    path: '/field',
    label: 'Field Tests',
    icon: MapPinned,
    description: 'SPT (ASTM D1586), DCP (TRL / ASTM D6951), Field Density (FDT) & Rebound Hammer.',
    badge: 'ASTM / BS',
    keywords: ['spt', 'dcp', 'bearing capacity', 'fdt', 'penetration', 'rebound']
  },
  {
    path: '/laboratory',
    label: 'Laboratory Tests',
    icon: FlaskConical,
    description: 'Sieve analysis, Atterberg limits, CBR, Proctor compaction, moisture, SG, UCS and concrete cubes.',
    badge: '25 Tests',
    keywords: ['psd', 'sieve', 'atterberg', 'cbr', 'proctor', 'crushing', 'concrete', 'cubes']
  },
  {
    path: '/analysis',
    label: 'Engineering Analysis',
    icon: Calculator,
    anyOf: ['results.review', 'results.approve', 'reports.generate', 'standards.manage'],
    description: 'Standards registry, calculation engines, USCS classification, specs and geotechnical interpretations.',
    keywords: ['uscs', 'specs', 'soil classification', 'standards']
  },
  {
    path: '/qa',
    label: 'Review & Approvals',
    icon: ShieldCheck,
    anyOf: ['results.review', 'results.approve', 'reports.approve'],
    description: 'Test submissions, technical reviews, correction requests, approvals and certificate signing.',
    badge: 'Approvals',
    keywords: ['review', 'approve', 'reject', 'signoff', 'quality']
  },
  {
    path: '/quality',
    label: 'Quality & Compliance',
    icon: ClipboardCheck,
    anyOf: ['qms.view'],
    description: 'ISO/IEC 17025:2017 & UNBS LRS compliance dashboard, requirements register, document control & evidence repository.',
    badge: 'ISO 17025',
    keywords: ['qms', 'unbs', 'iso 17025', 'compliance', 'documents', 'sop', 'audits']
  },
  {
    path: '/inventory',
    label: 'Inventory',
    icon: Package,
    anyOf: ['inventory.view'],
    description: 'HEL/EI/31 laboratory equipment, stationery & office equipment registers, stock movements and QMS sync.',
    badge: 'HEL/EI/31',
    keywords: ['equipment', 'stock', 'supplies', 'stationery', 'apparatus']
  },
  {
    path: '/environment',
    label: 'Temp & Humidity',
    icon: Thermometer,
    anyOf: ['environment.view'],
    description: 'HEL/F/20a daily laboratory ambient temperature and relative humidity monitoring logs and sign-off.',
    badge: 'HEL/F/20a',
    keywords: ['temperature', 'humidity', 'curing room', 'environment', 'climate']
  },
  {
    path: '/balance-verification',
    label: 'Balance Control',
    icon: Scale,
    anyOf: ['balance.view'],
    description: 'HEL/F/15 C daily balance verification sheets, Shewhart control charts (±2s/±3s) and calibration tracking.',
    badge: 'HEL/F/15 C',
    keywords: ['balances', 'scales', 'shewhart', 'control card', 'calibration', 'weights']
  },
  {
    path: '/equipment-verification',
    label: 'Equip. Verification',
    icon: Ruler,
    anyOf: ['equipverif.view'],
    description: 'HEL/F/15d dimensional verification sheets for LSM, MDD/CBR moulds, rammers, SSD cones, flakiness & ACV.',
    badge: 'HEL/F/15d',
    keywords: ['dimensional', 'moulds', 'rammers', 'calipers', 'tolerances', 'verif']
  },
  {
    path: '/reports',
    label: 'Reports & Certificates',
    icon: FileText,
    anyOf: ['reports.generate', 'reports.approve'],
    description: 'Single-test and consolidated project PDF reports with immutable cryptographic hash-chain revisions.',
    keywords: ['pdf', 'print', 'export', 'certificates', 'revisions']
  },
  {
    path: '/users',
    label: 'Users and Permissions',
    icon: Users,
    anyOf: ['users.manage', 'audit.view'],
    description: 'User access control, role assignments, security policies and immutable audit trail.',
    keywords: ['security', 'accounts', 'passwords', 'roles', 'audit trail']
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: Settings,
    description: 'Application updates, release history, laboratory branding, security and backup policy.',
    keywords: ['config', 'organization', 'branding', 'preferences', 'updates', 'version']
  },
  {
    path: '/backup',
    label: 'Backup and Restore',
    icon: DatabaseBackup,
    anyOf: ['backups.manage'],
    description: 'Self-contained encrypted database backups, snapshots, integrity verification and disaster recovery.',
    keywords: ['backup', 'restore', 'sqlite', 'snapshots', 'integrity']
  }
]

/**
 * Role-friendly navigation structure: primary workspace items upfront,
 * secondary registers and compliance tools cleanly collapsible.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'workspace',
    title: 'Workspace',
    defaultOpen: true,
    items: [NAV[0], NAV[1], NAV[7], NAV[13], NAV[2]]
  },
  {
    id: 'registers',
    title: 'Testing Registers',
    collapsible: true,
    defaultOpen: false,
    items: [NAV[4], NAV[5], NAV[3], NAV[6]]
  },
  {
    id: 'quality',
    title: 'Equipment & Quality',
    collapsible: true,
    defaultOpen: false,
    items: [NAV[9], NAV[10], NAV[11], NAV[12], NAV[8]]
  },
  {
    id: 'admin',
    title: 'System',
    collapsible: true,
    defaultOpen: true,
    items: [NAV[14], NAV[16], NAV[15]]
  }
]

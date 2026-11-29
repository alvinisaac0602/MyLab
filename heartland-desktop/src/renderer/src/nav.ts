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
  items: NavModule[]
}

export const NAV: NavModule[] = [
  {
    path: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    description: 'Workstation executive overview, pipeline statistics, audit chain & system health.',
    keywords: ['home', 'overview', 'stats', 'metrics', 'activity']
  },
  {
    path: '/projects',
    label: 'Projects',
    icon: FolderKanban,
    description: 'Project register, workspaces, assignments, locations, boreholes and attachments.',
    keywords: ['sites', 'contracts', 'investigations', 'boreholes']
  },
  {
    path: '/clients',
    label: 'Clients',
    icon: Building2,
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
    label: 'Field Investigations',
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
    badge: '24 Tests',
    keywords: ['psd', 'sieve', 'atterberg', 'cbr', 'proctor', 'crushing', 'concrete', 'cubes']
  },
  {
    path: '/analysis',
    label: 'Engineering Analysis',
    icon: Calculator,
    description: 'Standards registry, calculation engines, USCS classification, specs and geotechnical interpretations.',
    keywords: ['uscs', 'specs', 'soil classification', 'standards']
  },
  {
    path: '/qa',
    label: 'Quality Assurance',
    icon: ShieldCheck,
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
    anyOf: ['settings.manage'],
    description: 'Laboratory configuration, branding, standard test parameters and application preferences.',
    keywords: ['config', 'organization', 'branding', 'preferences']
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
 * Grouped navigation structure for modern desktop sidebar and command palette.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'operations',
    title: 'Operations',
    items: [NAV[0], NAV[1], NAV[2], NAV[3]]
  },
  {
    id: 'engineering',
    title: 'Testing & Engineering',
    items: [NAV[4], NAV[5], NAV[6]]
  },
  {
    id: 'quality',
    title: 'Quality & Metrology',
    items: [NAV[7], NAV[8], NAV[9], NAV[10], NAV[11], NAV[12]]
  },
  {
    id: 'admin',
    title: 'System & Reports',
    items: [NAV[13], NAV[14], NAV[15], NAV[16]]
  }
]

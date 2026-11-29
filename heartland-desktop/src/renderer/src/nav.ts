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
}

export const NAV: NavModule[] = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/projects', label: 'Projects', icon: FolderKanban, description: 'Project register, workspaces, assignments, locations, boreholes and attachments.' },
  { path: '/clients', label: 'Clients', icon: Building2, description: 'Client directory linked to projects.' },
  { path: '/field', label: 'Field Investigations', icon: MapPinned, description: 'SPT, DCP, field density and rebound hammer testing.' },
  { path: '/laboratory', label: 'Laboratory Tests', icon: FlaskConical, description: 'Sieve analysis, Atterberg limits, CBR, Proctor, moisture content, specific gravity, UCS and concrete cube crushing.' },
  { path: '/samples', label: 'Samples', icon: TestTubes, description: 'Sample register traceable to projects and boreholes.' },
  { path: '/analysis', label: 'Engineering Analysis', icon: Calculator, description: 'Standards registry, calculation versions, USCS soil classification, specification compliance and interpretations.' },
  { path: '/qa', label: 'Quality Assurance', icon: ShieldCheck, description: 'Submission, review, correction requests and approvals.' },
  {
    path: '/quality',
    label: 'Quality & Compliance',
    icon: ClipboardCheck,
    anyOf: ['qms.view'],
    description: 'ISO/IEC 17025:2017 & UNBS LRS compliance dashboard, requirements register, document control, equipment quality and evidence repository.'
  },
  {
    path: '/inventory',
    label: 'Inventory',
    icon: Package,
    anyOf: ['inventory.view'],
    description: 'HEL/EI/31 laboratory equipment, stationery & office equipment registers, stock movements, calibration alerts and QMS sync.'
  },
  {
    path: '/environment',
    label: 'Temp & Humidity',
    icon: Thermometer,
    anyOf: ['environment.view'],
    description: 'HEL/F/20a Excel-format daily laboratory temperature and humidity monitoring logs, statistics and sign-off.'
  },
  {
    path: '/balance-verification',
    label: 'Balance Control',
    icon: Scale,
    anyOf: ['balance.view'],
    description: 'HEL/F/15 C Excel-format balance verification sheets, Shewhart control cards (±2s/±3s) and rule alerts.'
  },
  {
    path: '/equipment-verification',
    label: 'Equip. Verification',
    icon: Ruler,
    anyOf: ['equipverif.view'],
    description: 'HEL/F/15d Excel-format dimensional checks for LSM, MDD/CBR moulds, rammers, SSD molds, flakiness gauge & ACV.'
  },
  { path: '/reports', label: 'Reports', icon: FileText, description: 'Individual and consolidated PDF reports with revision control.' },
  { path: '/users', label: 'Users and Permissions', icon: Users, anyOf: ['users.manage', 'audit.view'] },
  { path: '/settings', label: 'Settings', icon: Settings, anyOf: ['settings.manage'] },
  { path: '/backup', label: 'Backup and Restore', icon: DatabaseBackup, anyOf: ['backups.manage'] }
]

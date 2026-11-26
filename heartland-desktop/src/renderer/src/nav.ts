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
  { path: '/field', label: 'Field Investigations', icon: MapPinned, phase: 4, description: 'SPT, DCP, field density and rebound hammer testing.' },
  { path: '/laboratory', label: 'Laboratory Tests', icon: FlaskConical, phase: 3, description: 'Sieve analysis, Atterberg limits, CBR, Proctor, moisture content, specific gravity, UCS and cube crushing.' },
  { path: '/samples', label: 'Samples', icon: TestTubes, description: 'Sample register traceable to projects and boreholes.' },
  { path: '/analysis', label: 'Engineering Analysis', icon: Calculator, phase: 5, description: 'Standards registry, versioned calculation engine, classification and specification comparison. Calculations are only activated after independent verification.' },
  { path: '/qa', label: 'Quality Assurance', icon: ShieldCheck, phase: 6, description: 'Submission, review, correction requests and approvals.' },
  { path: '/reports', label: 'Reports', icon: FileText, phase: 7, description: 'Individual and consolidated PDF reports with revision control.' },
  { path: '/users', label: 'Users and Permissions', icon: Users, anyOf: ['users.manage', 'audit.view'] },
  { path: '/settings', label: 'Settings', icon: Settings, anyOf: ['settings.manage'] },
  { path: '/backup', label: 'Backup and Restore', icon: DatabaseBackup, anyOf: ['backups.manage'] }
]

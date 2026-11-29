import { useState } from 'react'
import { ClipboardCheck, FileText, FolderCheck, LayoutDashboard, Wrench } from 'lucide-react'
import { PageHeader } from '../components/ui'
import { QmsDashboardTab } from './qms/QmsDashboardTab'
import { RequirementsRegisterTab } from './qms/RequirementsRegisterTab'
import { DocumentControlTab } from './qms/DocumentControlTab'
import { EquipmentQualityTab } from './qms/EquipmentQualityTab'
import { EvidenceRepositoryTab } from './qms/EvidenceRepositoryTab'

type TabKey = 'dashboard' | 'requirements' | 'documents' | 'equipment' | 'evidence'

const TABS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'Compliance Dashboard', icon: LayoutDashboard },
  { key: 'requirements', label: 'Standards & Requirements', icon: ClipboardCheck },
  { key: 'documents', label: 'Document Control', icon: FileText },
  { key: 'equipment', label: 'Equipment Quality', icon: Wrench },
  { key: 'evidence', label: 'Evidence Repository', icon: FolderCheck }
]

export function QualityCompliancePage() {
  const [tab, setTab] = useState<TabKey>('dashboard')

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quality & Compliance Management"
        subtitle="ISO/IEC 17025:2017, UNBS Laboratory Recognition Scheme (LRS) and Uganda National Standards (US) readiness workspace (Phase 1)"
      />

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => {
          const active = tab === t.key
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'dashboard' && <QmsDashboardTab onNavigateTab={(t) => setTab(t)} />}
      {tab === 'requirements' && <RequirementsRegisterTab />}
      {tab === 'documents' && <DocumentControlTab />}
      {tab === 'equipment' && <EquipmentQualityTab />}
      {tab === 'evidence' && <EvidenceRepositoryTab />}
    </div>
  )
}

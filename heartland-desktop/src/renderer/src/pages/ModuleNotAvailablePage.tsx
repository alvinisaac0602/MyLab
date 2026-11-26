import { Hammer } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { NAV } from '../nav'
import { PageHeader, StatusBadge } from '../components/ui'

/** Honest status page for modules scheduled in later phases. It has no controls and no sample data. */
export function ModuleNotAvailablePage() {
  const { pathname } = useLocation()
  const m = NAV.find((n) => n.path === pathname)
  return (
    <>
      <PageHeader title={m?.label ?? 'Module'} />
      <div className="card flex max-w-xl flex-col items-start gap-3 p-6">
        <Hammer className="h-6 w-6 text-slate-400" />
        <StatusBadge tone="amber">Scheduled for Phase {m?.phase}</StatusBadge>
        <p className="text-sm text-slate-600">{m?.description}</p>
        <p className="text-xs text-slate-500">This module is not implemented yet. Heartland does not display placeholder or sample engineering data.</p>
      </div>
    </>
  )
}

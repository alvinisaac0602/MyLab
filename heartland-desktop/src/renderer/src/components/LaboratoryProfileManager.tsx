import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Building2, CheckCircle2, FileText, Loader2, Plus, Save, Sliders, Trash2, Upload } from 'lucide-react'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_LABELS } from '@shared/lab'
import {
  DATE_FORMATS,
  UNITS_SYSTEMS,
  type DateFormatOption,
  type LaboratoryProfile,
  type UnitsSystem
} from '@shared/laboratoryProfile'
import { call } from '../api'
import { useLaboratory } from '../labProfile'
import { Alert, ConfirmDialog, Field, Modal, StatusBadge, useToast } from './ui'

function imageFileToPngDataUrl(file: File, maxW = 320, maxH = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Unsupported or corrupted image file'))
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height)
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('Canvas context unavailable'))
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL('image/png'))
      }
      img.src = String(reader.result ?? '')
    }
    reader.readAsDataURL(file)
  })
}

const ALL_MODULE_OPTIONS: { code: string; label: string }[] = [
  ...IMPLEMENTED_LAB_TESTS.map((c) => ({ code: c, label: LAB_TEST_LABELS[c] })),
  ...FIELD_TEST_TYPES.map((c) => ({ code: c, label: FIELD_TEST_LABELS[c] }))
]

export function LaboratoryProfileManager({
  canManage,
  onProfileChanged
}: {
  canManage: boolean
  onProfileChanged?: () => void
}) {
  const { profile, profiles, reload } = useLaboratory()
  const toast = useToast()
  const logoInputRef = useRef<HTMLInputElement>(null)

  const [selectedId, setSelectedId] = useState<number>(profile?.id ?? 1)
  const [draft, setDraft] = useState<LaboratoryProfile | null>(profile)
  const [tab, setTab] = useState<'general' | 'reporting' | 'config'>('general')
  const [standardsText, setStandardsText] = useState('')
  const [busy, setBusy] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (profiles.length === 0) return
    const target = profiles.find((p) => p.id === selectedId) ?? profile ?? profiles[0]
    if (target) {
      setSelectedId(target.id)
      setDraft({ ...target })
      setStandardsText(target.applicableStandards.join('\n'))
    }
  }, [profiles, profile, selectedId])

  if (!draft) return null

  const patch = <K extends keyof LaboratoryProfile>(key: K, val: LaboratoryProfile[K]) =>
    setDraft((cur) => (cur ? { ...cur, [key]: val } : cur))

  const handleSave = async () => {
    if (!draft) return
    setBusy(true)
    try {
      const parsedStandards = standardsText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)

      await call<LaboratoryProfile>('labProfiles:update', {
        id: draft.id,
        code: draft.code,
        name: draft.name,
        tagline: draft.tagline,
        logoDataUrl: draft.logoDataUrl,
        address: draft.address,
        physicalLocation: draft.physicalLocation,
        country: draft.country,
        telephone: draft.telephone,
        email: draft.email,
        website: draft.website,
        registrationNumber: draft.registrationNumber,
        accreditationInfo: draft.accreditationInfo,
        reportHeader: draft.reportHeader,
        reportFooter: draft.reportFooter,
        reportIdPrefix: draft.reportIdPrefix,
        reportDisclaimer1: draft.reportDisclaimer1,
        reportDisclaimer2: draft.reportDisclaimer2,
        showSignatures: draft.showSignatures,
        showStamp: draft.showStamp,
        stampDataUrl: draft.stampDataUrl,
        useLegacyCrest: draft.useLegacyCrest,
        defaultUnitsSystem: draft.defaultUnitsSystem,
        enabledModules: draft.enabledModules,
        applicableStandards: parsedStandards,
        dateFormat: draft.dateFormat,
        decimalPlaces: draft.decimalPlaces,
        reportPreferences: draft.reportPreferences
      })
      toast('success', `Saved laboratory profile "${draft.name}"`)
      await reload()
      onProfileChanged?.()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleActivate = async (id: number) => {
    setBusy(true)
    try {
      const activated = await call<LaboratoryProfile>('labProfiles:setActive', { id })
      toast('success', `Switched active laboratory to "${activated.name}"`)
      await reload()
      onProfileChanged?.()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!draft) return
    setBusy(true)
    try {
      await call('labProfiles:delete', { id: draft.id })
      setConfirmDelete(false)
      toast('success', `Deleted laboratory profile "${draft.name}"`)
      const fallback = profile?.id ?? profiles.find((p) => p.id !== draft.id)?.id ?? 1
      setSelectedId(fallback)
      await reload()
      onProfileChanged?.()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await imageFileToPngDataUrl(file, 320, 320)
      patch('logoDataUrl', dataUrl)
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const toggleModule = (code: string) => {
    const exists = draft.enabledModules.includes(code)
    patch(
      'enabledModules',
      exists ? draft.enabledModules.filter((m) => m !== code) : [...draft.enabledModules, code]
    )
  }

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Building2 className="h-4 w-4 text-brand-700" /> Laboratory Profiles
            </h2>
            {draft.isSelectedActive && <StatusBadge tone="green">Active Profile</StatusBadge>}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure organization identity, branding, reporting headers/disclaimers, and laboratory preferences. Reports and the workspace adapt automatically to the active profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setShowCreate(true)} disabled={busy}>
              <Plus className="h-3.5 w-3.5" /> New Profile
            </button>
          )}
          {canManage && (
            <button type="button" className="btn-primary btn-sm" onClick={() => void handleSave()} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Profile
            </button>
          )}
        </div>
      </div>

      {/* Profile Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Viewing Profile:</span>
          <select
            className="input h-8 w-auto min-w-[260px] py-1 text-xs font-medium"
            value={selectedId}
            onChange={(e) => {
              const id = Number(e.target.value)
              setSelectedId(id)
              const hit = profiles.find((p) => p.id === id)
              if (hit) {
                setDraft({ ...hit })
                setStandardsText(hit.applicableStandards.join('\n'))
              }
            }}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code}){p.isSelectedActive ? ' — ACTIVE' : ''}
              </option>
            ))}
          </select>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            {!draft.isSelectedActive && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void handleActivate(draft.id)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Set as Active Lab
              </button>
            )}
            {!draft.isSelectedActive && profiles.length > 1 && (
              <button
                type="button"
                className="btn-secondary btn-sm text-red-600"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {[
          { id: 'general' as const, label: 'General Information', icon: Building2 },
          { id: 'reporting' as const, label: 'Reporting Information', icon: FileText },
          { id: 'config' as const, label: 'Laboratory Configuration', icon: Sliders }
        ].map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'general' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Laboratory Name" hint="Shown in reports, workspace header, and certificates">
                <input
                  className="input"
                  disabled={!canManage}
                  value={draft.name}
                  onChange={(e) => patch('name', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Laboratory Code" hint="Unique short code (e.g. LAB-01)">
              <input
                className="input font-mono"
                disabled={!canManage}
                value={draft.code}
                onChange={(e) => patch('code', e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 sm:grid-cols-3">
            <div className="flex items-center gap-3 sm:col-span-2">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                {draft.logoDataUrl ? (
                  <img src={draft.logoDataUrl} alt="Laboratory logo" className="h-full w-full object-contain p-1" />
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">No Logo</span>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-800">Laboratory Logo</div>
                <p className="text-[11px] text-slate-500">
                  PNG or JPEG image displayed in report letterheads, certificates, and the sidebar.
                </p>
                {canManage && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload className="h-3 w-3" /> Upload Logo
                    </button>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleLogoUpload(e)}
                    />
                    {draft.logoDataUrl && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm text-red-600"
                        onClick={() => patch('logoDataUrl', '')}
                      >
                        Clear Logo
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <Field label="Tagline / Subtitle (optional)">
              <input
                className="input"
                disabled={!canManage}
                placeholder="e.g. Precision Materials Testing"
                value={draft.tagline}
                onChange={(e) => patch('tagline', e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Postal / Billing Address">
              <textarea
                className="input"
                rows={2}
                disabled={!canManage}
                value={draft.address}
                onChange={(e) => patch('address', e.target.value)}
              />
            </Field>
            <Field label="Physical Location">
              <textarea
                className="input"
                rows={2}
                disabled={!canManage}
                value={draft.physicalLocation}
                onChange={(e) => patch('physicalLocation', e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Field label="Country">
              <input className="input" disabled={!canManage} value={draft.country} onChange={(e) => patch('country', e.target.value)} />
            </Field>
            <Field label="Telephone">
              <input className="input" disabled={!canManage} value={draft.telephone} onChange={(e) => patch('telephone', e.target.value)} />
            </Field>
            <Field label="Email">
              <input className="input" disabled={!canManage} value={draft.email} onChange={(e) => patch('email', e.target.value)} />
            </Field>
            <Field label="Website">
              <input className="input" disabled={!canManage} value={draft.website} onChange={(e) => patch('website', e.target.value)} />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Company / Lab Registration Number">
              <input
                className="input font-mono text-xs"
                disabled={!canManage}
                placeholder="Optional legal registration reference"
                value={draft.registrationNumber}
                onChange={(e) => patch('registrationNumber', e.target.value)}
              />
            </Field>
            <Field label="Accreditation Details (if applicable)" hint="Printed only when configured by your laboratory">
              <input
                className="input font-mono text-xs"
                disabled={!canManage}
                placeholder="Leave blank if unaccredited"
                value={draft.accreditationInfo}
                onChange={(e) => patch('accreditationInfo', e.target.value)}
              />
            </Field>
          </div>
        </div>
      )}

      {tab === 'reporting' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Report Header Title" hint="Displayed at top of PDF certificates">
                <input
                  className="input"
                  disabled={!canManage}
                  value={draft.reportHeader}
                  onChange={(e) => patch('reportHeader', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Report ID Prefix" hint="Prefix format identifier">
              <input
                className="input font-mono"
                disabled={!canManage}
                value={draft.reportIdPrefix}
                onChange={(e) => patch('reportIdPrefix', e.target.value)}
              />
            </Field>
          </div>

          <Field label="Report Footer Text">
            <input
              className="input"
              disabled={!canManage}
              value={draft.reportFooter}
              onChange={(e) => patch('reportFooter', e.target.value)}
            />
          </Field>

          <Field label="Report Disclaimer Note 1">
            <textarea
              className="input text-xs"
              rows={2}
              disabled={!canManage}
              placeholder="Leave blank to use neutral disclaimer citing your laboratory name."
              value={draft.reportDisclaimer1}
              onChange={(e) => patch('reportDisclaimer1', e.target.value)}
            />
          </Field>
          <Field label="Report Disclaimer Note 2">
            <textarea
              className="input text-xs"
              rows={2}
              disabled={!canManage}
              placeholder="Leave blank to use neutral reproduction disclaimer."
              value={draft.reportDisclaimer2}
              onChange={(e) => patch('reportDisclaimer2', e.target.value)}
            />
          </Field>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={draft.showSignatures}
                onChange={(e) => patch('showSignatures', e.target.checked)}
              />
              Display digital signatures on reports &amp; certificates
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={draft.showStamp}
                onChange={(e) => patch('showStamp', e.target.checked)}
              />
              Display official stamp on approved reports
            </label>
          </div>
        </div>
      )}

      {tab === 'config' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Default Units System">
              <select
                className="input"
                disabled={!canManage}
                value={draft.defaultUnitsSystem}
                onChange={(e) => patch('defaultUnitsSystem', e.target.value as UnitsSystem)}
              >
                {UNITS_SYSTEMS.map((u) => (
                  <option key={u} value={u}>
                    {u === 'SI' ? 'SI Metric (mm, g, kg/m³, kPa, MPa)' : 'Imperial / US Customary'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Preferred Date Format">
              <select
                className="input font-mono text-xs"
                disabled={!canManage}
                value={draft.dateFormat}
                onChange={(e) => patch('dateFormat', e.target.value as DateFormatOption)}
              >
                {DATE_FORMATS.map((df) => (
                  <option key={df} value={df}>
                    {df}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Default Result Decimal Places">
              <input
                type="number"
                min={0}
                max={6}
                className="input"
                disabled={!canManage}
                value={draft.decimalPlaces}
                onChange={(e) => patch('decimalPlaces', Math.max(0, Math.min(6, Number(e.target.value) || 0)))}
              />
            </Field>
          </div>

          <Field
            label="Applicable Test Standards & Methods"
            hint="Enter one standard per line or comma-separated (e.g. BS 1377-2, ASTM D1883, BS EN 12390-3)"
          >
            <textarea
              className="input font-mono text-xs"
              rows={3}
              disabled={!canManage}
              placeholder="BS 1377-2&#10;ASTM D1883&#10;BS EN 12390-3"
              value={standardsText}
              onChange={(e) => setStandardsText(e.target.value)}
            />
          </Field>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Enabled Test Modules ({draft.enabledModules.length === 0 ? 'All Modules Enabled' : `${draft.enabledModules.length} Selected`})
              </span>
              {canManage && draft.enabledModules.length > 0 && (
                <button
                  type="button"
                  className="text-xs text-brand-700 hover:underline"
                  onClick={() => patch('enabledModules', [])}
                >
                  Enable All Modules
                </button>
              )}
            </div>
            <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-3">
              {ALL_MODULE_OPTIONS.map((m) => (
                <label key={m.code} className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={draft.enabledModules.length === 0 || draft.enabledModules.includes(m.code)}
                    onChange={() => {
                      if (draft.enabledModules.length === 0) {
                        patch(
                          'enabledModules',
                          ALL_MODULE_OPTIONS.filter((x) => x.code !== m.code).map((x) => x.code)
                        )
                      } else {
                        toggleModule(m.code)
                      }
                    }}
                  />
                  <span className="truncate">{m.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <NewLabProfileModal
          onClose={() => setShowCreate(false)}
          onCreated={async (created) => {
            setShowCreate(false)
            setSelectedId(created.id)
            await reload()
            onProfileChanged?.()
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete Laboratory Profile"
          danger
          confirmLabel="Delete Profile"
          message={`Delete "${draft.name}" (${draft.code})? This only works for non-active profiles with no projects or users assigned.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </section>
  )
}

function NewLabProfileModal({
  onClose,
  onCreated
}: {
  onClose: () => void
  onCreated: (created: LaboratoryProfile) => Promise<void>
}) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [address, setAddress] = useState('')
  const [telephone, setTelephone] = useState('')
  const [email, setEmail] = useState('')
  const [activateImmediately, setActivateImmediately] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setErr(null)
    setBusy(true)
    try {
      const created = await call<LaboratoryProfile>('labProfiles:create', {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        country: country.trim(),
        address: address.trim(),
        telephone: telephone.trim(),
        email: email.trim(),
        reportHeader: name.trim().toUpperCase(),
        reportFooter: name.trim(),
        reportIdPrefix: code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'LAB',
        activateImmediately
      })
      toast('success', `Created laboratory profile "${created.name}"`)
      await onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New Independent Laboratory Profile"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={busy || !code.trim() || !name.trim()}>
            {busy ? 'Creating…' : 'Create Laboratory Profile'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Short Code">
            <input className="input font-mono" placeholder="e.g. APEX-01" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Laboratory Name">
              <input className="input" placeholder="e.g. Meridian Materials Testing Lab" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Country">
            <input className="input" value={country} onChange={(e) => setCountry(e.target.value)} />
          </Field>
          <Field label="Telephone">
            <input className="input" value={telephone} onChange={(e) => setTelephone(e.target.value)} />
          </Field>
        </div>
        <Field label="Email">
          <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Address">
          <textarea className="input" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={activateImmediately}
            onChange={(e) => setActivateImmediately(e.target.checked)}
          />
          Activate this laboratory profile immediately for reports and interface branding
        </label>
      </div>
    </Modal>
  )
}


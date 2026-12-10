import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, ipcMain, shell, dialog, BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { ReliabilityLogger } from './reliability/logger'
import type { StartupHealthReport } from './reliability/startupHealth'
import { ZodError, type ZodType } from 'zod'
import type { AppContext } from './context'
import type { IpcChannel } from '@shared/channels'
import type { IpcResult, SessionUser } from '@shared/types'
import type { PermissionKey } from '@shared/permissions'
import {
  loginSchema,
  setupSchema,
  changePasswordSchema,
  createUserSchema,
  updateUserSchema,
  setActiveSchema,
  resetPasswordSchema,
  setPermissionsSchema,
  userSignatureUpdateSchema,
  auditQuerySchema,
  settingsSchema,
  backupIdSchema,
  restoreSchema
} from '@shared/schemas'
import { AppError } from './services/errors'
import * as clients from './services/clients'
import * as projects from './services/projects'
import * as workflow from './services/workflow'
import * as syncSvc from './services/sync'
import * as sitedata from './services/sitedata'
import * as samples from './services/samples'
import * as attachments from './services/attachments'
import * as labTests from './services/labTests'
import * as fieldTests from './services/fieldTests'
import * as dcpExport from './services/dcpExport'
import * as sptExport from './services/sptExport'
import * as aggSgExport from './services/aggregateSgExport'
import * as aggShapeExport from './services/aggregateShapeExport'
import * as aggAivExport from './services/aggregateAivExport'
import * as aggTfvExport from './services/aggregateTfvExport'
import * as aggFaSieveExport from './services/aggregateFaSieveExport'
import * as aggPassing0063Export from './services/aggregatePassing0063Export'
import * as analysis from './services/analysis'
import * as engineeringAnalysis from './services/engineeringAnalysis'
import * as qa from './services/qa'
import * as reports from './services/reports'
import * as qmsCompliance from './services/qmsCompliance'
import * as qmsDocuments from './services/qmsDocuments'
import * as qmsEquipment from './services/qmsEquipment'
import * as qmsEvidence from './services/qmsEvidence'
import * as inventory from './services/inventory'
import * as environment from './services/environment'
import * as balanceVerification from './services/balanceVerification'
import * as equipVerification from './services/equipVerification'
import * as demoEnv from './services/demoEnvironment'
import * as labProfiles from './services/laboratoryProfiles'
import * as updaterSvc from './services/updater'
import {
  labProfileCreateSchema,
  labProfileIdSchema,
  labProfileUpdateSchema
} from '@shared/laboratoryProfile'
import { QMS_FILE_EXTENSIONS } from '@shared/qms'
import {
  equipVerifCreateSchema,
  equipVerifExportSchema,
  equipVerifGetSchema,
  equipVerifItemUpdateSchema,
  equipVerifListSchema,
  equipVerifMouldsListSchema,
  equipVerifSheetUpdateSchema,
  equipVerifSignOffSchema
} from '@shared/schemas-equipVerification'
import {
  balanceExportSchema,
  balanceReadingUpsertSchema,
  balanceSheetCreateSchema,
  balanceSheetGetSchema,
  balanceSheetSignOffSchema
} from '@shared/schemas-balance'
import {
  envExportSchema,
  envReadingBulkUpsertSchema,
  envReadingUpsertSchema,
  envSheetCreateSchema,
  envSheetGetSchema,
  envSheetSignOffSchema,
  envSheetUpdateMetaSchema
} from '@shared/schemas-environment'
import {
  inventoryAdjustStockSchema,
  inventoryArchiveSchema,
  inventoryCreateSchema,
  inventoryExportSchema,
  inventoryGetSchema,
  inventoryListSchema,
  inventoryMonthlyAuditBulkCheckSchema,
  inventoryMonthlyAuditCheckItemSchema,
  inventoryMonthlyAuditCompleteSchema,
  inventoryMonthlyAuditGetSchema,
  inventoryMonthlyAuditReopenSchema,
  inventoryMonthlyAuditStartSchema,
  inventorySyncQmsSchema,
  inventoryUpdateSchema
} from '@shared/schemas-inventory'
import {
  equipmentCalibrationCreateSchema,
  equipmentCreateSchema,
  equipmentIdSchema,
  equipmentIncidentCreateSchema,
  equipmentIncidentReviewSchema,
  equipmentListSchema,
  equipmentMaintenanceCreateSchema,
  equipmentUpdateSchema,
  equipmentVerificationCreateSchema,
  frameworkCreateSchema,
  frameworkUpdateSchema,
  labTestEquipmentSchema,
  qmsDashboardQuerySchema,
  qmsDocAckSchema,
  qmsDocCreateSchema,
  qmsDocIdSchema,
  qmsDocListSchema,
  qmsDocRevisionCreateSchema,
  qmsDocTransitionSchema,
  qmsEvidenceCreateSchema,
  qmsEvidenceLinkSchema,
  qmsEvidenceListSchema,
  qmsEvidenceUnlinkSchema,
  qmsEvidenceUpdateSchema,
  requirementAssessSchema,
  requirementCreateSchema,
  requirementListSchema,
  requirementUpdateSchema
} from '@shared/schemas-qms'
import { copyFileSync } from 'node:fs'
import {
  reportListSchema,
  reportGenerateSchema,
  reportIssueSchema,
  reportRevisionIdSchema
} from '@shared/schemas-reports'
import {
  qaQueueSchema,
  qaTargetSchema,
  qaStartReviewSchema,
  qaRequestCorrectionSchema,
  qaApproveSchema,
  qaReleaseSchema,
  qaReopenSchema
} from '@shared/schemas-qa'
import {
  createStandardEditionSchema,
  verifyStandardEditionSchema,
  specLimitListSchema,
  specLimitCreateSchema,
  specLimitDeleteSchema,
  projectAnalysisSchema,
  saveInterpretationSchema
} from '@shared/schemas-analysis'
import {
  analysisReportPayloadSchema,
  analysisWorkspaceQuerySchema,
  specSetListSchema,
  specSetCreateSchema,
  specSetUpdateSchema,
  specSetDeleteSchema,
  specSetCloneSchema,
  gradingEnvelopeUpsertSchema,
  gradingEnvelopeDeleteSchema,
  assessmentListSchema,
  assessmentGetSchema,
  assessmentSaveSchema,
  assessmentTransitionSchema
} from '@shared/schemas-engineeringAnalysis'
import {
  dcpExportXlsxSchema,
  dcpProjectSummarySchema,
  sptExportXlsxSchema,
  fieldStandardsQuerySchema,
  fieldListSchema,
  fieldIdSchema,
  fieldCreateSchema,
  fieldSaveMeasurementsSchema,
  fieldCalculateSchema,
  fieldSubmitSchema,
  fieldDeleteSchema
} from '@shared/schemas-field'
import {
  labStandardsQuerySchema,
  labListSchema,
  labIdSchema,
  labCreateSchema,
  labSaveMeasurementsSchema,
  labCalculateSchema,
  labSubmitSchema,
  labDeleteSchema
} from '@shared/schemas-lab'
import {
  aggSgExportXlsxSchema,
  aggShapeExportXlsxSchema,
  aggAivExportXlsxSchema,
  aggTfvExportXlsxSchema,
  aggFaSieveExportXlsxSchema,
  aggPassing0063ExportXlsxSchema
} from '@shared/schemas-aggregates'
import { ATTACHMENT_EXTENSIONS } from '@shared/projects'
import {
  clientSchema,
  clientUpdateSchema,
  clientActiveSchema,
  projectCreateSchema,
  projectUpdateSchema,
  projectArchiveSchema,
  projectListSchema,
  projectIdSchema,
  projectActivitySchema,
  locationSchema,
  locationUpdateSchema,
  boreholeSchema,
  boreholeUpdateSchema,
  idsInProjectSchema,
  attachmentListSchema,
  attachmentAddSchema,
  attachmentRemoveSchema,
  attachmentOpenSchema,
  sampleSchema,
  sampleUpdateSchema,
  sampleStatusSchema,
  sampleListSchema
} from '@shared/schemas-projects'
import {
  workflowGetSchema,
  workflowSetupUpdateSchema,
  activityCreateSchema,
  activityUpdateSchema,
  activityDeleteSchema,
  activityReorderSchema,
  activityTransitionSchema,
  activityDependencyAddSchema,
  activityDependencyRemoveSchema,
  activityAttachSchema,
  sampleGenerateLabActivitiesSchema,
  syncStatusSchema,
  syncExportBatchSchema,
  syncAckBatchSchema
} from '@shared/schemas-workflow'
import * as auth from './services/auth'
import * as users from './services/users'
import * as auditSvc from './services/audit'
import * as settings from './services/settings'
import * as backups from './services/backup'
import { runSystemDiagnostics } from './services/diagnostics'
import { getDashboard } from './services/dashboard'
import { requirePermission } from './services/permissions'
import { z } from 'zod'

interface Def<I, O> {
  schema?: ZodType<I>
  /** All listed permissions are required. Omit for any signed-in user. */
  permission?: PermissionKey | PermissionKey[]
  /** No session required (login/setup only). */
  open?: boolean
  run: (c: { ctx: AppContext; user: SessionUser; token: string | undefined; event: IpcMainInvokeEvent }, input: I) => O | Promise<O>
}

// webContents id -> raw session token. The renderer never sees the token.
const tokens = new Map<number, string>()
const boundCleanup = new Set<number>()
function setSenderToken(sender: IpcMainInvokeEvent['sender'], token: string): void {
  tokens.set(sender.id, token)
  if (!boundCleanup.has(sender.id)) {
    boundCleanup.add(sender.id)
    sender.once('destroyed', () => {
      tokens.delete(sender.id)
      boundCleanup.delete(sender.id)
    })
  }
}

function trustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  if (process.env['ELECTRON_RENDERER_URL']) return url.startsWith(process.env['ELECTRON_RENDERER_URL'])
  return url.startsWith('file://')
}

function toError(e: unknown): IpcResult<never> {
  if (e instanceof AppError) return { ok: false, error: { code: e.code, message: e.message } }
  if (e instanceof ZodError)
    return { ok: false, error: { code: 'VALIDATION', message: e.issues.map((i) => i.message).join('; ') } }
  console.error('[ipc] unexpected error', e)
  return { ok: false, error: { code: 'INTERNAL', message: 'An unexpected error occurred. See application log.' } }
}

export function registerIpc(
  ctx: AppContext,
  updater?: updaterSvc.UpdateManager,
  reliability?: { logger: ReliabilityLogger; getStartupReport: () => StartupHealthReport | null }
): void {
  const define = <I, O>(channel: IpcChannel, def: Def<I, O>) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, raw): Promise<IpcResult<O>> => {
      try {
        if (!trustedSender(event)) throw new AppError('FORBIDDEN', 'Untrusted sender')
        const input = (def.schema ? def.schema.parse(raw) : undefined) as I
        const token = tokens.get(event.sender.id)
        let user = null as unknown as SessionUser
        if (!def.open) {
          user = auth.validateSession(ctx.db, token, settings.getSettings(ctx.db).sessionTimeoutMinutes)
          if (def.permission) requirePermission(user, def.permission)
        }
        return { ok: true, data: await def.run({ ctx, user, token, event }, input) }
      } catch (e) {
        return toError(e)
      }
    })
  }

  define('auth:needsSetup', { open: true, run: ({ ctx }) => auth.needsSetup(ctx.db) })
  define('auth:setup', {
    open: true,
    schema: setupSchema,
    run: async ({ ctx, event }, input) => {
      const user = await auth.setupFirstDirector(ctx.db, input)
      const { token } = await auth.login(ctx.db, { username: input.username, password: input.password })
      setSenderToken(event.sender, token)
      return user
    }
  })
  define('auth:login', {
    open: true,
    schema: loginSchema,
    run: async ({ ctx, event }, input) => {
      const { token, user } = await auth.login(ctx.db, input)
      setSenderToken(event.sender, token)
      return user
    }
  })
  define('auth:logout', {
    open: true,
    run: ({ ctx, event }) => {
      auth.logout(ctx.db, tokens.get(event.sender.id))
      tokens.delete(event.sender.id)
    }
  })
  define('auth:session', { run: ({ user }) => user })
  define('auth:changePassword', {
    schema: changePasswordSchema,
    run: ({ ctx, user }, input) => auth.changeOwnPassword(ctx.db, user, input)
  })

  define('dashboard:get', { run: ({ ctx, user }) => getDashboard(ctx, user) })

  define('users:list', { permission: 'users.manage', run: ({ ctx }) => users.listUsers(ctx.db) })
  define('users:create', {
    permission: 'users.manage',
    schema: createUserSchema,
    run: ({ ctx, user }, i) => users.createUser(ctx.db, user, i)
  })
  define('users:update', {
    permission: 'users.manage',
    schema: updateUserSchema,
    run: ({ ctx, user }, i) => users.updateUser(ctx.db, user, i)
  })
  define('users:setActive', {
    permission: 'users.manage',
    schema: setActiveSchema,
    run: ({ ctx, user }, i) => users.setUserActive(ctx.db, user, i)
  })
  define('users:resetPassword', {
    permission: 'users.manage',
    schema: resetPasswordSchema,
    run: ({ ctx, user }, i) => users.resetUserPassword(ctx.db, user, i)
  })
  define('users:setPermissions', {
    permission: 'users.manage',
    schema: setPermissionsSchema,
    run: ({ ctx, user }, i) => users.setUserPermissions(ctx.db, user, i)
  })
  define('users:getMySignature', {
    run: ({ ctx, user }) => users.getUserSignature(ctx.db, user.id)
  })
  define('users:updateMySignature', {
    schema: userSignatureUpdateSchema,
    run: ({ ctx, user }, i) => users.updateUserSignature(ctx.db, user, user.id, i)
  })
  define('users:updateSignature', {
    permission: 'users.manage',
    schema: userSignatureUpdateSchema,
    run: ({ ctx, user }, i) => users.updateUserSignature(ctx.db, user, i.userId ?? user.id, i)
  })

  define('audit:list', {
    permission: 'audit.view',
    schema: auditQuerySchema,
    run: ({ ctx }, i) => auditSvc.listAudit(ctx.db, i)
  })
  define('audit:verify', { permission: 'audit.view', run: ({ ctx }) => auditSvc.verifyAuditChain(ctx.db) })

  define('settings:get', { run: ({ ctx }) => settings.getSettings(ctx.db) })
  define('settings:update', {
    permission: 'settings.manage',
    schema: settingsSchema,
    run: ({ ctx, user }, i) => {
      const updated = settings.updateSettings(ctx.db, user, i)
      updater?.applySettings()
      return updated
    }
  })

  define('app:envInfo', {
    open: true,
    run: ({ ctx }) => ({
      productName: 'MyLab – Laboratory Management System',
      shortProductName: 'MyLab',
      appVersion: app.getVersion(),
      isDemoMode: ctx.isDemoMode,
      storageMode: ctx.storageMode,
      dataDir: ctx.dataDir
    })
  })
  define('labProfiles:getPublicIdentity', {
    open: true,
    run: ({ ctx }) => labProfiles.getPublicLaboratoryIdentity(ctx.db)
  })
  define('labProfiles:list', {
    run: ({ ctx }) => labProfiles.listLaboratoryProfiles(ctx.db)
  })
  define('labProfiles:getActive', {
    run: ({ ctx }) => labProfiles.getActiveLaboratoryProfile(ctx.db)
  })
  define('labProfiles:create', {
    permission: 'settings.manage',
    schema: labProfileCreateSchema,
    run: ({ ctx, user }, i) => labProfiles.createLaboratoryProfile(ctx.db, user, i)
  })
  define('labProfiles:update', {
    permission: 'settings.manage',
    schema: labProfileUpdateSchema,
    run: ({ ctx, user }, i) => labProfiles.updateLaboratoryProfile(ctx.db, user, i)
  })
  define('labProfiles:setActive', {
    permission: 'settings.manage',
    schema: labProfileIdSchema,
    run: ({ ctx, user }, i) => labProfiles.setActiveLaboratoryProfile(ctx.db, user, i.id)
  })
  define('labProfiles:delete', {
    permission: 'settings.manage',
    schema: labProfileIdSchema,
    run: ({ ctx, user }, i) => labProfiles.deleteLaboratoryProfile(ctx.db, user, i.id)
  })

  define('backup:list', { permission: 'backups.manage', run: ({ ctx }) => backups.listBackups(ctx.db) })
  define('backup:create', {
    permission: 'backups.manage',
    run: ({ ctx, user }) => backups.createBackup(ctx, 'MANUAL', user)
  })
  define('backup:verify', {
    permission: 'backups.manage',
    schema: backupIdSchema,
    run: ({ ctx }, i) => backups.verifyBackup(ctx, i.id)
  })
  define('backup:restore', {
    permission: 'backups.manage',
    schema: restoreSchema,
    run: async ({ ctx, user, event }, i) => {
      await backups.restoreBackup(ctx, user, i.id)
      // Sessions live in the replaced database; force a fresh sign-in.
      tokens.delete(event.sender.id)
    }
  })
  define('backup:revealFolder', {
    permission: 'backups.manage',
    schema: z.undefined(),
    run: async ({ ctx }) => {
      await shell.openPath(ctx.backupDir)
    }
  })
  define('backup:export', {
    permission: 'backups.manage',
    schema: backupIdSchema,
    run: async ({ ctx, user, event }, i) => {
      const rec = backups.listBackups(ctx.db).find((b) => b.id === i.id)
      const defaultName = rec?.fileName ?? 'mylab-backup.sqlite'
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.SaveDialogOptions = {
        title: 'Export Heartland Backup',
        defaultPath: defaultName,
        filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { exported: false }
      const exported = backups.exportBackupFile(ctx, user, i.id, res.filePath)
      return { exported: true, path: exported.path }
    }
  })
  define('backup:importRestore', {
    permission: 'backups.manage',
    schema: z.undefined(),
    run: async ({ ctx, user, event }) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.OpenDialogOptions = {
        title: 'Select Heartland Backup to Restore',
        properties: ['openFile'],
        filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
      }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      if (res.canceled || res.filePaths.length === 0) return { restored: false }
      await backups.importAndRestoreBackup(ctx, user, res.filePaths[0])
      tokens.delete(event.sender.id)
      return { restored: true }
    }
  })
  define('system:diagnostics', {
    permission: 'backups.manage',
    schema: z.undefined(),
    run: ({ ctx }) => runSystemDiagnostics(ctx, app.getVersion())
  })

  /* ----------------------------- Phase 2: project management ----------------------------- */
  define('clients:list', { permission: undefined, run: ({ ctx }) => clients.listClients(ctx.db) })
  define('clients:create', { permission: 'clients.manage', schema: clientSchema, run: ({ ctx, user }, i) => clients.createClient(ctx.db, user, i) })
  define('clients:update', { permission: 'clients.manage', schema: clientUpdateSchema, run: ({ ctx, user }, i) => clients.updateClient(ctx.db, user, i) })
  define('clients:setActive', { permission: 'clients.manage', schema: clientActiveSchema, run: ({ ctx, user }, i) => clients.setClientActive(ctx.db, user, i) })

  // Project-level access (assignment scoping, archived state) is enforced inside the services.
  define('projects:list', { schema: projectListSchema, run: ({ ctx, user }, i) => projects.listProjects(ctx.db, user, i) })
  define('projects:get', { schema: projectIdSchema, run: ({ ctx, user }, i) => projects.getProject(ctx.db, user, i.id) })
  define('projects:create', { permission: 'projects.create', schema: projectCreateSchema, run: ({ ctx, user }, i) => projects.createProject(ctx.db, user, i) })
  define('projects:update', { permission: 'projects.edit', schema: projectUpdateSchema, run: ({ ctx, user }, i) => projects.updateProject(ctx.db, user, i) })
  define('projects:setArchived', { permission: 'projects.edit', schema: projectArchiveSchema, run: ({ ctx, user }, i) => projects.setProjectArchived(ctx.db, user, i) })
  define('projects:assignableUsers', { run: ({ ctx }) => projects.assignableUsers(ctx.db) })
  define('projects:activity', { schema: projectActivitySchema, run: ({ ctx, user }, i) => projects.projectActivity(ctx.db, user, i) })

  /* ----------------------------- Project-centric Workflow & Offline Sync ----------------------------- */
  define('workflow:get', { schema: workflowGetSchema, run: ({ ctx, user }, i) => workflow.getProjectWorkflow(ctx.db, user, i.projectId) })
  define('workflow:updateSetup', { schema: workflowSetupUpdateSchema, run: ({ ctx, user }, i) => workflow.updateProjectSetup(ctx.db, user, i) })
  define('workflow:activity:create', { schema: activityCreateSchema, run: ({ ctx, user }, i) => workflow.createActivity(ctx.db, user, i) })
  define('workflow:activity:update', { schema: activityUpdateSchema, run: ({ ctx, user }, i) => workflow.updateActivity(ctx.db, user, i) })
  define('workflow:activity:delete', { schema: activityDeleteSchema, run: ({ ctx, user }, i) => workflow.deleteActivity(ctx.db, user, i) })
  define('workflow:activity:reorder', { schema: activityReorderSchema, run: ({ ctx, user }, i) => workflow.reorderActivities(ctx.db, user, i) })
  define('workflow:activity:transition', { schema: activityTransitionSchema, run: ({ ctx, user }, i) => workflow.transitionActivity(ctx.db, user, i) })
  define('workflow:dependency:add', { schema: activityDependencyAddSchema, run: ({ ctx, user }, i) => workflow.addActivityDependency(ctx.db, user, i) })
  define('workflow:dependency:remove', { schema: activityDependencyRemoveSchema, run: ({ ctx, user }, i) => workflow.removeActivityDependency(ctx.db, user, i.id) })
  define('workflow:activity:attach', { schema: activityAttachSchema, run: ({ ctx, user }, i) => workflow.attachToActivity(ctx.db, user, i) })
  define('workflow:sample:generateLabActivities', {
    schema: sampleGenerateLabActivitiesSchema,
    run: ({ ctx, user }, i) => workflow.generateLabActivitiesForSample(ctx.db, user, i)
  })
  define('sync:status', { schema: syncStatusSchema, run: ({ ctx, user }, i) => syncSvc.getSyncStatus(ctx.db, user, i.projectId ?? null) })
  define('sync:list', { schema: syncStatusSchema, run: ({ ctx, user }, i) => syncSvc.listSyncOutbox(ctx.db, user, i.projectId ?? null) })
  define('sync:exportBatch', { schema: syncExportBatchSchema, run: ({ ctx, user }, i) => syncSvc.exportPendingSyncBatch(ctx.db, user, i.projectId ?? null) })
  define('sync:ackBatch', { schema: syncAckBatchSchema, run: ({ ctx, user }, i) => syncSvc.acknowledgeSyncBatch(ctx.db, user, i) })

  define('locations:list', { schema: attachmentListSchema, run: ({ ctx, user }, i) => sitedata.listLocations(ctx.db, user, i) })
  define('locations:create', { schema: locationSchema, run: ({ ctx, user }, i) => sitedata.createLocation(ctx.db, user, i) })
  define('locations:update', { schema: locationUpdateSchema, run: ({ ctx, user }, i) => sitedata.updateLocation(ctx.db, user, i) })
  define('locations:delete', { schema: idsInProjectSchema, run: ({ ctx, user }, i) => sitedata.deleteLocation(ctx.db, user, i) })
  define('boreholes:list', { schema: attachmentListSchema, run: ({ ctx, user }, i) => sitedata.listBoreholes(ctx.db, user, i) })
  define('boreholes:create', { schema: boreholeSchema, run: ({ ctx, user }, i) => sitedata.createBorehole(ctx.db, user, i) })
  define('boreholes:update', { schema: boreholeUpdateSchema, run: ({ ctx, user }, i) => sitedata.updateBorehole(ctx.db, user, i) })
  define('boreholes:delete', { schema: idsInProjectSchema, run: ({ ctx, user }, i) => sitedata.deleteBorehole(ctx.db, user, i) })

  define('samples:list', { schema: sampleListSchema, run: ({ ctx, user }, i) => samples.listSamples(ctx.db, user, i) })
  define('samples:create', { schema: sampleSchema, run: ({ ctx, user }, i) => samples.createSample(ctx.db, user, i) })
  define('samples:update', { schema: sampleUpdateSchema, run: ({ ctx, user }, i) => samples.updateSample(ctx.db, user, i) })
  define('samples:setStatus', { schema: sampleStatusSchema, run: ({ ctx, user }, i) => samples.setSampleStatus(ctx.db, user, i) })

  define('attachments:list', { schema: attachmentListSchema, run: ({ ctx, user }, i) => attachments.listAttachments(ctx.db, user, i) })
  define('attachments:add', {
    schema: attachmentAddSchema,
    run: async ({ ctx, user, event }, i) => {
      requirePermission(user, 'attachments.upload')
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.OpenDialogOptions = {
        title: 'Select files to attach',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Documents and images', extensions: ATTACHMENT_EXTENSIONS.map((e) => e.slice(1)) }]
      }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      const added = []
      for (const p of res.canceled ? [] : res.filePaths) added.push(await attachments.addAttachment(ctx, user, i, p))
      return added
    }
  })
  define('attachments:remove', { schema: attachmentRemoveSchema, run: ({ ctx, user }, i) => attachments.removeAttachment(ctx.db, user, i) })
  define('attachments:open', {
    schema: attachmentOpenSchema,
    run: async ({ ctx, user }, i) => {
      const f = await attachments.resolveAttachmentFile(ctx, user, i.id)
      const err = await shell.openPath(f.path)
      if (err) throw new AppError('INTERNAL', `Could not open file: ${err}`)
    }
  })

  /* ----------------------------- Phase 3: laboratory testing ----------------------------- */
  define('lab:standards', { schema: labStandardsQuerySchema, run: ({ ctx }, i) => labTests.listStandards(ctx.db, i) })
  define('lab:list', { schema: labListSchema, run: ({ ctx, user }, i) => labTests.listLabTests(ctx.db, user, i) })
  define('lab:get', { schema: labIdSchema, run: ({ ctx, user }, i) => labTests.getLabTest(ctx.db, user, i.id) })
  define('lab:create', { schema: labCreateSchema, run: ({ ctx, user }, i) => labTests.createLabTest(ctx.db, user, i) })
  define('lab:saveMeasurements', {
    schema: labSaveMeasurementsSchema,
    run: ({ ctx, user }, i) => labTests.saveLabMeasurements(ctx.db, user, i)
  })
  define('lab:calculate', { schema: labCalculateSchema, run: ({ ctx, user }, i) => labTests.calculateLabTest(ctx.db, user, i) })
  define('lab:submit', { schema: labSubmitSchema, run: ({ ctx, user }, i) => labTests.submitLabTest(ctx.db, user, i) })
  define('lab:delete', { schema: labDeleteSchema, run: ({ ctx, user }, i) => labTests.deleteLabTest(ctx.db, user, i) })
  define('lab:exportAggSgXlsx', {
    schema: aggSgExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const codeRow = i.id
        ? (ctx.db.prepare('SELECT test_type_code FROM laboratory_tests WHERE id = ?').get(i.id) as
            | { test_type_code: string }
            | undefined)
        : undefined
      const isFine = codeRow?.test_type_code === 'FA_SPECIFIC_GRAVITY'
      const opts: Electron.SaveDialogOptions = {
        title: isFine
          ? 'Export HEL/TF/3-B Fine Aggregate Specific Gravity & Water Absorption (.xlsx)'
          : 'Export HEL/TF/2-B Specific Gravity & Water Absorption (.xlsx)',
        defaultPath: isFine ? `HEL-TF-3-B-FA-SG-WA-${suffix}.xlsx` : `HEL-TF-2-B-SG-WA-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggSgExport.exportAggSgXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:exportAggShapeXlsx', {
    schema: aggShapeExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/2-E Flakiness & Elongation Workbook (.xlsx)',
        defaultPath: `HEL-TF-2-E-FI-EI-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggShapeExport.exportAggShapeXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:exportAggAivXlsx', {
    schema: aggAivExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/2-G A.I.V. Workbook (.xlsx)',
        defaultPath: `HEL-TF-2-G-AIV-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggAivExport.exportAggAivXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:exportAggTfvXlsx', {
    schema: aggTfvExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/2-F 10% Fines Value Workbook (.xlsx)',
        defaultPath: `HEL-TF-2-F-TFV-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggTfvExport.exportAggTfvXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:exportAggFaSieveXlsx', {
    schema: aggFaSieveExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/3-A Fine Aggregate Sieve Workbook (.xlsx)',
        defaultPath: `HEL-TF-3-A-FA-Sieve-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggFaSieveExport.exportAggFaSieveXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:exportAggPassing0063Xlsx', {
    schema: aggPassing0063ExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/3-D Passing 0.063 mm Sieve Workbook (.xlsx)',
        defaultPath: `HEL-TF-3-D-Passing-0.063-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = aggPassing0063Export.exportAggPassing0063Xlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('lab:previewCubeCertificatePdf', {
    schema: labIdSchema,
    run: ({ ctx, user }, i) => reports.previewCubeCertificatePdf(ctx.db, user, i.id)
  })
  define('lab:exportCubeCertificatePdf', {
    schema: labIdSchema,
    run: async ({ ctx, user, event }, i) => {
      const { fileName, buffer } = await reports.renderCubeCertificateBuffer(ctx.db, user, i.id)
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.SaveDialogOptions = {
        title: 'Save Concrete Cube Test Certificate (.pdf)',
        defaultPath: fileName,
        filters: [{ name: 'PDF Certificate', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      writeFileSync(res.filePath, buffer)
      return { saved: true, path: res.filePath }
    }
  })

  /* ----------------------------- Phase 4: field investigations ----------------------------- */
  define('field:standards', { schema: fieldStandardsQuerySchema, run: ({ ctx }, i) => fieldTests.listFieldStandards(ctx.db, i) })
  define('field:list', { schema: fieldListSchema, run: ({ ctx, user }, i) => fieldTests.listFieldTests(ctx.db, user, i) })
  define('field:get', { schema: fieldIdSchema, run: ({ ctx, user }, i) => fieldTests.getFieldTest(ctx.db, user, i.id) })
  define('field:create', { schema: fieldCreateSchema, run: ({ ctx, user }, i) => fieldTests.createFieldTest(ctx.db, user, i) })
  define('field:saveMeasurements', {
    schema: fieldSaveMeasurementsSchema,
    run: ({ ctx, user }, i) => fieldTests.saveFieldMeasurements(ctx.db, user, i)
  })
  define('field:calculate', { schema: fieldCalculateSchema, run: ({ ctx, user }, i) => fieldTests.calculateFieldTest(ctx.db, user, i) })
  define('field:submit', { schema: fieldSubmitSchema, run: ({ ctx, user }, i) => fieldTests.submitFieldTest(ctx.db, user, i) })
  define('field:delete', { schema: fieldDeleteSchema, run: ({ ctx, user }, i) => fieldTests.deleteFieldTest(ctx.db, user, i) })
  define('field:previewFdtCertificatePdf', {
    schema: fieldIdSchema,
    run: ({ ctx, user }, i) => reports.previewFdtCertificatePdf(ctx.db, user, i.id)
  })
  define('field:exportFdtCertificatePdf', {
    schema: fieldIdSchema,
    run: async ({ ctx, user, event }, i) => {
      const { fileName, buffer } = await reports.renderFdtCertificateBuffer(ctx.db, user, i.id)
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.SaveDialogOptions = {
        title: 'Save Field Density Test (FDT) Certificate (.pdf)',
        defaultPath: fileName,
        filters: [{ name: 'PDF Certificate', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      writeFileSync(res.filePath, buffer)
      return { saved: true, path: res.filePath }
    }
  })
  define('field:dcpProjectSummary', {
    schema: dcpProjectSummarySchema,
    run: ({ ctx, user }, i) => dcpExport.getDcpProjectSummary(ctx.db, user, i.projectId)
  })
  define('field:exportDcpXlsx', {
    schema: dcpExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/TF/FLD-DCP/03 DCP Workbook (.xlsx)',
        defaultPath: `HEL-TF-FLD-DCP-03-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = dcpExport.exportDcpXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('field:exportSptXlsx', {
    schema: sptExportXlsxSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.id ? `test-${i.id}` : `project-${i.projectId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HLE/TF/FD/06 SPT Workbook (.xlsx)',
        defaultPath: `HLE-TF-FD-06-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = sptExport.exportSptXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })

  /* ----------------------------- Phase 5: standards & analysis ----------------------------- */
  define('standards:listAll', { run: ({ ctx }) => analysis.listAllStandards(ctx.db) })
  define('standards:createEdition', {
    schema: createStandardEditionSchema,
    run: ({ ctx, user }, i) => analysis.createStandardEdition(ctx.db, user, i)
  })
  define('standards:setVerification', {
    schema: verifyStandardEditionSchema,
    run: ({ ctx, user }, i) => analysis.setStandardVerification(ctx.db, user, i)
  })
  define('specs:list', { schema: specLimitListSchema, run: ({ ctx, user }, i) => analysis.listSpecLimits(ctx.db, user, i) })
  define('specs:create', { schema: specLimitCreateSchema, run: ({ ctx, user }, i) => analysis.createSpecLimit(ctx.db, user, i) })
  define('specs:delete', { schema: specLimitDeleteSchema, run: ({ ctx, user }, i) => analysis.deleteSpecLimit(ctx.db, user, i) })
  define('analysis:projectSummary', {
    schema: projectAnalysisSchema,
    run: ({ ctx, user }, i) => analysis.getProjectAnalysis(ctx.db, user, i.projectId, { approvedOnly: i.approvedOnly })
  })
  define('analysis:saveInterpretation', {
    schema: saveInterpretationSchema,
    run: ({ ctx, user }, i) => analysis.saveInterpretation(ctx.db, user, i)
  })
  define('analysis:workspace', {
    schema: analysisWorkspaceQuerySchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.getEngineeringAnalysisWorkspace(ctx.db, user, i)
  })
  define('analysis:specSets:list', {
    schema: specSetListSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.listSpecSets(ctx.db, user, i)
  })
  define('analysis:specSets:create', {
    schema: specSetCreateSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.createSpecSet(ctx.db, user, i)
  })
  define('analysis:specSets:update', {
    schema: specSetUpdateSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.updateSpecSet(ctx.db, user, i)
  })
  define('analysis:specSets:delete', {
    schema: specSetDeleteSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.deleteSpecSet(ctx.db, user, i)
  })
  define('analysis:specSets:clone', {
    schema: specSetCloneSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.cloneSpecSet(ctx.db, user, i)
  })
  define('analysis:gradingEnvelope:upsert', {
    schema: gradingEnvelopeUpsertSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.upsertGradingEnvelopePoint(ctx.db, user, i)
  })
  define('analysis:gradingEnvelope:delete', {
    schema: gradingEnvelopeDeleteSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.deleteGradingEnvelopePoint(ctx.db, user, i)
  })
  define('analysis:assessments:list', {
    schema: assessmentListSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.listAssessments(ctx.db, user, i)
  })
  define('analysis:assessments:get', {
    schema: assessmentGetSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.getAssessment(ctx.db, user, i)
  })
  define('analysis:assessments:save', {
    schema: assessmentSaveSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.saveAssessment(ctx.db, user, i)
  })
  define('analysis:assessments:transition', {
    schema: assessmentTransitionSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.transitionAssessment(ctx.db, user, i)
  })
  define('analysis:reportPayload', {
    schema: analysisReportPayloadSchema,
    run: ({ ctx, user }, i) => engineeringAnalysis.getEngineeringAnalysisReportData(ctx.db, user, i)
  })

  /* ----------------------------- Phase 6: quality assurance ----------------------------- */
  define('qa:queue', { schema: qaQueueSchema, run: ({ ctx, user }, i) => qa.listQaQueue(ctx.db, user, i) })
  define('qa:history', { schema: qaTargetSchema, run: ({ ctx, user }, i) => qa.getApprovalHistory(ctx.db, user, i) })
  define('qa:startReview', { schema: qaStartReviewSchema, run: ({ ctx, user }, i) => qa.startReview(ctx.db, user, i) })
  define('qa:requestCorrection', {
    schema: qaRequestCorrectionSchema,
    run: ({ ctx, user }, i) => qa.requestCorrection(ctx.db, user, i)
  })
  define('qa:approve', { schema: qaApproveSchema, run: ({ ctx, user }, i) => qa.approveTest(ctx.db, user, i) })
  define('qa:release', { schema: qaReleaseSchema, run: ({ ctx, user }, i) => qa.releaseTest(ctx.db, user, i) })
  define('qa:reopen', { schema: qaReopenSchema, run: ({ ctx, user }, i) => qa.reopenTest(ctx.db, user, i) })

  /* ----------------------------- Phase 7: report generation ----------------------------- */
  define('reports:list', { schema: reportListSchema, run: ({ ctx, user }, i) => reports.listReports(ctx.db, user, i) })
  define('reports:generate', {
    schema: reportGenerateSchema,
    run: ({ ctx, user }, i) => reports.generateReport(ctx, user, i)
  })
  define('reports:issue', {
    schema: reportIssueSchema,
    run: ({ ctx, user }, i) => reports.issueReportRevision(ctx, user, i)
  })
  define('reports:preview', {
    schema: reportRevisionIdSchema,
    run: ({ ctx, user }, i) => reports.getReportPreviewBase64(ctx, user, i.revisionId)
  })
  define('reports:open', {
    schema: reportRevisionIdSchema,
    run: async ({ ctx, user }, i) => {
      const f = reports.resolveReportFile(ctx, user, i.revisionId)
      const err = await shell.openPath(f.path)
      if (err) throw new AppError('INTERNAL', `Could not open report: ${err}`)
    }
  })
  define('reports:saveAs', {
    schema: reportRevisionIdSchema,
    run: async ({ ctx, user, event }, i) => {
      const f = reports.resolveReportFile(ctx, user, i.revisionId)
      const win = BrowserWindow.fromWebContents(event.sender)
      const opts: Electron.SaveDialogOptions = {
        title: 'Save PDF report',
        defaultPath: f.fileName,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      copyFileSync(f.path, res.filePath)
      return { saved: true, path: res.filePath }
    }
  })

  /* ----------------------------- QMS & Compliance (Phase 1) ----------------------------- */
  const pickQmsFile = async (event: IpcMainInvokeEvent, title: string): Promise<string | undefined> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const opts: Electron.OpenDialogOptions = {
      title,
      properties: ['openFile'],
      filters: [{ name: 'Controlled documents, certificates & images', extensions: QMS_FILE_EXTENSIONS.map((e) => e.slice(1)) }]
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled ? undefined : res.filePaths[0]
  }

  define('qms:dashboard', {
    permission: 'qms.view',
    schema: qmsDashboardQuerySchema,
    run: ({ ctx, user }, i) => qmsCompliance.getQmsDashboard(ctx.db, user, i)
  })
  define('qms:frameworks:list', {
    permission: 'qms.view',
    run: ({ ctx }) => qmsCompliance.listFrameworks(ctx.db)
  })
  define('qms:frameworks:create', {
    permission: 'qms.frameworks.manage',
    schema: frameworkCreateSchema,
    run: ({ ctx, user }, i) => qmsCompliance.createFramework(ctx.db, user, i)
  })
  define('qms:frameworks:update', {
    permission: 'qms.frameworks.manage',
    schema: frameworkUpdateSchema,
    run: ({ ctx, user }, i) => qmsCompliance.updateFramework(ctx.db, user, i)
  })
  define('qms:requirements:list', {
    permission: 'qms.view',
    schema: requirementListSchema,
    run: ({ ctx }, i) => qmsCompliance.listRequirements(ctx.db, i)
  })
  define('qms:requirements:create', {
    permission: 'qms.frameworks.manage',
    schema: requirementCreateSchema,
    run: ({ ctx, user }, i) => qmsCompliance.createRequirement(ctx.db, user, i)
  })
  define('qms:requirements:update', {
    permission: 'qms.frameworks.manage',
    schema: requirementUpdateSchema,
    run: ({ ctx, user }, i) => qmsCompliance.updateRequirement(ctx.db, user, i)
  })
  define('qms:requirements:assess', {
    permission: 'qms.assess',
    schema: requirementAssessSchema,
    run: ({ ctx, user }, i) => qmsCompliance.assessRequirement(ctx.db, user, i)
  })

  define('qms:documents:list', {
    permission: 'qms.view',
    schema: qmsDocListSchema,
    run: ({ ctx, user }, i) => qmsDocuments.listQmsDocuments(ctx.db, user, i)
  })
  define('qms:documents:get', {
    permission: 'qms.view',
    schema: qmsDocIdSchema,
    run: ({ ctx, user }, i) => qmsDocuments.getQmsDocument(ctx.db, user, i.id)
  })
  define('qms:documents:create', {
    permission: 'qms.documents.manage',
    schema: qmsDocCreateSchema,
    run: ({ ctx, user }, i) => qmsDocuments.createQmsDocument(ctx.db, user, i)
  })
  define('qms:documents:createRevision', {
    permission: 'qms.documents.manage',
    schema: qmsDocRevisionCreateSchema,
    run: ({ ctx, user }, i) => qmsDocuments.createQmsDocumentRevision(ctx.db, user, i)
  })
  define('qms:documents:transition', {
    permission: 'qms.documents.manage',
    schema: qmsDocTransitionSchema,
    run: ({ ctx, user }, i) => qmsDocuments.transitionQmsDocumentRevision(ctx.db, user, i)
  })
  define('qms:documents:attachFile', {
    permission: 'qms.documents.manage',
    schema: qmsDocIdSchema,
    run: async ({ ctx, user, event }, i) => {
      const p = await pickQmsFile(event, 'Select controlled document file')
      if (!p) return null
      return qmsDocuments.attachFileToQmsRevision(ctx, user, i.id, p)
    }
  })
  define('qms:documents:openFile', {
    permission: 'qms.view',
    schema: qmsDocIdSchema,
    run: async ({ ctx }, i) => {
      const f = await qmsDocuments.openQmsRevisionFile(ctx, i.id)
      const err = await shell.openPath(f.path)
      if (err) throw new AppError('INTERNAL', `Could not open document file: ${err}`)
    }
  })
  define('qms:documents:previewFile', {
    permission: 'qms.view',
    schema: qmsDocIdSchema,
    run: ({ ctx }, i) => qmsDocuments.previewQmsRevisionPdf(ctx, i.id)
  })
  define('qms:documents:acknowledge', {
    permission: 'qms.view',
    schema: qmsDocAckSchema,
    run: ({ ctx, user }, i) => qmsDocuments.acknowledgeQmsRevision(ctx.db, user, i)
  })

  define('qms:equipment:list', {
    permission: 'qms.view',
    schema: equipmentListSchema,
    run: ({ ctx }, i) => qmsEquipment.listEquipment(ctx.db, i)
  })
  define('qms:equipment:get', {
    permission: 'qms.view',
    schema: equipmentIdSchema,
    run: ({ ctx }, i) => qmsEquipment.getEquipment(ctx.db, i.id)
  })
  define('qms:equipment:create', {
    permission: 'qms.equipment.manage',
    schema: equipmentCreateSchema,
    run: ({ ctx, user }, i) => qmsEquipment.createEquipment(ctx.db, user, i)
  })
  define('qms:equipment:update', {
    permission: 'qms.equipment.manage',
    schema: equipmentUpdateSchema,
    run: ({ ctx, user }, i) => qmsEquipment.updateEquipment(ctx.db, user, i)
  })
  define('qms:equipment:addCalibration', {
    permission: 'qms.equipment.manage',
    schema: equipmentCalibrationCreateSchema,
    run: async ({ ctx, user, event }, i) => {
      const p = i.attachFile ? await pickQmsFile(event, 'Select calibration certificate') : undefined
      return qmsEquipment.addEquipmentCalibration(ctx, user, i, p)
    }
  })
  define('qms:equipment:openCalibrationCert', {
    permission: 'qms.view',
    schema: equipmentIdSchema,
    run: async ({ ctx }, i) => {
      const f = await qmsEquipment.openEquipmentCalibrationCert(ctx, i.id)
      const err = await shell.openPath(f.path)
      if (err) throw new AppError('INTERNAL', `Could not open certificate: ${err}`)
    }
  })
  define('qms:equipment:addVerification', {
    permission: 'qms.equipment.manage',
    schema: equipmentVerificationCreateSchema,
    run: ({ ctx, user }, i) => qmsEquipment.addEquipmentVerification(ctx.db, user, i)
  })
  define('qms:equipment:addMaintenance', {
    permission: 'qms.equipment.manage',
    schema: equipmentMaintenanceCreateSchema,
    run: ({ ctx, user }, i) => qmsEquipment.addEquipmentMaintenance(ctx.db, user, i)
  })
  define('qms:equipment:reportIncident', {
    permission: 'qms.view',
    schema: equipmentIncidentCreateSchema,
    run: ({ ctx, user }, i) => qmsEquipment.reportEquipmentIncident(ctx.db, user, i)
  })
  define('qms:equipment:reviewIncident', {
    permission: 'qms.equipment.manage',
    schema: equipmentIncidentReviewSchema,
    run: ({ ctx, user }, i) => qmsEquipment.reviewEquipmentIncident(ctx.db, user, i)
  })
  define('qms:equipment:labTestList', {
    schema: labIdSchema,
    run: ({ ctx, user }, i) => qmsEquipment.listLabTestEquipment(ctx.db, user, i.id)
  })
  define('qms:equipment:labTestAssign', {
    schema: labTestEquipmentSchema,
    run: ({ ctx, user }, i) => qmsEquipment.assignEquipmentToLabTest(ctx.db, user, i)
  })
  define('qms:equipment:labTestRemove', {
    schema: labTestEquipmentSchema,
    run: ({ ctx, user }, i) => qmsEquipment.removeEquipmentFromLabTest(ctx.db, user, i)
  })

  define('qms:evidence:list', {
    permission: 'qms.view',
    schema: qmsEvidenceListSchema,
    run: ({ ctx }, i) => qmsEvidence.listQmsEvidence(ctx.db, i)
  })
  define('qms:evidence:create', {
    permission: 'qms.evidence.manage',
    schema: qmsEvidenceCreateSchema,
    run: async ({ ctx, user, event }, i) => {
      const p = i.attachFile ? await pickQmsFile(event, 'Select compliance evidence file') : undefined
      return qmsEvidence.createQmsEvidence(ctx, user, i, p)
    }
  })
  define('qms:evidence:update', {
    permission: 'qms.evidence.manage',
    schema: qmsEvidenceUpdateSchema,
    run: ({ ctx, user }, i) => qmsEvidence.updateQmsEvidence(ctx.db, user, i)
  })
  define('qms:evidence:openFile', {
    permission: 'qms.view',
    schema: equipmentIdSchema,
    run: async ({ ctx }, i) => {
      const f = await qmsEvidence.openQmsEvidenceFile(ctx, i.id)
      const err = await shell.openPath(f.path)
      if (err) throw new AppError('INTERNAL', `Could not open evidence file: ${err}`)
    }
  })
  define('qms:evidence:link', {
    permission: 'qms.evidence.manage',
    schema: qmsEvidenceLinkSchema,
    run: ({ ctx, user }, i) => qmsEvidence.linkQmsEvidence(ctx.db, user, i)
  })
  define('qms:evidence:unlink', {
    permission: 'qms.evidence.manage',
    schema: qmsEvidenceUnlinkSchema,
    run: ({ ctx, user }, i) => qmsEvidence.unlinkQmsEvidence(ctx.db, user, i)
  })

  /* ----------------------------- Inventory Management (HEL/EI/31) ----------------------------- */
  define('inventory:summary', {
    permission: 'inventory.view',
    run: ({ ctx }) => inventory.getInventorySummary(ctx.db)
  })
  define('inventory:list', {
    permission: 'inventory.view',
    schema: inventoryListSchema,
    run: ({ ctx }, i) => inventory.listInventory(ctx.db, i)
  })
  define('inventory:get', {
    permission: 'inventory.view',
    schema: inventoryGetSchema,
    run: ({ ctx }, i) => inventory.getInventoryItem(ctx.db, i.id)
  })
  define('inventory:create', {
    permission: 'inventory.manage',
    schema: inventoryCreateSchema,
    run: ({ ctx, user }, i) => inventory.createInventoryItem(ctx.db, user, i)
  })
  define('inventory:update', {
    permission: 'inventory.manage',
    schema: inventoryUpdateSchema,
    run: ({ ctx, user }, i) => inventory.updateInventoryItem(ctx.db, user, i)
  })
  define('inventory:adjustStock', {
    permission: 'inventory.manage',
    schema: inventoryAdjustStockSchema,
    run: ({ ctx, user }, i) => inventory.adjustInventoryStock(ctx.db, user, i)
  })
  define('inventory:archive', {
    permission: 'inventory.manage',
    schema: inventoryArchiveSchema,
    run: ({ ctx, user }, i) => inventory.archiveInventoryItem(ctx.db, user, i)
  })
  define('inventory:syncQmsEquipment', {
    permission: 'inventory.manage',
    schema: inventorySyncQmsSchema,
    run: ({ ctx, user }, i) => inventory.syncInventoryToQmsEquipment(ctx.db, user, i)
  })
  define('inventory:exportPdf', {
    permission: 'inventory.view',
    schema: inventoryExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.registerType ? i.registerType.toLowerCase() : 'all'
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/EI/31 Inventory Register (PDF)',
        defaultPath: `HEL-EI-31-inventory-${suffix}.pdf`,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = await inventory.exportInventoryPdf(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('inventory:exportCsv', {
    permission: 'inventory.view',
    schema: inventoryExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.registerType ? i.registerType.toLowerCase() : 'all'
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/EI/31 Inventory Register (CSV)',
        defaultPath: `HEL-EI-31-inventory-${suffix}.csv`,
        filters: [{ name: 'CSV Files', extensions: ['csv'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = inventory.exportInventoryCsv(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('inventory:exportXlsx', {
    permission: 'inventory.view',
    schema: inventoryExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.registerType ? i.registerType.toLowerCase() : 'all'
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/EI/31 Excel Workbook (.xlsx)',
        defaultPath: `HEL-EI-31-inventory-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = inventory.exportInventoryXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('inventory:monthly:list', {
    permission: 'inventory.view',
    run: ({ ctx }) => inventory.listMonthlyAudits(ctx.db)
  })
  define('inventory:monthly:get', {
    permission: 'inventory.view',
    schema: inventoryMonthlyAuditGetSchema,
    run: ({ ctx }, i) => inventory.getMonthlyAudit(ctx.db, i.auditId)
  })
  define('inventory:monthly:start', {
    permission: 'inventory.manage',
    schema: inventoryMonthlyAuditStartSchema,
    run: ({ ctx, user }, i) => inventory.startOrGetMonthlyAudit(ctx.db, user, i)
  })
  define('inventory:monthly:checkItem', {
    permission: 'inventory.manage',
    schema: inventoryMonthlyAuditCheckItemSchema,
    run: ({ ctx, user }, i) => inventory.checkMonthlyAuditItem(ctx.db, user, i)
  })
  define('inventory:monthly:bulkCheck', {
    permission: 'inventory.manage',
    schema: inventoryMonthlyAuditBulkCheckSchema,
    run: ({ ctx, user }, i) => inventory.bulkCheckMonthlyAuditItems(ctx.db, user, i)
  })
  define('inventory:monthly:complete', {
    permission: 'inventory.manage',
    schema: inventoryMonthlyAuditCompleteSchema,
    run: ({ ctx, user }, i) => inventory.completeMonthlyAudit(ctx.db, user, i)
  })
  define('inventory:monthly:reopen', {
    permission: 'inventory.manage',
    schema: inventoryMonthlyAuditReopenSchema,
    run: ({ ctx, user }, i) => inventory.reopenMonthlyAudit(ctx.db, user, i)
  })

  /* ----------------------------- Temperature & Humidity (HEL/F/20a) ----------------------------- */
  define('env:sheets:list', {
    permission: 'environment.view',
    run: ({ ctx }) => environment.listEnvSheets(ctx.db)
  })
  define('env:sheets:get', {
    permission: 'environment.view',
    schema: envSheetGetSchema,
    run: ({ ctx }, i) => environment.getEnvSheet(ctx.db, i.sheetId)
  })
  define('env:sheets:create', {
    permission: 'environment.record',
    schema: envSheetCreateSchema,
    run: ({ ctx, user }, i) => environment.createEnvSheet(ctx.db, user, i)
  })
  define('env:sheets:updateMeta', {
    permission: 'environment.approve',
    schema: envSheetUpdateMetaSchema,
    run: ({ ctx, user }, i) => environment.updateEnvSheetMeta(ctx.db, user, i)
  })
  define('env:sheets:signOff', {
    permission: 'environment.approve',
    schema: envSheetSignOffSchema,
    run: ({ ctx, user }, i) => environment.signOffEnvSheet(ctx.db, user, i)
  })
  define('env:reading:upsert', {
    permission: 'environment.record',
    schema: envReadingUpsertSchema,
    run: ({ ctx, user }, i) => environment.upsertEnvReading(ctx.db, user, i)
  })
  define('env:reading:bulkUpsert', {
    permission: 'environment.record',
    schema: envReadingBulkUpsertSchema,
    run: ({ ctx, user }, i) => environment.bulkUpsertEnvReadings(ctx.db, user, i)
  })
  define('env:exportXlsx', {
    permission: 'environment.view',
    schema: envExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.allMonths || !i.sheetId ? 'all-months' : `sheet-${i.sheetId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/20a Temperature & Humidity Excel Workbook (.xlsx)',
        defaultPath: `HEL-F-20a-temp-humidity-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = environment.exportEnvXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('env:exportPdf', {
    permission: 'environment.view',
    schema: envExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.allMonths || !i.sheetId ? 'all-months' : `sheet-${i.sheetId}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/20a Temperature & Humidity Form (PDF)',
        defaultPath: `HEL-F-20a-temp-humidity-${suffix}.pdf`,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = await environment.exportEnvPdf(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })

  /* ----------------------------- Balance Verification & Control Card (HEL/F/15 C) ----------------------------- */
  define('balance:sheets:list', {
    permission: 'balance.view',
    run: ({ ctx }) => balanceVerification.listBalanceSheets(ctx.db)
  })
  define('balance:sheets:get', {
    permission: 'balance.view',
    schema: balanceSheetGetSchema,
    run: ({ ctx }, i) => balanceVerification.getBalanceSheet(ctx.db, i.sheetId)
  })
  define('balance:sheets:create', {
    permission: 'balance.record',
    schema: balanceSheetCreateSchema,
    run: ({ ctx, user }, i) => balanceVerification.createBalanceSheet(ctx.db, user, i)
  })
  define('balance:sheets:signOff', {
    permission: 'balance.approve',
    schema: balanceSheetSignOffSchema,
    run: ({ ctx, user }, i) => balanceVerification.signOffBalanceSheet(ctx.db, user, i)
  })
  define('balance:reading:upsert', {
    permission: 'balance.record',
    schema: balanceReadingUpsertSchema,
    run: ({ ctx, user }, i) => balanceVerification.upsertBalanceReading(ctx.db, user, i)
  })
  define('balance:exportXlsx', {
    permission: 'balance.view',
    schema: balanceExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.allSheets
        ? 'all-balances'
        : i.balanceName
          ? i.balanceName.toLowerCase().replace(/\s+/g, '-')
          : `sheet-${i.sheetId ?? 'selected'}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/15 C Balance Control Card (.xlsx)',
        defaultPath: `HEL-F-15C-balance-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = balanceVerification.exportBalanceXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('balance:exportPdf', {
    permission: 'balance.view',
    schema: balanceExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.sheetId ? `sheet-${i.sheetId}` : 'selected'
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/15 C Balance Control Card (PDF)',
        defaultPath: `HEL-F-15C-balance-${suffix}.pdf`,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = await balanceVerification.exportBalancePdf(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })

  /* ----------------------------- Equipment Verification (HEL/F/15d) ----------------------------- */
  define('equipVerif:sheets:list', {
    permission: 'equipverif.view',
    schema: equipVerifListSchema,
    run: ({ ctx }, i) => equipVerification.listEquipVerifSheets(ctx.db, i)
  })
  define('equipVerif:sheets:get', {
    permission: 'equipverif.view',
    schema: equipVerifGetSchema,
    run: ({ ctx }, i) => equipVerification.getEquipVerifSheet(ctx.db, i.sheetId)
  })
  define('equipVerif:sheets:create', {
    permission: 'equipverif.record',
    schema: equipVerifCreateSchema,
    run: ({ ctx, user }, i) => equipVerification.createEquipVerifSheet(ctx.db, user, i)
  })
  define('equipVerif:sheets:update', {
    permission: 'equipverif.record',
    schema: equipVerifSheetUpdateSchema,
    run: ({ ctx, user }, i) => equipVerification.updateEquipVerifSheet(ctx.db, user, i)
  })
  define('equipVerif:sheets:signOff', {
    permission: 'equipverif.approve',
    schema: equipVerifSignOffSchema,
    run: ({ ctx, user }, i) => equipVerification.signOffEquipVerifSheet(ctx.db, user, i)
  })
  define('equipVerif:moulds:list', {
    permission: 'equipverif.view',
    schema: equipVerifMouldsListSchema,
    run: ({ ctx }, i) => equipVerification.listVerifiedMoulds(ctx.db, i)
  })
  define('equipVerif:item:update', {
    permission: 'equipverif.record',
    schema: equipVerifItemUpdateSchema,
    run: ({ ctx, user }, i) => equipVerification.updateEquipVerifItem(ctx.db, user, i)
  })
  define('equipVerif:exportXlsx', {
    permission: 'equipverif.view',
    schema: equipVerifExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.allSheets
        ? 'all'
        : i.apparatusType
          ? i.apparatusType.toLowerCase()
          : `sheet-${i.sheetId ?? 'selected'}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/15d Equipment Verification (.xlsx)',
        defaultPath: `HEL-F-15d-equipment-verification-${suffix}.xlsx`,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = equipVerification.exportEquipVerifXlsx(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })
  define('equipVerif:exportPdf', {
    permission: 'equipverif.view',
    schema: equipVerifExportSchema,
    run: async ({ ctx, user, event }, i) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const suffix = i.allSheets
        ? 'all'
        : i.apparatusType
          ? i.apparatusType.toLowerCase()
          : `sheet-${i.sheetId ?? 'selected'}`
      const opts: Electron.SaveDialogOptions = {
        title: 'Export HEL/F/15d Equipment Verification (PDF)',
        defaultPath: `HEL-F-15d-equipment-verification-${suffix}.pdf`,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      const out = await equipVerification.exportEquipVerifPdf(ctx.db, user, res.filePath, i)
      return { saved: true, ...out }
    }
  })

  /* ----------------------------- Application auto-updates ----------------------------- */
  define('updates:getState', {
    run: ({ ctx }) => (updater ? updater.getState() : new updaterSvc.UpdateManager(ctx).getState())
  })
  define('updates:check', {
    run: ({ ctx, user }) => (updater ? updater.checkForUpdates(user, false) : new updaterSvc.UpdateManager(ctx).getState())
  })
  define('updates:download', {
    run: ({ ctx, user }) => (updater ? updater.downloadUpdate(user) : new updaterSvc.UpdateManager(ctx).getState())
  })
  define('updates:installAndRestart', {
    run: ({ user }) => {
      if (!updater) throw new AppError('CONFLICT', 'Install & Restart is unavailable in this environment')
      return updater.installAndRestart(user)
    }
  })
  define('updates:history', {
    run: ({ ctx }) => updaterSvc.listUpdateHistory(ctx.db)
  })
  define('updates:migrationHistory', {
    run: ({ ctx }) => updaterSvc.listMigrationRuns(ctx.db)
  })
  define('updates:notifyOnline', {
    run: ({ ctx }) => (updater ? updater.notifyOnline() : new updaterSvc.UpdateManager(ctx).getState())
  })

  define('demo:launch', {
    open: true,
    run: () => {
      const args = app.isPackaged ? ['--demo'] : [app.getAppPath(), '--demo']
      const child = spawn(process.execPath, args, {
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, MYLAB_DEMO_MODE: '1' }
      })
      child.unref()
      return { launched: true }
    }
  })

  define('demo:reset', {
    run: async ({ ctx }) => {
      await demoEnv.resetDemoEnvironment(ctx)
      tokens.clear()
      return { reset: true }
    }
  })

  define('diagnostics:health', {
    run: ({ ctx }) => ({
      startupReport: reliability?.getStartupReport() ?? null,
      logsDir: reliability?.logger.logsDir ?? null,
      dbPath: ctx.dbPath,
      appVersion: app.getVersion()
    })
  })

  define('diagnostics:exportLogs', {
    run: async ({ ctx }) => {
      if (!reliability?.logger) {
        throw new AppError('CONFLICT', 'Diagnostic logging is unavailable in this environment')
      }
      const win = BrowserWindow.getFocusedWindow()
      const stamp = new Date().toISOString().slice(0, 10)
      const save = await dialog.showSaveDialog(win ?? undefined!, {
        title: 'Export MyLab Diagnostic Logs',
        defaultPath: join(reliability.logger.logsDir, `mylab-diagnostics-${stamp}.json`),
        filters: [{ name: 'Diagnostic Report (*.json)', extensions: ['json'] }]
      })
      if (save.canceled || !save.filePath) return { saved: false }
      const out = reliability.logger.exportDiagnosticReport(save.filePath, {
        appVersion: app.getVersion(),
        dbPath: ctx.dbPath,
        startupReport: reliability.getStartupReport(),
        updateState: updater?.getState() ?? null
      })
      return { saved: true, ...out }
    }
  })
}

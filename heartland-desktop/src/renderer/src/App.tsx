import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { LaboratoryProvider } from './labProfile'
import { UpdatesProvider } from './updates'
import { AppLayout } from './components/Layout'
import { Spinner, ToastProvider } from './components/ui'
import { LoginPage, SetupPage } from './pages/AuthPages'
import { DashboardPage } from './pages/DashboardPage'
import { UsersPage } from './pages/UsersPage'
import { SettingsPage } from './pages/SettingsPage'
import { BackupPage } from './pages/BackupPage'
import { ClientsPage } from './pages/ClientsPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { ProjectWorkspacePage } from './pages/ProjectWorkspacePage'
import { SamplesPage } from './pages/SamplesPage'
import { LaboratoryTestsPage } from './pages/LaboratoryTestsPage'
import { LabTestDetailPage } from './pages/LabTestDetailPage'
import { FieldInvestigationsPage } from './pages/FieldInvestigationsPage'
import { FieldTestDetailPage } from './pages/FieldTestDetailPage'
import { QualityAssurancePage } from './pages/QualityAssurancePage'
import { EngineeringAnalysisPage } from './pages/EngineeringAnalysisPage'
import { QualityCompliancePage } from './pages/QualityCompliancePage'
import { InventoryPage } from './pages/InventoryPage'
import { EnvironmentMonitoringPage } from './pages/EnvironmentMonitoringPage'
import { BalanceVerificationPage } from './pages/BalanceVerificationPage'
import { EquipmentVerificationPage } from './pages/EquipmentVerificationPage'
import { ReportsPage } from './pages/ReportsPage'
import { ModuleNotAvailablePage } from './pages/ModuleNotAvailablePage'
import { NAV } from './nav'
import type { ReactNode } from 'react'
import type { PermissionKey } from '@shared/permissions'

function Guard({ anyOf, children }: { anyOf: PermissionKey[]; children: ReactNode }) {
  const { can } = useAuth()
  return anyOf.some(can) ? <>{children}</> : <Navigate to="/projects" replace />
}

function Root() {
  const { user, needsSetup, loading } = useAuth()
  if (loading) return <Spinner />
  if (!user) return needsSetup ? <SetupPage /> : <LoginPage />
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/projects" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectWorkspacePage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="samples" element={<SamplesPage />} />
        <Route path="laboratory" element={<LaboratoryTestsPage />} />
        <Route path="laboratory/:id" element={<LabTestDetailPage />} />
        <Route path="field" element={<FieldInvestigationsPage />} />
        <Route path="field/:id" element={<FieldTestDetailPage />} />
        <Route path="qa" element={<QualityAssurancePage />} />
        <Route path="analysis" element={<EngineeringAnalysisPage />} />
        <Route path="quality" element={<Guard anyOf={['qms.view']}><QualityCompliancePage /></Guard>} />
        <Route path="inventory" element={<Guard anyOf={['inventory.view']}><InventoryPage /></Guard>} />
        <Route path="environment" element={<Guard anyOf={['environment.view']}><EnvironmentMonitoringPage /></Guard>} />
        <Route path="balance-verification" element={<Guard anyOf={['balance.view']}><BalanceVerificationPage /></Guard>} />
        <Route path="equipment-verification" element={<Guard anyOf={['equipverif.view']}><EquipmentVerificationPage /></Guard>} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="users" element={<Guard anyOf={['users.manage', 'audit.view']}><UsersPage /></Guard>} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="backup" element={<Guard anyOf={['backups.manage']}><BackupPage /></Guard>} />
        {NAV.filter((n) => n.phase).map((n) => (
          <Route key={n.path} path={n.path.slice(1)} element={<ModuleNotAvailablePage />} />
        ))}
        <Route path="*" element={<Navigate to="/projects" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <LaboratoryProvider>
          <UpdatesProvider>
            <HashRouter>
              <Root />
            </HashRouter>
          </UpdatesProvider>
        </LaboratoryProvider>
      </ToastProvider>
    </AuthProvider>
  )
}

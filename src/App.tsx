import { Routes, Route, Navigate } from 'react-router-dom'
import RequireAuth from './components/RequireAuth'
import BottomNav from './components/BottomNav'
import DesktopSidebar from './components/DesktopSidebar'
import { useFeatureFlags } from './contexts/FeatureFlagsContext'
import SignInPage from './features/auth/pages/SignInPage'
import SignUpPage from './features/auth/pages/SignUpPage'
import OnboardingFlow from './features/onboarding/OnboardingFlow'
import { useUserPreferences } from './contexts/UserPreferencesContext'
import DashboardPage from './features/dashboard/pages/DashboardPage'
import RawMaterialListPage from './features/rawMaterials/pages/RawMaterialListPage'
import RawMaterialFormPage from './features/rawMaterials/pages/RawMaterialFormPage'
import PurchaseListPage from './features/purchases/pages/PurchaseListPage'
import PurchaseFormPage from './features/purchases/pages/PurchaseFormPage'
import PurchaseDetailPage from './features/purchases/pages/PurchaseDetailPage'
import PurchaseEditPage from './features/purchases/pages/PurchaseEditPage'
import OcrReviewPage from './features/purchases/pages/OcrReviewPage'
import ProductListPage from './features/products/pages/ProductListPage'
import ProductFormPage from './features/products/pages/ProductFormPage'
import RecipeListPage from './features/recipes/pages/RecipeListPage'
import RecipeFormPage from './features/recipes/pages/RecipeFormPage'
import MenuListPage from './features/menu/pages/MenuListPage'
import MenuFormPage from './features/menu/pages/MenuFormPage'
import ProductionFormPage from './features/productions/pages/ProductionFormPage'
import ProductionHistoryPage from './features/productions/pages/ProductionHistoryPage'
import ProductionQueuePage from './features/productions/pages/ProductionQueuePage'
import ProductionTemplateListPage from './features/productions/pages/ProductionTemplateListPage'
import ProductionTemplateFormPage from './features/productions/pages/ProductionTemplateFormPage'
import ProductionTemplateDetailPage from './features/productions/pages/ProductionTemplateDetailPage'
import OrderListPage from './features/orders/pages/OrderListPage'
import OrderFormPage from './features/orders/pages/OrderFormPage'
import OrderDetailPage from './features/orders/pages/OrderDetailPage'
import WhatsAppOrderPage from './features/orders/pages/WhatsAppOrderPage'
import StockMovementHistoryPage from './features/stockMovements/pages/StockMovementHistoryPage'
import NotificationSettingsPage from './features/settings/pages/NotificationSettingsPage'
import AccountSettingsPage from './features/settings/pages/AccountSettingsPage'
import DataExportPage from './features/export/pages/DataExportPage'
import WastagePage from './features/wastage/pages/WastagePage'
import EventDispatchListPage from './features/eventDispatches/pages/EventDispatchListPage'
import EventDispatchFormPage from './features/eventDispatches/pages/EventDispatchFormPage'
import EventDispatchDetailPage from './features/eventDispatches/pages/EventDispatchDetailPage'
import InvoiceListPage from './features/billing/pages/InvoiceListPage'
import DataModeSetupBanner from './components/DataModeSetupBanner'
import InvoiceReminderBanner from './components/InvoiceReminderBanner'
import UpdatePrompt from './components/UpdatePrompt'
import SalesListPage from './features/sales/pages/SalesListPage'
import SalesFormPage from './features/sales/pages/SalesFormPage'
import SalesDetailPage from './features/sales/pages/SalesDetailPage'

function PageSkeleton() {
  return (
    <div className="p-4 space-y-4 animate-pulse">
      <div className="h-7 bg-gray-100 rounded-lg w-1/3" />
      <div className="h-28 bg-gray-100 rounded-xl" />
      <div className="h-28 bg-gray-100 rounded-xl" />
      <div className="h-28 bg-gray-100 rounded-xl" />
    </div>
  )
}

function ModuleGate({ moduleKey, children }: { moduleKey: string; children: React.ReactNode }) {
  const { isAccessible, isLocked, loading } = useFeatureFlags()
  if (loading) return <PageSkeleton />
  if (!isAccessible(moduleKey) && !isLocked(moduleKey)) return <Navigate to="/dashboard" replace />
  if (isLocked(moduleKey)) return <Navigate to="/billing" replace />
  return <>{children}</>
}

function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:flex min-h-screen bg-brand-50">
      <DesktopSidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <InvoiceReminderBanner />
        <DataModeSetupBanner />
        <UpdatePrompt />
        <main className="flex-1 pb-20 md:pb-0">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  )
}

function ProtectedShell({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  )
}

function RootRedirect() {
  const { loading, preferences } = useUserPreferences()
  if (loading) return null
  return <Navigate to={preferences.onboardingDone ? '/dashboard' : '/onboarding'} replace />
}

export default function App() {
  return (
    <Routes>
      {/* Auth */}
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/sign-up" element={<SignUpPage />} />

      {/* Root redirect — protected */}
      <Route path="/" element={<RequireAuth><RootRedirect /></RequireAuth>} />

      {/* Onboarding — protected, no bottom nav */}
      <Route path="/onboarding" element={<RequireAuth><OnboardingFlow /></RequireAuth>} />

      {/* Dashboard */}
      <Route path="/dashboard" element={<ProtectedShell><ModuleGate moduleKey="dashboard"><DashboardPage /></ModuleGate></ProtectedShell>} />

      {/* Raw materials */}
      <Route path="/raw-materials" element={<ProtectedShell><ModuleGate moduleKey="rawMaterials"><RawMaterialListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/raw-materials/new" element={<ProtectedShell><ModuleGate moduleKey="rawMaterials"><RawMaterialFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/raw-materials/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="rawMaterials"><RawMaterialFormPage /></ModuleGate></ProtectedShell>} />

      {/* Purchases */}
      <Route path="/purchases" element={<ProtectedShell><ModuleGate moduleKey="purchases"><PurchaseListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/purchases/scan" element={<ProtectedShell><ModuleGate moduleKey="purchases"><OcrReviewPage /></ModuleGate></ProtectedShell>} />
      <Route path="/purchases/new" element={<ProtectedShell><ModuleGate moduleKey="purchases"><PurchaseFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/purchases/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="purchases"><PurchaseEditPage /></ModuleGate></ProtectedShell>} />
      <Route path="/purchases/:id" element={<ProtectedShell><ModuleGate moduleKey="purchases"><PurchaseDetailPage /></ModuleGate></ProtectedShell>} />

      {/* Products */}
      <Route path="/products" element={<ProtectedShell><ModuleGate moduleKey="products"><ProductListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/products/new" element={<ProtectedShell><ModuleGate moduleKey="products"><ProductFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/products/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="products"><ProductFormPage /></ModuleGate></ProtectedShell>} />

      {/* Recipes */}
      <Route path="/recipes" element={<ProtectedShell><ModuleGate moduleKey="recipes"><RecipeListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/recipes/new" element={<ProtectedShell><ModuleGate moduleKey="recipes"><RecipeFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/recipes/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="recipes"><RecipeFormPage /></ModuleGate></ProtectedShell>} />

      {/* Catalogue */}
      <Route path="/catalogue" element={<ProtectedShell><ModuleGate moduleKey="products"><MenuListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/catalogue/new" element={<ProtectedShell><ModuleGate moduleKey="products"><MenuFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/catalogue/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="products"><MenuFormPage /></ModuleGate></ProtectedShell>} />

      {/* Production queue (all plans) */}
      <Route path="/production" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionQueuePage /></ModuleGate></ProtectedShell>} />

      {/* Productions */}
      <Route path="/productions" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionHistoryPage /></ModuleGate></ProtectedShell>} />
      <Route path="/productions/new" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/production-templates" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionTemplateListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/production-templates/new" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionTemplateFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/production-templates/:id/edit" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionTemplateFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/production-templates/:id" element={<ProtectedShell><ModuleGate moduleKey="productions"><ProductionTemplateDetailPage /></ModuleGate></ProtectedShell>} />

      {/* Orders */}
      <Route path="/orders" element={<ProtectedShell><ModuleGate moduleKey="orders"><OrderListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/orders/new" element={<ProtectedShell><ModuleGate moduleKey="orders"><OrderFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/orders/whatsapp" element={<ProtectedShell><ModuleGate moduleKey="orders"><WhatsAppOrderPage /></ModuleGate></ProtectedShell>} />
      <Route path="/orders/:id" element={<ProtectedShell><ModuleGate moduleKey="orders"><OrderDetailPage /></ModuleGate></ProtectedShell>} />

      {/* Sales Records */}
      <Route path="/sales" element={<ProtectedShell><SalesListPage /></ProtectedShell>} />
      <Route path="/sales/scan" element={<ProtectedShell><SalesFormPage /></ProtectedShell>} />
      <Route path="/sales/new" element={<ProtectedShell><SalesFormPage /></ProtectedShell>} />
      <Route path="/sales/:id" element={<ProtectedShell><SalesDetailPage /></ProtectedShell>} />

      {/* Stock movements */}
      <Route path="/stock-movements" element={<ProtectedShell><ModuleGate moduleKey="rawMaterials"><StockMovementHistoryPage /></ModuleGate></ProtectedShell>} />

      {/* Wastage */}
      <Route path="/wastage" element={<ProtectedShell><ModuleGate moduleKey="wastageReport"><WastagePage /></ModuleGate></ProtectedShell>} />

      {/* Consignments */}
      <Route path="/consignments" element={<ProtectedShell><ModuleGate moduleKey="products"><EventDispatchListPage /></ModuleGate></ProtectedShell>} />
      <Route path="/consignments/new" element={<ProtectedShell><ModuleGate moduleKey="products"><EventDispatchFormPage /></ModuleGate></ProtectedShell>} />
      <Route path="/consignments/:id" element={<ProtectedShell><ModuleGate moduleKey="products"><EventDispatchDetailPage /></ModuleGate></ProtectedShell>} />

      {/* Settings */}
      <Route path="/settings/notifications" element={<ProtectedShell><NotificationSettingsPage /></ProtectedShell>} />
      <Route path="/settings/account" element={<ProtectedShell><AccountSettingsPage /></ProtectedShell>} />

      {/* Export */}
      <Route path="/export" element={<ProtectedShell><DataExportPage /></ProtectedShell>} />
      <Route path="/billing" element={<ProtectedShell><InvoiceListPage /></ProtectedShell>} />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

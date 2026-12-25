import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { clearStoredToken, getStoredToken } from '../hooks/useAuth'
import { apiFetch } from '../lib/api'
import { useT } from '../hooks/useT'
import { useFeatureFlags } from '../contexts/FeatureFlagsContext'
import { usePWAInstall } from '../hooks/usePWAInstall'
import IosInstallSheet from '../features/pwa/components/IosInstallSheet'
import AndroidManualInstallSheet from '../features/pwa/components/AndroidManualInstallSheet'

function HomeIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  )
}

function BoxIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </svg>
  )
}

function ShoppingCartIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  )
}

function PackageIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
    </svg>
  )
}

function ShoppingBagIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
    </svg>
  )
}

function ClipboardIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  )
}

function ChartIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  )
}

function CogIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}

function PlayCircleIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  )
}

function BeakerIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
    </svg>
  )
}

function TemplateIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  )
}

function HistoryIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  )
}

function LogoutIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
  )
}

function ReceiptIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="w-3 h-3 ml-auto opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    </svg>
  )
}

type NavItem = {
  path: string
  label: string
  icon: React.ReactNode
  moduleKey?: string
  requiresProductRecords?: boolean
}

type NavGroup = {
  label: string
  items: NavItem[]
}

function DownloadIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
  )
}

export default function DesktopSidebar() {
  const t = useT()
  const navigate = useNavigate()
  const { isAccessible, isLocked, isNameOnly } = useFeatureFlags()
  const pwa = usePWAInstall()
  const [showIosSheet, setShowIosSheet] = useState(false)
  const [showAndroidSheet, setShowAndroidSheet] = useState(false)

  function handleInstallClick() {
    if (pwa.type === 'android') void pwa.install()
    else if (pwa.type === 'ios') setShowIosSheet(true)
    else if (pwa.type === 'android-manual') setShowAndroidSheet(true)
  }

  const NAV_GROUPS: NavGroup[] = [
    {
      label: t('nav_home'),
      items: [
        { path: '/dashboard', label: t('nav_home'), icon: <HomeIcon />, moduleKey: 'dashboard' },
      ],
    },
    {
      label: t('nav_inventory'),
      items: [
        { path: '/raw-materials', label: t('nav_materials'), icon: <BoxIcon />, moduleKey: 'rawMaterials' },
        { path: '/purchases', label: t('nav_purchases'), icon: <ShoppingCartIcon />, moduleKey: 'purchases' },
        { path: '/products', label: t('nav_products'), icon: <PackageIcon />, moduleKey: 'products' },
        { path: '/wastage', label: t('nav_wastage'), icon: <TrashIcon />, moduleKey: 'wastageReport' },
        { path: '/stock-movements', label: t('nav_stockMovements'), icon: <ChartIcon />, moduleKey: 'rawMaterials' },
      ],
    },
    {
      label: t('nav_production'),
      items: [
        { path: '/production', label: t('nav_production'), icon: <PlayCircleIcon />, moduleKey: 'productions' },
        { path: '/recipes', label: t('nav_recipes'), icon: <BeakerIcon />, moduleKey: 'recipes', requiresProductRecords: true },
        { path: '/production-templates', label: t('nav_productionTemplates'), icon: <TemplateIcon />, moduleKey: 'productions', requiresProductRecords: true },
        { path: '/productions', label: t('nav_productionLog'), icon: <HistoryIcon />, moduleKey: 'productions', requiresProductRecords: true },
      ],
    },
    {
      label: t('nav_sales'),
      items: [
        { path: '/catalogue', label: t('nav_catalogue'), icon: <PackageIcon />, moduleKey: 'products' },
        { path: '/orders', label: t('nav_orders'), icon: <ShoppingBagIcon />, moduleKey: 'orders' },
        { path: '/sales', label: t('nav_sales'), icon: <ReceiptIcon /> },
        { path: '/consignments', label: t('nav_consignments'), icon: <ClipboardIcon />, moduleKey: 'products' },
      ],
    },
    {
      label: t('nav_other'),
      items: [
        { path: '/billing', label: t('nav_billing'), icon: <ReceiptIcon /> },
        { path: '/export', label: t('nav_export'), icon: <ChartIcon /> },
        { path: '/settings/notifications', label: t('nav_settings'), icon: <CogIcon /> },
      ],
    },
  ]

  function renderItem(item: NavItem) {
    if (item.requiresProductRecords && isNameOnly()) return null

    if (item.moduleKey) {
      // Flag disabled (kill-switch): hide completely
      if (!isAccessible(item.moduleKey) && !isLocked(item.moduleKey)) return null

      // Plan too low: show locked, clicking goes to billing
      if (isLocked(item.moduleKey)) {
        return (
          <button
            key={item.path}
            onClick={() => navigate('/billing')}
            className="flex items-center gap-2.5 px-3 py-2 w-full rounded-lg text-sm font-medium text-brand-800 opacity-50 hover:opacity-70 transition-opacity"
          >
            {item.icon}
            {item.label}
            <LockIcon />
          </button>
        )
      }
    }

    return (
      <NavLink
        key={item.path}
        to={item.path}
        className={({ isActive }) =>
          `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
            isActive
              ? 'bg-brand-500 text-white'
              : 'text-brand-300 hover:bg-white/5 hover:text-brand-100'
          }`
        }
      >
        {item.icon}
        {item.label}
      </NavLink>
    )
  }

  return (
    <aside className="hidden md:flex flex-col w-60 min-h-screen bg-brand-950 border-r border-brand-900 shrink-0">
      {/* Logo */}
      <div className="px-5 py-4 border-b border-brand-900">
        <img src="/logo.png" alt="FoundTab" className="h-8 object-contain" />
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.map(renderItem).filter(Boolean)
          if (visibleItems.length === 0) return null
          return (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[10px] font-semibold text-brand-700 uppercase tracking-widest">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {visibleItems}
              </div>
            </div>
          )
        })}
      </nav>

      {showIosSheet && <IosInstallSheet onClose={() => setShowIosSheet(false)} />}
      {showAndroidSheet && <AndroidManualInstallSheet onClose={() => setShowAndroidSheet(false)} />}
      {/* Install + Sign out */}
      <div className="px-3 py-4 border-t border-brand-900 space-y-0.5">
        {pwa.type !== 'installed' && pwa.type !== 'unsupported' && (
          <button
            onClick={handleInstallClick}
            className="flex items-center justify-center gap-2 mx-3 py-2 w-[calc(100%-1.5rem)] rounded-lg text-sm font-semibold bg-white text-gray-900 hover:bg-gray-100 transition-colors"
          >
            <DownloadIcon />
            {t('nav_downloadApp')}
          </button>
        )}
        <button
          onClick={() => {
            const tok = getStoredToken()
            if (tok) void apiFetch('/api/v1/purchases/ocr-draft', { method: 'DELETE', token: tok }).catch(() => {})
            clearStoredToken()
            navigate('/sign-in')
          }}
          className="flex items-center gap-2.5 px-3 py-2 w-full rounded-lg text-sm font-medium text-brand-600 hover:bg-white/5 hover:text-brand-400 transition-colors"
        >
          <LogoutIcon />
          {t('auth_signOut')}
        </button>
      </div>
    </aside>
  )
}

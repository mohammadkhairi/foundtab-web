import { useState, useMemo } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { useT } from '../../../hooks/useT'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { todayMYT } from '../../../lib/date'

type ExportType = 'purchases' | 'sales' | 'stock-movements' | 'orders' | 'productions'

type ExportOption = {
  type: ExportType
  labelKey: 'export_purchases' | 'export_sales' | 'export_orders' | 'export_stockMovements' | 'export_productions'
  descKey: 'export_purchasesDesc' | 'export_salesDesc' | 'export_stockMovementsDesc' | 'export_ordersDesc' | 'export_productionsDesc'
}

type DateRange = {
  from: string
  to: string
}

function getCurrentMonthRange(): DateRange {
  const today = todayMYT()
  const [y, m] = today.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return {
    from: `${today.slice(0, 7)}-01`,
    to: `${today.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`,
  }
}

export default function DataExportPage() {
  const { refreshToken } = useAuth()
  const t = useT()
  const { isNameOnly, isAccessible } = useFeatureFlags()

  const EXPORT_OPTIONS: ExportOption[] = useMemo(() => [
    { type: 'purchases', labelKey: 'export_purchases', descKey: 'export_purchasesDesc' },
    { type: 'sales', labelKey: 'export_sales', descKey: 'export_salesDesc' },
    ...(isAccessible('rawMaterials') ? [{ type: 'stock-movements' as ExportType, labelKey: 'export_stockMovements' as const, descKey: 'export_stockMovementsDesc' as const }] : []),
    { type: 'orders', labelKey: 'export_orders', descKey: 'export_ordersDesc' },
    ...(!isNameOnly() ? [{ type: 'productions' as ExportType, labelKey: 'export_productions' as const, descKey: 'export_productionsDesc' as const }] : []),
  ], [isNameOnly, isAccessible])

  const [selected, setSelected] = useState<ExportType>('purchases')
  const [range, setRange] = useState<DateRange>(getCurrentMonthRange())
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleExport() {
    const freshToken = await refreshToken()
    if (!freshToken) return
    setExporting(true)
    setError(null)
    try {
      const params = new URLSearchParams({ type: selected, from: range.from, to: range.to })
      const res = await fetch(`/api/v1/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${freshToken}` },
      })
      if (!res.ok) {
        const json = await res.json().catch(() => ({})) as { message?: string }
        setError(json.message ?? t('export_error'))
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `foundtab-${selected}-${range.from}-${range.to}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      setError(t('export_error'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="min-h-screen bg-brand-50 pb-20">
      <header className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <h1 className="text-base font-semibold text-gray-900">{t('export_title')}</h1>
        </div>
      </header>

      <div className="p-4 space-y-4">
        <p className="text-sm text-gray-500">{t('export_desc')}</p>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('export_dataType')}</p>
          {EXPORT_OPTIONS.map((opt) => (
            <label key={opt.type} className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                name="export-type"
                value={opt.type}
                checked={selected === opt.type}
                onChange={() => setSelected(opt.type)}
                className="mt-0.5"
              />
              <div>
                <p className="text-sm font-medium text-gray-900">{t(opt.labelKey)}</p>
                <p className="text-xs text-gray-500">{t(opt.descKey)}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('export_period')}</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1" htmlFor="from-date">{t('export_from')}</label>
              <input
                id="from-date"
                type="date"
                value={range.from}
                onChange={(e) => setRange((prev) => ({ ...prev, from: e.target.value }))}
                className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1" htmlFor="to-date">{t('export_to')}</label>
              <input
                id="to-date"
                type="date"
                value={range.to}
                onChange={(e) => setRange((prev) => ({ ...prev, to: e.target.value }))}
                className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>
        </div>

        {error && <p className="text-sm text-red-600 text-center">{error}</p>}

        <button
          onClick={() => void handleExport()}
          disabled={exporting || !range.from || !range.to}
          className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60 flex items-center justify-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          {exporting ? t('common_loading') : t('export_downloadCsv')}
        </button>

        <p className="text-xs text-gray-400 text-center">
          {t('export_csvHint')}
        </p>
      </div>
    </div>
  )
}

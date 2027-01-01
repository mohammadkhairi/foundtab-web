import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { Joyride, type EventData, STATUS } from 'react-joyride'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import Pagination from '../../../components/Pagination'
import SetupChecklist from '../../onboarding/components/SetupChecklist'
import { useOnboardingTour } from '../../onboarding/hooks/useOnboardingTour'
import { useT } from '../../../hooks/useT'
import type { TranslationKey } from '../../../i18n/translations'
import { formatQty } from '../../../lib/units'
import { centsToRm } from '../../../lib/money'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { todayMYT, monthStartMYT, monthEndMYT } from '../../../lib/date'

const PAGE_SIZE = 10

type StockItem = {
  id: string
  name: string
  quantityOnHand: number
  baseUnit: string
  reorderLevel: number | null
  isLow: boolean
}

type FinishedGoodsItem = {
  id: string
  name: string
  finishedGoodsOnHand: number
  finishedGoodsUnit: string
  salePrice: number | null
}

type ChecklistStatus = {
  hasRawMaterials: boolean
  hasProducts: boolean
  hasRecipes: boolean
  hasPurchases: boolean
  hasOrders: boolean
  hasProductions: boolean
}

type DashboardTargets = {
  salesDaily: number | null
  salesMonthly: number | null
  purchasesDaily: number | null
  purchasesMonthly: number | null
  avgCheck: number | null
}

type AvgCheck = {
  perOrder: number | null
  perCover: number | null
  monthlyOrderCount: number
  monthlyCoversTotal: number
}

type DashboardResponse = {
  daily: { sales: number; purchases: number; grossProfit: number }
  monthly: { sales: number; purchases: number; grossProfit: number; totalOrders: number; pendingOrders: number; grossMargin: number }
  values: { readyStockValue: number; rawMaterialValue: number }
  avgCheck: AvgCheck
  targets: DashboardTargets
  orderBalance?: { totalPaid: number; totalOwed: number }
  stock: StockItem[]
  finishedGoods: FinishedGoodsItem[]
  showChecklist: boolean
  checklistStatus: ChecklistStatus
}

type ChartDay = { date: string; sales: number }

const Tab = { OVERVIEW: 'overview', TARGETS: 'targets', STOCK: 'stock', GOODS: 'goods' } as const
type Tab = (typeof Tab)[keyof typeof Tab]

const EMPTY_DATA: DashboardResponse = {
  daily: { sales: 0, purchases: 0, grossProfit: 0 },
  monthly: { sales: 0, purchases: 0, grossProfit: 0, totalOrders: 0, pendingOrders: 0, grossMargin: 0 },
  values: { readyStockValue: 0, rawMaterialValue: 0 },
  avgCheck: { perOrder: null, perCover: null, monthlyOrderCount: 0, monthlyCoversTotal: 0 },
  targets: { salesDaily: null, salesMonthly: null, purchasesDaily: null, purchasesMonthly: null, avgCheck: null },
  orderBalance: { totalPaid: 0, totalOwed: 0 },
  stock: [],
  finishedGoods: [],
  showChecklist: false,
  checklistStatus: { hasRawMaterials: false, hasProducts: false, hasRecipes: false, hasPurchases: false, hasOrders: false, hasProductions: false },
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const t = useT()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>(Tab.OVERVIEW)
  const { steps, shouldRun, onTourFinish } = useOnboardingTour('dashboard')
  const { canUseFeature, plan, subscriptionEndsAt } = useFeatureFlags()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardResponse>('/api/v1/dashboard', { token }),
    enabled: !!token,
  })

  const chartFrom = monthStartMYT()
  const chartTo = monthEndMYT()

  const { data: chartDays = [] } = useQuery({
    queryKey: ['dashboard-sales-chart', chartFrom, chartTo],
    queryFn: () => apiFetch<ChartDay[]>(`/api/v1/dashboard/sales-chart?from=${chartFrom}&to=${chartTo}`, { token }),
    enabled: !!token,
  })

  const d = data ?? EMPTY_DATA
  const lowStockCount = d.stock.filter((s) => s.isLow).length

  function handleTourCallback(cbData: EventData) {
    const finished = ([STATUS.FINISHED, STATUS.SKIPPED] as string[]).includes(cbData.status)
    if (finished) onTourFinish()
  }

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorState onRetry={() => void refetch()} />

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-0">
      <Joyride steps={steps} run={shouldRun} continuous onEvent={handleTourCallback} />

      {/* Shared header — single row: logo · title · tabs · plan badge */}
      <header className="bg-white border-b border-gray-200 px-4 py-2.5 sticky top-0 z-10 md:px-6">
        {/* Row 1: logo + title + plan badge */}
        <div className="flex items-center gap-3">
          <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1 md:hidden" aria-label="Menu">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <img src="/logo.png" alt="FoundTab" className="h-6 w-auto shrink-0 hidden md:block" />
          <h1 className="text-sm font-semibold text-gray-900 shrink-0 md:text-base">{t('dashboard_title')}</h1>
          <PlanBadge plan={plan} subscriptionEndsAt={subscriptionEndsAt} />
          {/* Desktop: tabs inline */}
          <div className="hidden md:flex gap-1 overflow-x-auto scrollbar-hide flex-1 min-w-0">
            {([Tab.OVERVIEW, Tab.TARGETS, ...(canUseFeature('dashboard.stock_values') ? [Tab.STOCK, Tab.GOODS] : [])] as Tab[]).map((tabKey) => (
              <button
                key={tabKey}
                onClick={() => setTab(tabKey)}
                className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === tabKey ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-600'
                }`}
              >
                {tabKey === Tab.OVERVIEW ? t('dashboard_overview') : tabKey === Tab.TARGETS ? t('dashboard_tabTargets') : tabKey === Tab.STOCK ? t('dashboard_stock') : t('dashboard_finishedGoods')}
              </button>
            ))}
          </div>
          <div className="flex-1 md:hidden" />
          {lowStockCount > 0 && (
            <button
              onClick={() => setTab(Tab.STOCK)}
              className="shrink-0 flex items-center gap-1 text-xs bg-red-100 text-red-600 px-2 py-1 rounded-full font-medium"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 100 18A9 9 0 0012 3z" />
              </svg>
              <span className="hidden md:inline">{t('dashboard_lowStockBadge').replace('{n}', String(lowStockCount))}</span>
              <span className="md:hidden">{lowStockCount}</span>
            </button>
          )}
        </div>
        {/* Row 2: mobile-only tabs */}
        <div className="flex gap-1 overflow-x-auto scrollbar-hide mt-2 md:hidden -mx-1">
          {([Tab.OVERVIEW, Tab.TARGETS, ...(canUseFeature('dashboard.stock_values') ? [Tab.STOCK, Tab.GOODS] : [])] as Tab[]).map((tabKey) => (
            <button
              key={tabKey}
              onClick={() => setTab(tabKey)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === tabKey ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {tabKey === Tab.OVERVIEW ? t('dashboard_overview') : tabKey === Tab.TARGETS ? t('dashboard_tabTargets') : tabKey === Tab.STOCK ? t('dashboard_stock') : t('dashboard_finishedGoods')}
            </button>
          ))}
        </div>
      </header>

      {/* Mobile content */}
      <div className="md:hidden p-4 space-y-4" data-tour="dashboard-summary">
        {d.showChecklist && <SetupChecklist status={d.checklistStatus} />}
        {tab === Tab.OVERVIEW && <MobileOverview d={d} navigate={navigate} t={t} canUseFeature={canUseFeature} chartDays={chartDays} />}
        {tab === Tab.TARGETS && (
          <TargetsSection
            targets={d.targets}
            daily={d.daily}
            monthly={d.monthly}
            token={token}
            onSaved={() => void qc.invalidateQueries({ queryKey: ['dashboard'] })}
            t={t}
          />
        )}
        {tab === Tab.STOCK && <StockList items={d.stock} onNavigate={() => navigate('/stock-movements')} t={t} />}
        {tab === Tab.GOODS && <FinishedGoodsList items={d.finishedGoods} onNavigate={() => navigate('/productions/new')} t={t} />}
      </div>

      {/* Desktop content */}
      <div className="hidden md:block p-6 space-y-6" data-tour="dashboard-summary">
        {d.showChecklist && (
          <div className="max-w-2xl">
            <SetupChecklist status={d.checklistStatus} />
          </div>
        )}

        {tab === Tab.STOCK && <StockList items={d.stock} onNavigate={() => navigate('/stock-movements')} t={t} />}
        {tab === Tab.GOODS && <FinishedGoodsList items={d.finishedGoods} onNavigate={() => navigate('/productions/new')} t={t} />}
        {tab === Tab.TARGETS && (
          <TargetsSection
            targets={d.targets}
            daily={d.daily}
            monthly={d.monthly}
            token={token}
            onSaved={() => void qc.invalidateQueries({ queryKey: ['dashboard'] })}
            t={t}
          />
        )}

        {tab === Tab.OVERVIEW && (
          <>
            {d.monthly.pendingOrders > 0 && (
              <button
                onClick={() => navigate('/orders')}
                className="w-full bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-left flex items-center justify-between"
              >
                <p className="text-sm font-medium text-amber-800">
                  {t('dashboard_pendingAction').replace('{n}', String(d.monthly.pendingOrders))}
                </p>
                <svg className="w-4 h-4 text-amber-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            )}

            {/* Sales chart */}
            {chartDays.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-4">{t('dashboard_salesChartTitle')}</p>
                <SalesBarChart days={chartDays} />
              </div>
            )}

            {/* Row 1: Daily + Monthly metrics */}
            <div className="grid grid-cols-3 gap-4">
              <MetricPair
                label={t('dashboard_dailySales')}
                dailyValue={d.daily.sales}
                monthlyLabel={t('dashboard_monthlySales')}
                monthlyValue={d.monthly.sales}
                color="sky"
              />
              <MetricPair
                label={t('dashboard_dailyPurchases')}
                dailyValue={d.daily.purchases}
                monthlyLabel={t('dashboard_monthlyPurchases')}
                monthlyValue={d.monthly.purchases}
                color="violet"
              />
              <MetricPair
                label={t('dashboard_dailyGrossProfit')}
                dailyValue={d.daily.grossProfit}
                monthlyLabel={t('dashboard_monthlyGrossProfit')}
                monthlyValue={d.monthly.grossProfit}
                color="emerald"
                signed
              />
            </div>

            {/* Total paid vs unpaid */}
            {d.orderBalance && (d.orderBalance.totalPaid > 0 || d.orderBalance.totalOwed > 0) && (
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => navigate('/orders?paymentFilter=paid')}
                  className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:border-emerald-300 hover:shadow-sm transition-all"
                >
                  <p className="text-xs text-gray-500 font-medium">{t('dashboard_totalPaid')}</p>
                  <p className="text-2xl font-bold mt-1.5 text-emerald-600">RM {centsToRm(d.orderBalance.totalPaid)}</p>
                </button>
                <button
                  onClick={() => navigate('/orders?paymentFilter=unpaid')}
                  className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:border-amber-300 hover:shadow-sm transition-all"
                >
                  <p className="text-xs text-gray-500 font-medium">{t('dashboard_totalOwed')}</p>
                  <p className={`text-2xl font-bold mt-1.5 ${d.orderBalance.totalOwed > 0 ? 'text-amber-600' : 'text-gray-900'}`}>RM {centsToRm(d.orderBalance.totalOwed)}</p>
                </button>
              </div>
            )}

            {/* Row 2: Value cards */}
            <div className={`grid gap-4 ${canUseFeature('dashboard.stock_values') ? 'grid-cols-4' : 'grid-cols-2'}`}>
              {canUseFeature('dashboard.stock_values') && (
                <>
                  <ValueCard label={t('dashboard_readyStockValue')} value={d.values.readyStockValue} color="emerald" />
                  <ValueCard label={t('dashboard_rawMaterialValue')} value={d.values.rawMaterialValue} color="sky" />
                </>
              )}
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <p className="text-xs text-gray-500 font-medium">{t('dashboard_orders')}</p>
                <p className="text-2xl font-bold mt-1.5 text-gray-900">{d.monthly.totalOrders}</p>
                {d.monthly.pendingOrders > 0 && (
                  <p className="text-xs text-amber-600 mt-0.5">{d.monthly.pendingOrders} {t('dashboard_pending')}</p>
                )}
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <p className="text-xs text-gray-500 font-medium">{t('dashboard_margin')}</p>
                <p className="text-2xl font-bold mt-1.5 text-gray-900">{d.monthly.grossMargin.toFixed(1)}%</p>
              </div>
            </div>

            {/* Row 2b: Average Check */}
            {canUseFeature('dashboard.avg_check') && (
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white rounded-xl border border-gray-200 p-5">
                  <p className="text-xs text-gray-500 font-medium">{t('dashboard_avgCheck')}</p>
                  <p className="text-2xl font-bold mt-1.5 text-brand-700">
                    {d.avgCheck.perOrder !== null ? `RM ${centsToRm(d.avgCheck.perOrder)}` : '—'}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">{t('dashboard_avgCheckDesc')}</p>
                  {d.targets.avgCheck !== null && d.avgCheck.perOrder !== null && (
                    <p className={`text-xs font-medium mt-1 ${d.avgCheck.perOrder >= d.targets.avgCheck ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {t('dashboard_target')}: RM {centsToRm(d.targets.avgCheck)}
                    </p>
                  )}
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-5">
                  <p className="text-xs text-gray-500 font-medium">{t('dashboard_avgPerCover')}</p>
                  <p className="text-2xl font-bold mt-1.5 text-brand-700">
                    {d.avgCheck.perCover !== null ? `RM ${centsToRm(d.avgCheck.perCover)}` : '—'}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">{t('dashboard_avgPerCoverDesc')}</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-5">
                  <p className="text-xs text-gray-500 font-medium">{t('dashboard_coversThisMonth')}</p>
                  <p className="text-2xl font-bold mt-1.5 text-gray-900">{d.avgCheck.monthlyCoversTotal || '—'}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{d.avgCheck.monthlyOrderCount} {t('dashboard_orders')}</p>
                </div>
              </div>
            )}

            {/* Row 3: Stock + Finished goods tables */}
            {canUseFeature('dashboard.stock_values') && (
              <div className="grid grid-cols-2 gap-6">
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-gray-700">{t('dashboard_stock')}</h2>
                    <button onClick={() => navigate('/stock-movements')} className="text-xs text-brand-600 font-medium hover:underline">
                      {t('dashboard_viewStockHistory')}
                    </button>
                  </div>
                  <DesktopStockTable items={d.stock} t={t} />
                </section>
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-gray-700">{t('dashboard_finishedGoods')}</h2>
                    <button onClick={() => navigate('/productions/new')} className="text-xs text-brand-600 font-medium hover:underline">
                      {t('dashboard_logNewProduction')}
                    </button>
                  </div>
                  <DesktopFinishedGoodsTable items={d.finishedGoods} t={t} />
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ── Targets section ─────────────────────────────────────────────────────────

type TargetsSectionProps = {
  targets: DashboardTargets
  daily: { sales: number; purchases: number }
  monthly: { sales: number; purchases: number }
  token: string | null | undefined
  onSaved: () => void
  t: (key: TranslationKey) => string
}

function TargetsSection({ targets, daily, monthly, token, onSaved, t }: TargetsSectionProps) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    salesDaily: targets.salesDaily !== null ? (targets.salesDaily / 100).toFixed(2) : '',
    salesMonthly: targets.salesMonthly !== null ? (targets.salesMonthly / 100).toFixed(2) : '',
    purchasesDaily: targets.purchasesDaily !== null ? (targets.purchasesDaily / 100).toFixed(2) : '',
    purchasesMonthly: targets.purchasesMonthly !== null ? (targets.purchasesMonthly / 100).toFixed(2) : '',
    avgCheck: targets.avgCheck !== null ? (targets.avgCheck / 100).toFixed(2) : '',
  })

  const { mutate, isPending, error } = useMutation({
    mutationFn: (payload: DashboardTargets) =>
      apiFetch('/api/v1/targets', {
        method: 'PUT',
        token: token ?? undefined,
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setEditing(false)
      onSaved()
    },
  })

  function handleSave() {
    mutate({
      salesDaily: form.salesDaily ? Math.round(parseFloat(form.salesDaily) * 100) : null,
      salesMonthly: form.salesMonthly ? Math.round(parseFloat(form.salesMonthly) * 100) : null,
      purchasesDaily: form.purchasesDaily ? Math.round(parseFloat(form.purchasesDaily) * 100) : null,
      purchasesMonthly: form.purchasesMonthly ? Math.round(parseFloat(form.purchasesMonthly) * 100) : null,
      avgCheck: form.avgCheck ? Math.round(parseFloat(form.avgCheck) * 100) : null,
    })
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-gray-700">{t('dashboard_targets')}</h2>
        <button
          onClick={() => {
            setForm({
              salesDaily: targets.salesDaily !== null ? (targets.salesDaily / 100).toFixed(2) : '',
              salesMonthly: targets.salesMonthly !== null ? (targets.salesMonthly / 100).toFixed(2) : '',
              purchasesDaily: targets.purchasesDaily !== null ? (targets.purchasesDaily / 100).toFixed(2) : '',
              purchasesMonthly: targets.purchasesMonthly !== null ? (targets.purchasesMonthly / 100).toFixed(2) : '',
              avgCheck: targets.avgCheck !== null ? (targets.avgCheck / 100).toFixed(2) : '',
            })
            setEditing(true)
          }}
          className="text-xs text-brand-600 font-medium hover:underline"
        >
          {targets.salesDaily === null && targets.salesMonthly === null
            ? t('dashboard_setTargets')
            : t('dashboard_editTargets')}
        </button>
      </div>

      {editing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <TargetInput label={t('dashboard_salesDailyTarget')} value={form.salesDaily} onChange={(v) => setForm((f) => ({ ...f, salesDaily: v }))} />
            <TargetInput label={t('dashboard_salesMonthlyTarget')} value={form.salesMonthly} onChange={(v) => setForm((f) => ({ ...f, salesMonthly: v }))} />
            <TargetInput label={t('dashboard_purchasesDailyTarget')} value={form.purchasesDaily} onChange={(v) => setForm((f) => ({ ...f, purchasesDaily: v }))} />
            <TargetInput label={t('dashboard_purchasesMonthlyTarget')} value={form.purchasesMonthly} onChange={(v) => setForm((f) => ({ ...f, purchasesMonthly: v }))} />
            <TargetInput label={t('dashboard_avgCheckTarget')} value={form.avgCheck} onChange={(v) => setForm((f) => ({ ...f, avgCheck: v }))} />
          </div>
          {error && <p className="text-xs text-red-600">Failed to save targets.</p>}
          <div className="flex gap-3">
            <button
              onClick={handleSave}
              disabled={isPending}
              className="bg-brand-500 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {isPending ? '...' : t('dashboard_saveTargets')}
            </button>
            <button
              onClick={() => setEditing(false)}
              className="text-sm text-gray-500 font-medium px-4 py-2 rounded-lg hover:bg-gray-100 transition-colors"
            >
              {t('dashboard_cancelTargets')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <TargetMeter label={t('dashboard_salesDailyTarget')} actual={daily.sales} target={targets.salesDaily} t={t} />
          <TargetMeter label={t('dashboard_salesMonthlyTarget')} actual={monthly.sales} target={targets.salesMonthly} t={t} />
          <TargetMeter label={t('dashboard_purchasesDailyTarget')} actual={daily.purchases} target={targets.purchasesDaily} t={t} />
          <TargetMeter label={t('dashboard_purchasesMonthlyTarget')} actual={monthly.purchases} target={targets.purchasesMonthly} t={t} />
        </div>
      )}
    </div>
  )
}

function TargetInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">{label}</label>
      <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-brand-300">
        <span className="px-2.5 text-xs text-gray-400 bg-gray-50 border-r border-gray-200 py-2">RM</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0.00"
          className="flex-1 px-3 py-2 text-sm text-gray-900 outline-none"
        />
      </div>
    </div>
  )
}

function TargetMeter({ label, actual, target, t }: { label: string; actual: number; target: number | null; t: (key: TranslationKey) => string }) {
  if (target === null || target === 0) {
    return (
      <div className="bg-slate-50 rounded-lg p-3">
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-base font-bold text-gray-900 mt-1">RM {centsToRm(actual)}</p>
        <p className="text-xs text-gray-400 mt-1">{t('dashboard_noTargetSet')}</p>
      </div>
    )
  }
  const pct = Math.min((actual / target) * 100, 100)
  const isOver = actual >= target

  return (
    <div className="bg-slate-50 rounded-lg p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-base font-bold mt-1 ${isOver ? 'text-emerald-600' : 'text-gray-900'}`}>
        RM {centsToRm(actual)}
        <span className="text-xs font-normal text-gray-400 ml-1">/ RM {centsToRm(target)}</span>
      </p>
      <div className="mt-2 h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${isOver ? 'bg-emerald-500' : 'bg-brand-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-gray-400 mt-1">{pct.toFixed(1)}%</p>
    </div>
  )
}

// ── Desktop components ───────────────────────────────────────────────────────

function MetricPair({
  label, dailyValue, monthlyLabel, monthlyValue, color, signed,
}: {
  label: string
  dailyValue: number
  monthlyLabel: string
  monthlyValue: number
  color: 'sky' | 'emerald' | 'violet'
  signed?: boolean
}) {
  const colorMap = { sky: 'text-brand-600', emerald: 'text-emerald-600', violet: 'text-violet-600' }
  const signedColor = signed
    ? monthlyValue >= 0 ? 'text-emerald-600' : 'text-red-600'
    : colorMap[color]
  const dailySignedColor = signed
    ? dailyValue >= 0 ? 'text-emerald-600' : 'text-red-600'
    : colorMap[color]
  const monthName = new Date().toLocaleDateString('en-MY', { month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' })

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="p-5">
        <p className="text-xs text-gray-400 font-medium">{label}</p>
        <p className={`text-2xl font-bold mt-1 ${dailySignedColor}`}>RM {centsToRm(dailyValue)}</p>
      </div>
      <div className="border-t border-gray-200 bg-gray-50 p-5">
        <p className="text-xs text-gray-400 font-medium">{monthlyLabel} <span className="text-gray-300">·</span> <span className="text-gray-400">{monthName}</span></p>
        <p className={`text-lg font-bold mt-0.5 ${signedColor}`}>RM {centsToRm(monthlyValue)}</p>
      </div>
    </div>
  )
}

function ValueCard({ label, value, color }: { label: string; value: number; color: 'sky' | 'emerald' }) {
  const colorClass = color === 'emerald' ? 'text-emerald-600' : 'text-brand-600'
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <p className="text-xs text-gray-500 font-medium">{label}</p>
      <p className={`text-2xl font-bold mt-1.5 ${colorClass}`}>RM {centsToRm(value)}</p>
    </div>
  )
}

function DesktopStockTable({ items, t }: { items: StockItem[]; t: (key: TranslationKey) => string }) {
  const [page, setPage] = useState(1)
  const low = items.filter((i) => i.isLow)
  const ok = items.filter((i) => !i.isLow)
  const sorted = [...low, ...ok]
  if (sorted.length === 0) return <p className="text-sm text-gray-400 py-4">{t('dashboard_noStockRecords')}</p>
  const paged = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  return (
    <div>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">{t('rawMaterials_name')}</th>
              <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500">{t('rawMaterials_quantityOnHand')}</th>
              <th className="px-4 py-2.5 w-12" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {paged.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2.5 text-gray-900 font-medium">{item.name}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{formatQty(item.quantityOnHand, item.baseUnit)}</td>
                <td className="px-4 py-2.5 text-right">
                  {item.isLow && (
                    <span className="text-[10px] font-medium bg-red-100 text-red-600 px-1.5 py-0.5 rounded-full">{t('rawMaterials_low')}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={sorted.length} onPageChange={setPage} />
    </div>
  )
}

function DesktopFinishedGoodsTable({ items, t }: { items: FinishedGoodsItem[]; t: (key: TranslationKey) => string }) {
  const [page, setPage] = useState(1)
  if (items.length === 0) return <p className="text-sm text-gray-400 py-4">{t('dashboard_noFinishedGoods')}</p>
  const paged = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  return (
    <div>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">{t('products_name')}</th>
              <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500">{t('rawMaterials_quantityOnHand')}</th>
              <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500">{t('dashboard_value')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {paged.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2.5 text-gray-900 font-medium">{item.name}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{item.finishedGoodsOnHand} {item.finishedGoodsUnit}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600">
                  {item.salePrice !== null ? `RM ${centsToRm(item.finishedGoodsOnHand * item.salePrice)}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={items.length} onPageChange={setPage} />
    </div>
  )
}

// ── Mobile components ────────────────────────────────────────────────────────

function MobileOverview({
  d, navigate, t, canUseFeature, chartDays,
}: {
  d: DashboardResponse
  navigate: (p: string) => void
  t: (key: TranslationKey) => string
  canUseFeature: (key: string) => boolean
  chartDays: ChartDay[]
}) {
  return (
    <>
      {d.monthly.pendingOrders > 0 && (
        <button
          onClick={() => navigate('/orders')}
          className="w-full bg-amber-50 border border-amber-200 rounded-2xl p-4 text-left"
        >
          <p className="text-sm font-medium text-amber-800">
            {t('dashboard_pendingAction').replace('{n}', String(d.monthly.pendingOrders))}
          </p>
          <p className="text-xs text-amber-600 mt-0.5">{t('dashboard_tapToView')}</p>
        </button>
      )}

      {/* Combined today + this month metric cards */}
      <div className="space-y-3">
        <MobilePairCard
          label={t('dashboard_dailySales')}
          todayValue={d.daily.sales}
          monthValue={d.monthly.sales}
          color="brand"
        />
        <MobilePairCard
          label={t('dashboard_dailyPurchases')}
          todayValue={d.daily.purchases}
          monthValue={d.monthly.purchases}
          color="violet"
        />
        <MobilePairCard
          label={t('dashboard_dailyGrossProfit')}
          todayValue={d.daily.grossProfit}
          monthValue={d.monthly.grossProfit}
          color="emerald"
          signed
        />
      </div>

      {/* Total paid vs unpaid */}
      {d.orderBalance && (d.orderBalance.totalPaid > 0 || d.orderBalance.totalOwed > 0) && (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => navigate('/orders?paymentFilter=paid')} className="text-left bg-white rounded-2xl border border-gray-100 shadow-card p-4 hover:border-emerald-300 transition-colors">
            <p className="text-xs text-gray-500">{t('dashboard_totalPaid')}</p>
            <p className="text-xl font-bold mt-1 text-emerald-600">RM {centsToRm(d.orderBalance.totalPaid)}</p>
          </button>
          <button onClick={() => navigate('/orders?paymentFilter=unpaid')} className="text-left bg-white rounded-2xl border border-gray-100 shadow-card p-4 hover:border-amber-300 transition-colors">
            <p className="text-xs text-gray-500">{t('dashboard_totalOwed')}</p>
            <p className={`text-xl font-bold mt-1 ${d.orderBalance.totalOwed > 0 ? 'text-amber-600' : 'text-gray-900'}`}>RM {centsToRm(d.orderBalance.totalOwed)}</p>
          </button>
        </div>
      )}

      {/* Orders + Margin row */}
      <div className="grid grid-cols-2 gap-3">
        <MobileMetricCard label={t('dashboard_orders')} value={String(d.monthly.totalOrders)}>
          {d.monthly.pendingOrders > 0 && (
            <p className="text-xs text-amber-600 mt-0.5">{d.monthly.pendingOrders} {t('dashboard_pending')}</p>
          )}
        </MobileMetricCard>
        <MobileMetricCard label={t('dashboard_margin')} value={`${d.monthly.grossMargin.toFixed(1)}%`} />
      </div>

      {/* Stock values */}
      {canUseFeature('dashboard.stock_values') && (
        <div className="grid grid-cols-2 gap-3">
          <MobileMetricCard label={t('dashboard_readyStockValue')} value={`RM ${centsToRm(d.values.readyStockValue)}`} valueClass="text-emerald-600" />
          <MobileMetricCard label={t('dashboard_rawMaterialValue')} value={`RM ${centsToRm(d.values.rawMaterialValue)}`} valueClass="text-brand-600" />
        </div>
      )}

      {/* Sales chart */}
      {chartDays.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{t('dashboard_salesChartTitle')}</p>
          <SalesBarChart days={chartDays} />
        </div>
      )}
    </>
  )
}

function MobilePairCard({
  label, todayValue, monthValue, color, signed,
}: {
  label: string
  todayValue: number
  monthValue: number
  color: 'brand' | 'violet' | 'emerald'
  signed?: boolean
}) {
  const t = useT()
  const colorMap = { brand: 'text-brand-600', violet: 'text-violet-600', emerald: 'text-emerald-600' }
  const todayColor = signed ? (todayValue >= 0 ? 'text-emerald-600' : 'text-red-600') : colorMap[color]
  const monthColor = signed ? (monthValue >= 0 ? 'text-emerald-600' : 'text-red-600') : colorMap[color]
  const monthName = new Date().toLocaleDateString('en-MY', { month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' })
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-card flex overflow-hidden">
      <div className="flex-1 p-4">
        <p className="text-xs text-gray-400 font-medium mb-1">{t('dashboard_today')}</p>
        <p className="text-xs text-gray-500 mb-0.5">{label}</p>
        <p className={`text-lg font-bold ${todayColor}`}>RM {centsToRm(todayValue)}</p>
      </div>
      <div className="w-px bg-gray-200 self-stretch" />
      <div className="flex-1 p-4 bg-gray-50">
        <p className="text-xs text-gray-400 font-medium mb-0.5">{t('dashboard_thisMonth')}</p>
        <p className="text-xs text-gray-400 mb-0.5">{monthName}</p>
        <p className={`text-lg font-bold ${monthColor}`}>RM {centsToRm(monthValue)}</p>
      </div>
    </div>
  )
}

function MobileMetricCard({
  label, value, valueClass, children,
}: {
  label: string
  value: string
  valueClass?: string
  children?: React.ReactNode
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-xl font-bold mt-1 ${valueClass ?? 'text-gray-900'}`}>{value}</p>
      {children}
    </div>
  )
}

function StockList({ items, onNavigate, t }: { items: StockItem[]; onNavigate: () => void; t: (key: TranslationKey) => string }) {
  const [page, setPage] = useState(1)
  const sorted = [...items.filter((s) => s.isLow), ...items.filter((s) => !s.isLow)]
  const paged = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const pagedLow = paged.filter((s) => s.isLow)
  const pagedOk = paged.filter((s) => !s.isLow)
  return (
    <div className="space-y-4">
      {pagedLow.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-red-600 uppercase tracking-wide mb-2">{t('dashboard_lowStockHeader')}</p>
          <ul className="space-y-2">
            {pagedLow.map((item) => (
              <li key={item.id} className="bg-white rounded-2xl border border-red-200 p-4 flex justify-between">
                <p className="text-sm font-medium text-gray-900">{item.name}</p>
                <p className="text-sm font-medium text-red-600">{formatQty(item.quantityOnHand, item.baseUnit)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pagedOk.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('dashboard_adequateStock')}</p>
          <ul className="space-y-2">
            {pagedOk.map((item) => (
              <li key={item.id} className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 flex justify-between">
                <p className="text-sm text-gray-800">{item.name}</p>
                <p className="text-sm text-gray-600">{formatQty(item.quantityOnHand, item.baseUnit)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length === 0 && <p className="text-sm text-gray-400 text-center py-8">{t('dashboard_noStockRecords')}</p>}
      <Pagination page={page} pageSize={PAGE_SIZE} total={sorted.length} onPageChange={setPage} />
      <button onClick={onNavigate} className="text-xs text-brand-600 font-medium">{t('dashboard_viewStockHistory')}</button>
    </div>
  )
}

function PlanBadge({ plan, subscriptionEndsAt }: { plan: string; subscriptionEndsAt: string | null }) {
  const t = useT()
  const PLAN_COLOR: Record<string, string> = {
    TRIAL: 'bg-amber-100 text-amber-700',
    STARTER: 'bg-sky-100 text-sky-700',
    GROWTH: 'bg-emerald-100 text-emerald-700',
    ADVANCE: 'bg-violet-100 text-violet-700',
    PRO: 'bg-brand-100 text-brand-700',
  }
  const colorClass = PLAN_COLOR[plan] ?? 'bg-gray-100 text-gray-600'
  const expiryLabel = (() => {
    if (!subscriptionEndsAt) return null
    const d = new Date(subscriptionEndsAt)
    if (isNaN(d.getTime())) return null
    const diff = Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    if (diff < 0) return t('dashboard_planExpired')
    if (diff === 0) return t('dashboard_planExpiresToday')
    if (diff <= 7) return t('dashboard_planDaysLeft').replace('{n}', String(diff))
    return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
  })()
  return (
    <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${colorClass}`}>
      {plan}{expiryLabel ? ` · ${expiryLabel}` : ''}
    </span>
  )
}

function FinishedGoodsList({ items, onNavigate, t }: { items: FinishedGoodsItem[]; onNavigate: () => void; t: (key: TranslationKey) => string }) {
  const [page, setPage] = useState(1)
  const paged = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">{t('dashboard_noFinishedGoods')}</p>
      ) : (
        <ul className="space-y-2">
          {paged.map((item) => (
            <li key={item.id} className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm font-medium text-gray-900">{item.name}</p>
                  {item.salePrice !== null && (
                    <p className="text-xs text-gray-400 mt-0.5">RM {centsToRm(item.salePrice)} {t('dashboard_perUnit')}</p>
                  )}
                </div>
                <p className="text-sm font-semibold text-gray-900">{item.finishedGoodsOnHand} {item.finishedGoodsUnit}</p>
              </div>
              {item.salePrice !== null && (
                <p className="text-xs text-emerald-600 mt-1">{t('dashboard_value')} RM {centsToRm(item.finishedGoodsOnHand * item.salePrice)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={items.length} onPageChange={setPage} />
      <button onClick={onNavigate} className="text-xs text-brand-600 font-medium">{t('dashboard_logNewProduction')}</button>
    </div>
  )
}

// ── Sales bar chart ──────────────────────────────────────────────────────────

function SalesBarChart({ days }: { days: ChartDay[] }) {
  const today = todayMYT()
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const maxSales = Math.max(...days.map((d) => d.sales), 0.01)
  const chartHeight = 80
  const tooltipH = 16
  const svgHeight = chartHeight + tooltipH + 18
  const barGap = 2
  const totalWidth = 300
  const barWidth = Math.max(1, (totalWidth - barGap * (days.length - 1)) / days.length)

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${totalWidth} ${svgHeight}`}
        className="w-full"
        aria-label="Daily sales bar chart"
        onMouseLeave={() => setActiveIdx(null)}
      >
        {days.map((day, i) => {
          const barH = Math.max(2, (day.sales / maxSales) * chartHeight)
          const x = i * (barWidth + barGap)
          const y = tooltipH + chartHeight - barH
          const isToday = day.date === today
          const isActive = activeIdx === i
          const dayNum = parseInt(day.date.slice(8), 10)
          const showLabel = dayNum === 1 || dayNum % 5 === 0 || isToday

          const rmLabel = day.sales > 0
            ? `RM ${day.sales >= 10000000 ? `${(day.sales / 100000).toFixed(0)}k` : (day.sales / 100).toFixed(2)}`
            : null

          // Clamp tooltip so it doesn't overflow left/right edge
          const tooltipW = 36
          const tooltipX = Math.min(Math.max(x + barWidth / 2 - tooltipW / 2, 0), totalWidth - tooltipW)

          return (
            <g
              key={day.date}
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => setActiveIdx(activeIdx === i ? null : i)}
              style={{ cursor: 'pointer' }}
            >
              {/* Invisible hit area covers full column height */}
              <rect x={x} y={tooltipH} width={barWidth} height={chartHeight} fill="transparent" />

              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={1}
                fill={isActive ? '#0284c7' : isToday ? '#0ea5e9' : day.sales > 0 ? '#bae6fd' : '#f1f5f9'}
              />

              {/* Value tooltip above bar */}
              {isActive && rmLabel && (
                <g>
                  <rect x={tooltipX} y={0} width={tooltipW} height={12} rx={3} fill="#1e293b" />
                  <text x={tooltipX + tooltipW / 2} y={8.5} textAnchor="middle" fontSize="6" fill="white" fontWeight="600">
                    {rmLabel}
                  </text>
                </g>
              )}

              {showLabel && (
                <text
                  x={x + barWidth / 2}
                  y={tooltipH + chartHeight + 13}
                  textAnchor="middle"
                  fontSize="7"
                  fill={isToday ? '#0ea5e9' : '#94a3b8'}
                  fontWeight={isToday ? 'bold' : 'normal'}
                >
                  {dayNum}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      <div className="flex justify-between mt-1 px-0.5">
        <span className="text-[10px] text-gray-400">0</span>
        <span className="text-[10px] text-gray-400">RM {maxSales >= 10000000 ? `${(maxSales / 100000).toFixed(0)}k` : (maxSales / 100).toFixed(0)}</span>
      </div>
    </div>
  )
}

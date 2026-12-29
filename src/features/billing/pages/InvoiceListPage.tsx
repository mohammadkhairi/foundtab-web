import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import { env } from '../../../config/env'
import { useT } from '../../../hooks/useT'
import { centsToRm } from '../../../lib/money'

type Invoice = {
  id: string
  invoiceNumber: string
  amount: number
  currency: string
  status: 'PENDING' | 'PAID' | 'VOID'
  description: string | null
  periodStart: string | null
  periodEnd: string | null
  dueDate: string | null
  paidAt: string | null
  createdAt: string
}

type OrgProfile = {
  name: string | null
  address: string | null
  contactNumber: string | null
  plan: string
  billingCycle: 'MONTHLY' | 'YEARLY' | null
  trialEndsAt: string | null
  status: string
  createdAt: string
  nextRenewalAt: string | null
}

const STATUS_STYLES: Record<string, { bg: string; text: string; labelKey: string }> = {
  PENDING: { bg: 'bg-amber-100', text: 'text-amber-700', labelKey: 'billing_statusPending' },
  PAID:    { bg: 'bg-green-100', text: 'text-green-700', labelKey: 'billing_statusPaid' },
  VOID:    { bg: 'bg-gray-100',  text: 'text-gray-500',  labelKey: 'billing_statusVoid' },
}

const PLAN_LABELS: Record<string, string> = {
  TRIAL:   'Free Trial',
  STARTER: 'Starter',
  GROWTH:  'Growth',
  ADVANCE: 'Advance',
  PRO:     'Pro',
}

function fmt(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
}

function getPeriodStart(nextRenewal: string, billingCycle: 'MONTHLY' | 'YEARLY'): Date {
  const d = new Date(nextRenewal)
  if (billingCycle === 'MONTHLY') d.setMonth(d.getMonth() - 1)
  else d.setFullYear(d.getFullYear() - 1)
  return d
}


export default function InvoiceListPage() {
  const { token } = useAuth()
  const { plan, mode, subscriptionEndsAt } = useFeatureFlags()
  const t = useT()

  const { data: orgProfile } = useQuery({
    queryKey: ['org-profile'],
    queryFn: () => apiFetch<OrgProfile>('/api/v1/orgs/profile', { token }),
    enabled: !!token,
  })

  const { data: invoices, isLoading, isError } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => apiFetch<Invoice[]>('/api/v1/invoices', { token }),
    enabled: !!token,
  })

  async function downloadPdf(invoice: Invoice) {
    const res = await fetch(`${env.VITE_API_URL}/api/v1/invoices/${invoice.id}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${invoice.invoiceNumber}.pdf`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (isLoading) return <div className="p-6"><LoadingSpinner /></div>
  if (isError) return <div className="p-6"><ErrorState message="Failed to load invoices." /></div>

  const billingCycle = orgProfile?.billingCycle ?? null
  const isTrial = mode === 'TRIAL'
  const nextRenewal = orgProfile?.nextRenewalAt ?? null

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-6">
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center gap-2">
          <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <h1 className="text-base font-semibold text-gray-900">{t('billing_title')}</h1>
        </div>
      </header>
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-5">
      <h1 className="hidden md:block text-xl font-bold text-gray-900">{t('billing_title')}</h1>

      {/* Subscription summary */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">{t('billing_currentPlan')}</p>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-gray-900">{PLAN_LABELS[plan] ?? plan}</span>
              {billingCycle && (
                <span className="text-xs font-medium bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                  {billingCycle === 'MONTHLY' ? t('billing_everyMonth') : t('billing_everyYear')}
                </span>
              )}
            </div>
          </div>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
            isTrial ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'
          }`}>
            {isTrial ? t('billing_planTrialBadge') : t('billing_planActive')}
          </span>
        </div>

        <div className="border-t border-gray-100 pt-4 grid grid-cols-2 gap-4">
          {isTrial ? (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">{t('billing_trialEnds')}</p>
              <p className={`text-sm font-semibold ${
                subscriptionEndsAt && new Date(subscriptionEndsAt) < new Date(Date.now() + 3 * 86400000)
                  ? 'text-red-600' : 'text-gray-900'
              }`}>
                {subscriptionEndsAt ? fmt(subscriptionEndsAt) : '—'}
              </p>
            </div>
          ) : (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">{t('billing_nextRenewal')}</p>
              <p className="text-sm font-semibold text-gray-900">
                {nextRenewal ? fmt(nextRenewal) : '—'}
              </p>
            </div>
          )}

          {billingCycle && !isTrial && (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">{t('billing_currentPeriod')}</p>
              <p className="text-sm font-semibold text-gray-900">
                {nextRenewal
                  ? `${fmt(getPeriodStart(nextRenewal, billingCycle).toISOString())} – ${fmt(nextRenewal)}`
                  : (billingCycle === 'MONTHLY' ? t('billing_everyMonth') : t('billing_everyYear'))
                }
              </p>
            </div>
          )}
        </div>

        {isTrial && (
          <div className="bg-brand-50 border border-brand-200 rounded-xl px-4 py-3">
            <p className="text-sm text-brand-800 font-medium">{t('billing_upgradeNote')}</p>
            <p className="text-xs text-brand-600 mt-0.5">{t('billing_upgradeDesc')}</p>
          </div>
        )}

        {!isTrial && !nextRenewal && (
          <p className="text-xs text-gray-400">
            {t('billing_noRenewalNote')}
          </p>
        )}
      </div>

      {/* Invoice history */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('billing_invoiceHistory')}</h2>

        {!invoices || invoices.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 py-12 text-center">
            <p className="text-sm text-gray-400">{t('common_noInvoices')}</p>
            <p className="text-xs text-gray-400 mt-1">{t('common_invoicesGenerated')}</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('billing_invoiceNo')}</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('billing_amount')}</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('billing_status')}</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('billing_due')}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const s = STATUS_STYLES[inv.status] ?? STATUS_STYLES.PENDING
                  return (
                    <tr key={inv.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{inv.invoiceNumber}</p>
                        {inv.description && <p className="text-xs text-gray-400 mt-0.5">{inv.description}</p>}
                        {inv.periodStart && inv.periodEnd && (
                          <p className="text-xs text-gray-400">{fmt(inv.periodStart)} – {fmt(inv.periodEnd)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {inv.currency} {centsToRm(inv.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
                          {t(s.labelKey as Parameters<typeof t>[0])}
                        </span>
                        {inv.paidAt && (
                          <p className="text-xs text-gray-400 mt-0.5">{t('billing_paidOn')} {fmt(inv.paidAt)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">{fmt(inv.dueDate)}</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => void downloadPdf(inv)}
                          className="text-xs font-medium text-brand-600 hover:text-brand-800 border border-brand-200 rounded-lg px-2.5 py-1 hover:bg-brand-50 transition-colors"
                        >
                          {t('billing_pdfDownload')}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
    </div>
  )
}

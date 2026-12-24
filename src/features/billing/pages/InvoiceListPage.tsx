import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import { env } from '../../../config/env'

type Invoice = {
  id: string
  invoiceNumber: string
  amount: string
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
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  PENDING: { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Pending' },
  PAID:    { bg: 'bg-green-100', text: 'text-green-700', label: 'Paid' },
  VOID:    { bg: 'bg-gray-100',  text: 'text-gray-500',  label: 'Void' },
}

const PLAN_LABELS: Record<string, string> = {
  TRIAL:   'Free Trial',
  STARTER: 'Starter',
  GROWTH:  'Growth',
  ADVANCE: 'Advance',
  PRO:     'Pro',
}

function fmt(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
}

function nextRenewalDate(invoices: Invoice[], billingCycle: 'MONTHLY' | 'YEARLY' | null): string | null {
  const paid = invoices.filter((inv) => inv.status === 'PAID' && inv.periodEnd)
  if (!paid.length) return null
  paid.sort((a, b) => new Date(b.periodEnd!).getTime() - new Date(a.periodEnd!).getTime())
  const latestEnd = paid[0].periodEnd!
  const d = new Date(latestEnd)
  if (billingCycle === 'YEARLY') d.setFullYear(d.getFullYear() + 1)
  else d.setMonth(d.getMonth() + 1)
  return d.toISOString()
}

export default function InvoiceListPage() {
  const { token } = useAuth()
  const { plan, subscriptionEndsAt } = useFeatureFlags()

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
  const isTrial = plan === 'TRIAL'
  const nextRenewal = invoices ? nextRenewalDate(invoices, billingCycle) : null

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-5">
      <h1 className="text-xl font-bold text-gray-900">Billing</h1>

      {/* Subscription summary */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Current plan</p>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-gray-900">{PLAN_LABELS[plan] ?? plan}</span>
              {billingCycle && (
                <span className="text-xs font-medium bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                  {billingCycle === 'MONTHLY' ? 'Monthly' : 'Yearly'}
                </span>
              )}
            </div>
          </div>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
            isTrial ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'
          }`}>
            {isTrial ? 'Trial' : 'Active'}
          </span>
        </div>

        <div className="border-t border-gray-100 pt-4 grid grid-cols-2 gap-4">
          {isTrial ? (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">Trial ends</p>
              <p className={`text-sm font-semibold ${
                subscriptionEndsAt && new Date(subscriptionEndsAt) < new Date(Date.now() + 3 * 86400000)
                  ? 'text-red-600' : 'text-gray-900'
              }`}>
                {subscriptionEndsAt ? fmt(subscriptionEndsAt) : '—'}
              </p>
            </div>
          ) : (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">Next renewal</p>
              <p className="text-sm font-semibold text-gray-900">
                {nextRenewal ? fmt(nextRenewal) : '—'}
              </p>
            </div>
          )}

          {billingCycle && !isTrial && (
            <div>
              <p className="text-xs text-gray-400 mb-0.5">Billing cycle</p>
              <p className="text-sm font-semibold text-gray-900">
                {billingCycle === 'MONTHLY' ? 'Every month' : 'Every year'}
              </p>
            </div>
          )}
        </div>

        {isTrial && (
          <div className="bg-brand-50 border border-brand-200 rounded-xl px-4 py-3">
            <p className="text-sm text-brand-800 font-medium">Upgrade to keep access after your trial</p>
            <p className="text-xs text-brand-600 mt-0.5">Contact us to subscribe to a paid plan.</p>
          </div>
        )}

        {!isTrial && !nextRenewal && (
          <p className="text-xs text-gray-400">
            Renewal date will appear here after your first invoice is generated.
          </p>
        )}
      </div>

      {/* Invoice history */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Invoice history</h2>

        {!invoices || invoices.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 py-12 text-center">
            <p className="text-sm text-gray-400">No invoices yet.</p>
            <p className="text-xs text-gray-400 mt-1">Invoices are generated when your subscription renews.</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Invoice</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Due</th>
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
                        {inv.currency} {parseFloat(inv.amount).toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
                          {s.label}
                        </span>
                        {inv.paidAt && (
                          <p className="text-xs text-gray-400 mt-0.5">Paid {fmt(inv.paidAt)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">{fmt(inv.dueDate)}</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => void downloadPdf(inv)}
                          className="text-xs font-medium text-brand-600 hover:text-brand-800 border border-brand-200 rounded-lg px-2.5 py-1 hover:bg-brand-50 transition-colors"
                        >
                          PDF ↓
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
  )
}

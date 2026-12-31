import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import { useT } from '../../../hooks/useT'
import { useFormatDate } from '../../../hooks/useFormatDate'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { centsToRm, formatRm } from '../../../lib/money'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { todayMYT } from '../../../lib/date'

type OrderItem = {
  itemName: string
  itemType: string | null
  productId: string | null
  quantity: string
  pricePerUnit: number
  totalPrice: number
}

type OrderPayment = {
  id: string
  amount: number
  paymentMethod: string | null
  notes: string | null
  paidAt: string
  createdAt: string
}

type Order = {
  id: string
  customerName: string | null
  customerPhone: string | null
  customerAddress: string | null
  status: string
  channel: string
  fulfillmentType: 'STOCK' | 'PRODUCE'
  fulfillmentDate: string | null
  totalAmount: number | null
  discount: number | null
  totalDiscountedPrice: number | null
  deliveryFee: number | null
  deliveryMethod: string | null
  amountPaid: number | null
  paymentMethod: string | null
  notes: string | null
  covers: number | null
  items: OrderItem[]
  payments: OrderPayment[]
  createdAt: string
}

type LinkedProduction = {
  id: string
  status: string
  batchCount: string
  createdAt: string
}

type StockCheckItem = {
  productId: string
  productName: string
  needed: number
  available: number
  sufficient: boolean
}

type StockCheck = {
  sufficient: boolean
  items: StockCheckItem[]
}

type OrgProfile = {
  name: string | null
  address: string | null
  contactNumber: string | null
}

const STATUS_FLOW: Record<string, string> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'PROCESSING',
  PROCESSING: 'READY',
  READY: 'DELIVERED',
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  CONFIRMED: 'bg-brand-100 text-brand-700',
  PROCESSING: 'bg-purple-100 text-purple-700',
  READY: 'bg-emerald-100 text-emerald-700',
  DELIVERED: 'bg-gray-100 text-gray-600',
  CANCELLED: 'bg-red-100 text-red-600',
}

export default function OrderDetailPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { token, refreshToken } = useAuth()
  const t = useT()
  const { formatDateTime, formatDate } = useFormatDate()
  const queryClient = useQueryClient()
  const { canUseFeature } = useFeatureFlags()
  const [statusError, setStatusError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [pendingStatus, setPendingStatus] = useState<string | null>(null)
  const [addressCopied, setAddressCopied] = useState(false)
  const [showPaymentForm, setShowPaymentForm] = useState(false)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [paymentDate, setPaymentDate] = useState('')
  const [paymentNotes, setPaymentNotes] = useState('')
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [showPaymentHistory, setShowPaymentHistory] = useState(false)

  const STATUS_LABELS: Record<string, string> = {
    PENDING: t('orders_pending'),
    CONFIRMED: t('orders_confirmed'),
    PROCESSING: t('orders_preparing'),
    READY: t('orders_ready'),
    DELIVERED: t('orders_delivered'),
    CANCELLED: t('orders_cancelled'),
  }

  const NEXT_LABELS: Record<string, string> = {
    PENDING: t('orders_nextLabel_pending'),
    CONFIRMED: t('orders_nextLabel_confirmed'),
    PROCESSING: t('orders_nextLabel_preparing'),
    READY: t('orders_nextLabel_ready'),
  }

  const { data: order, isLoading, isError, refetch } = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<Order>(`/api/v1/orders/${id}`, { token }),
    enabled: !!token && !!id,
  })

  const { data: linkedProductionsData } = useQuery({
    queryKey: ['productions', 'by-order', id],
    queryFn: () => apiFetch<{ items: LinkedProduction[] }>(`/api/v1/productions?orderId=${id}`, { token }),
    enabled: !!token && !!id && order?.fulfillmentType === 'PRODUCE',
  })

  const activeStatuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY']
  const { data: stockCheck } = useQuery({
    queryKey: ['order-stock-check', id],
    queryFn: () => apiFetch<StockCheck>(`/api/v1/orders/${id}/stock-check`, { token }),
    enabled: !!token && !!id && order?.fulfillmentType === 'PRODUCE' && activeStatuses.includes(order?.status ?? ''),
    refetchInterval: 30_000,
  })

  const { data: orgProfile } = useQuery({
    queryKey: ['org-profile'],
    queryFn: () => apiFetch<OrgProfile>('/api/v1/orgs/profile', { token }),
    enabled: !!token,
  })

  async function updateStatus(status: string) {
    const freshToken = await refreshToken()
    if (!freshToken) { setStatusError(t('orders_errorUpdate')); return }
    setIsPending(true)
    setStatusError(null)
    try {
      await apiFetch(`/api/v1/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        token: freshToken,
      })
      void queryClient.invalidateQueries({ queryKey: ['order', id] })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      void queryClient.invalidateQueries({ queryKey: ['orders-counts'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-sales-chart'] })
      void queryClient.invalidateQueries({ queryKey: ['production-queue'] })
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : t('orders_errorUpdate'))
    } finally {
      setIsPending(false)
    }
  }

  async function cancelOrder() {
    const freshToken = await refreshToken()
    if (!freshToken) return
    setCancelling(true)
    try {
      await apiFetch(`/api/v1/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELLED' }),
        token: freshToken,
      })
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      void queryClient.invalidateQueries({ queryKey: ['orders-counts'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-sales-chart'] })
      void queryClient.invalidateQueries({ queryKey: ['production-queue'] })
      navigate('/orders')
    } finally {
      setCancelling(false)
      setShowCancelModal(false)
    }
  }

  async function submitPayment() {
    const freshToken = await refreshToken()
    if (!freshToken) return
    const cents = Math.round(parseFloat(paymentAmount) * 100)
    if (!cents || cents <= 0) { setPaymentError('Enter a valid amount'); return }
    setPaymentSaving(true)
    setPaymentError(null)
    try {
      await apiFetch(`/api/v1/orders/${id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: cents,
          ...(paymentMethod ? { paymentMethod } : {}),
          ...(paymentDate ? { paidAt: paymentDate } : {}),
          ...(paymentNotes ? { notes: paymentNotes } : {}),
        }),
        token: freshToken,
      })
      void queryClient.invalidateQueries({ queryKey: ['order', id] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-sales-chart'] })
      setShowPaymentForm(false)
      setPaymentAmount('')
      setPaymentMethod('')
      setPaymentDate('')
      setPaymentNotes('')
    } catch (err) {
      setPaymentError(err instanceof ApiError ? err.message : 'Failed to record payment')
    } finally {
      setPaymentSaving(false)
    }
  }

  function downloadCSV() {
    if (!order) return
    const rows: string[][] = [
      ['Order ID', order.id],
      ['Customer', order.customerName ?? ''],
      ['Phone', order.customerPhone ?? ''],
      ['Address', order.customerAddress ?? ''],
      ['Date', order.fulfillmentDate ?? order.createdAt.slice(0, 10)],
      ['Status', order.status],
      [],
      ['Item', 'Qty', 'Unit Price (RM)', 'Total (RM)'],
      ...order.items.map((item) => [
        item.itemName,
        parseFloat(item.quantity).toString(),
        (item.pricePerUnit / 100).toFixed(2),
        (item.totalPrice / 100).toFixed(2),
      ]),
      [],
      ['Total Amount', '', '', finalTotal != null ? (finalTotal / 100).toFixed(2) : ''],
      ['Amount Paid', '', '', order.amountPaid != null ? (order.amountPaid / 100).toFixed(2) : ''],
    ]
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `order-${order.id.slice(0, 8)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }


  function copyAddress() {
    if (!order?.customerAddress) return
    void navigator.clipboard.writeText(order.customerAddress).then(() => {
      setAddressCopied(true)
      setTimeout(() => setAddressCopied(false), 2000)
    })
  }

  function handlePrint() {
    window.print()
  }

  if (isLoading) return <LoadingSpinner />
  if (isError || !order) return <ErrorState onRetry={() => void refetch()} />

  const safePhone = order.customerPhone && /^[+\d\s()\\-]+$/.test(order.customerPhone) ? order.customerPhone : null

  const nextStatus = STATUS_FLOW[order.status]
  const statusColorClass = STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-600'
  const isProduceOrder = order.fulfillmentType === 'PRODUCE'
  const linkedProductions = linkedProductionsData?.items ?? []

  // totalAmount = items subtotal; grand total = (totalDiscountedPrice ?? totalAmount) + deliveryFee
  const afterDiscount = order.totalDiscountedPrice ?? order.totalAmount
  const finalTotal = afterDiscount != null ? afterDiscount + (order.deliveryFee ?? 0) : null
  const totalNum = finalTotal != null ? finalTotal / 100 : null
  const payments = order.payments ?? []
  const totalPaidCents = payments.length > 0
    ? payments.reduce((s, p) => s + p.amount, 0)
    : (order.amountPaid ?? 0)
  const paidNum = totalPaidCents / 100
  const balance = totalNum !== null ? totalNum - paidNum : null
  const isFullyPaid = balance !== null && balance <= 0
  const canRecordPayment = !['CANCELLED', 'PAID'].includes(order.status) && !isFullyPaid && finalTotal != null

  const PAYMENT_METHOD_LABELS: Record<string, string> = {
    CASH: t('orders_paymentCash'),
    CARD: t('orders_paymentCard'),
    ONLINE: t('orders_paymentOnline'),
    TRANSFER: t('orders_paymentTransfer'),
  }

  const paymentSection = (
    <div className="border-t border-gray-100 pt-3 space-y-2">
      {/* Payment history */}
      {payments.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{t('orders_paymentHistory')}</p>
          {payments.map((p) => (
            <div key={p.id} className="flex items-start justify-between text-sm gap-2">
              <div>
                <p className="text-gray-900 font-medium tabular-nums">RM {centsToRm(p.amount)}</p>
                <p className="text-xs text-gray-400">{formatDate(p.paidAt)}{p.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[p.paymentMethod] ?? p.paymentMethod}` : ''}</p>
              </div>
            </div>
          ))}
          <div className="flex justify-between text-sm pt-1 border-t border-gray-100">
            <p className="text-gray-500">{isFullyPaid ? t('orders_paidInFull') : t('orders_remainingBalance')}</p>
            <p className={`font-semibold tabular-nums ${isFullyPaid ? 'text-emerald-600' : 'text-amber-600'}`}>
              {isFullyPaid ? '' : `RM ${formatRm(balance!)}`}
            </p>
          </div>
        </div>
      ) : (order.amountPaid !== null || order.paymentMethod || balance !== null) ? (
        // Legacy: no payment records yet, show the flat amountPaid from order
        <div className="space-y-1">
          {order.amountPaid !== null && (
            <div className="flex justify-between text-sm">
              <p className="text-gray-500">{t('orders_amountPaid')}</p>
              <p className="text-gray-900 font-medium tabular-nums">RM {centsToRm(order.amountPaid)}</p>
            </div>
          )}
          {order.paymentMethod && (
            <div className="flex justify-between text-sm">
              <p className="text-gray-500">{t('orders_payment')}</p>
              <p className="text-gray-900 font-medium">{PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
            </div>
          )}
          {balance !== null && (
            <div className="flex justify-between text-sm">
              <p className="text-gray-500">{t('orders_balance')}</p>
              <p className={`font-semibold tabular-nums ${balance > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {balance > 0 ? `RM ${formatRm(balance)}` : t('orders_paidInFull')}
              </p>
            </div>
          )}
        </div>
      ) : null}

      {/* Payment history button — only when payment records exist */}
      {payments.length > 0 && (
        <button
          onClick={() => setShowPaymentHistory(true)}
          className="flex items-center gap-1.5 text-xs text-brand-600 font-medium hover:underline"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {t('orders_paymentHistory')}
        </button>
      )}

      {/* Record payment button + inline form */}
      {canRecordPayment && !showPaymentForm && (
        <button
          onClick={() => {
            setPaymentAmount(balance != null ? formatRm(balance) : '')
            setPaymentDate(todayMYT())
            setShowPaymentForm(true)
          }}
          className="w-full text-sm font-medium text-brand-600 border border-brand-200 rounded-lg px-3 py-2 hover:bg-brand-50 transition-colors"
        >
          + {t('orders_recordPayment')}
        </button>
      )}

      {showPaymentForm && (
        <div className="bg-brand-50 border border-brand-200 rounded-xl p-3 space-y-2">
          <p className="text-xs font-semibold text-brand-800">{t('orders_recordPayment')}</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-gray-500 mb-0.5 block">{t('orders_paymentAmountLabel')}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-300"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-0.5 block">{t('orders_paymentDateLabel')}</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-300 bg-white"
          >
            <option value="">{t('orders_paymentMethodLabel')} (optional)</option>
            <option value="CASH">{t('orders_paymentCash')}</option>
            <option value="ONLINE">{t('orders_paymentOnline')}</option>
            <option value="CARD">{t('orders_paymentCard')}</option>
            <option value="TRANSFER">{t('orders_paymentTransfer')}</option>
          </select>
          {paymentError && <p className="text-xs text-red-600">{paymentError}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => void submitPayment()}
              disabled={paymentSaving}
              className="flex-1 text-sm font-semibold bg-brand-500 text-white py-2 rounded-lg hover:bg-brand-600 disabled:opacity-60 transition-colors"
            >
              {paymentSaving ? '…' : t('orders_savePayment')}
            </button>
            <button
              onClick={() => { setShowPaymentForm(false); setPaymentError(null) }}
              className="text-sm font-medium text-gray-500 px-4 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors"
            >
              {t('common_cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  )

  const cancelModal = showCancelModal ? (
    <ConfirmDialog
      title={t('orders_cancelConfirm')}
      description={t('orders_cancelDesc')}
      confirmLabel={t('orders_cancelButton')}
      variant="danger"
      onConfirm={() => void cancelOrder()}
      onCancel={() => setShowCancelModal(false)}
      confirming={cancelling}
    />
  ) : null

  const statusModal = showStatusModal && pendingStatus ? (
    <ConfirmDialog
      title={NEXT_LABELS[order?.status ?? ''] ?? t('orders_statusUpdate')}
      description={t('orders_statusUpdateDesc').replace('{status}', STATUS_LABELS[pendingStatus] ?? pendingStatus)}
      confirmLabel={t('common_confirm')}
      variant="default"
      onConfirm={() => { setShowStatusModal(false); void updateStatus(pendingStatus) }}
      onCancel={() => { setShowStatusModal(false); setPendingStatus(null) }}
      confirming={isPending}
    />
  ) : null

  const produceBanner = isProduceOrder && order.status !== 'CANCELLED' && order.status !== 'DELIVERED' ? (
    <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-purple-700">{t('orders_produceBannerTitle')}</p>
          <p className="text-xs text-purple-600 mt-0.5">
            {order.fulfillmentDate
              ? t('orders_produceBannerDueDate').replace('{date}', formatDate(order.fulfillmentDate))
              : t('orders_produceBannerHint')}
          </p>
        </div>
        <button
          onClick={() => navigate(`/productions/new?fromOrderId=${order.id}`)}
          className="shrink-0 text-xs font-semibold bg-purple-600 text-white px-3 py-1.5 rounded-lg hover:bg-purple-700 transition-colors"
        >
          {t('orders_makeItems')}
        </button>
      </div>

      {/* Stock readiness indicator */}
      {stockCheck && stockCheck.items.length > 0 && (
        <div className={`rounded-lg border px-3 py-2.5 space-y-1 ${
          stockCheck.sufficient ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
        }`}>
          <p className={`text-xs font-semibold ${stockCheck.sufficient ? 'text-emerald-700' : 'text-amber-700'}`}>
            {stockCheck.sufficient
              ? t('orders_stockSufficient')
              : t('orders_stockInsufficient')}
          </p>
          {!stockCheck.sufficient && (
            <ul className="space-y-0.5 mt-1">
              {stockCheck.items.filter((i) => !i.sufficient).map((item) => (
                <li key={item.productId} className="text-xs text-amber-700">
                  {t('orders_stockShortfall').replace('{name}', item.productName).replace('{needed}', String(item.needed)).replace('{available}', item.available.toFixed(2))}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {linkedProductions.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-purple-100">
          <p className="text-xs font-semibold text-purple-500 uppercase tracking-wide">{t('orders_productionRunsHeader')}</p>
          {linkedProductions.map((p) => (
            <div
              key={p.id}
              onClick={() => navigate('/productions')}
              className="flex items-center justify-between cursor-pointer"
            >
              <span className="text-xs text-purple-700">
                {parseFloat(p.batchCount)} batch{parseFloat(p.batchCount) !== 1 ? 'es' : ''}
              </span>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                p.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                p.status === 'PLANNED' ? 'bg-amber-100 text-amber-700' :
                'bg-gray-100 text-gray-500'
              }`}>
                {p.status === 'COMPLETED' ? t('productions_statusDone') : p.status === 'PLANNED' ? t('productions_statusInQueue') : p.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  ) : null

  const canDeductStock = canUseFeature('sales.stock_deduction')

  const utilityButtons = (
    <div className="flex gap-2 flex-wrap print:hidden">
      <button
        onClick={downloadCSV}
        className="flex items-center gap-1.5 text-xs font-medium text-gray-600 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors bg-white"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        {t('orders_exportCsv')}
      </button>
      <button
        onClick={handlePrint}
        className="flex items-center gap-1.5 text-xs font-medium text-gray-600 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors bg-white"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
        </svg>
        {t('orders_printReceipt')}
      </button>
    </div>
  )

  const actionBar = order.status !== 'CANCELLED' ? (
    <div className="fixed bottom-14 left-0 right-0 md:bottom-0 md:left-60 z-30 bg-white border-t border-gray-100 px-4 py-3 space-y-2 md:px-6 print:hidden">
      {statusError && <p className="text-xs text-red-600 text-center">{statusError}</p>}
      {nextStatus && order.status !== 'DELIVERED' && (
        // When stock deduction is not available and next step would be DELIVERED, offer PAID instead
        nextStatus === 'DELIVERED' && !canDeductStock ? (
          <button
            onClick={() => { setStatusError(null); setPendingStatus('PAID'); setShowStatusModal(true) }}
            disabled={isPending}
            className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60 hover:bg-brand-600 transition-colors"
          >
            {isPending ? t('orders_updating') : t('orders_markAsPaid')}
          </button>
        ) : (
          <button
            onClick={() => { setStatusError(null); setPendingStatus(nextStatus); setShowStatusModal(true) }}
            disabled={isPending}
            className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60 hover:bg-brand-600 transition-colors"
          >
            {isPending ? t('orders_updating') : (NEXT_LABELS[order.status] ?? t('orders_statusUpdate'))}
          </button>
        )
      )}
      {order.status === 'READY' && nextStatus === 'DELIVERED' && canDeductStock && (
        <p className="text-xs text-center text-gray-400">
          {order.fulfillmentType === 'PRODUCE'
            ? t('orders_deliverDeductProduce')
            : t('orders_deliverDeductStock')}
        </p>
      )}
      <button
        onClick={() => setShowCancelModal(true)}
        disabled={cancelling}
        className="w-full text-red-500 font-medium py-2 text-sm disabled:opacity-60 hover:text-red-600"
      >
        {t('orders_cancelButton')}
      </button>
    </div>
  ) : null

  const paymentHistoryModal = showPaymentHistory ? (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40" onClick={() => setShowPaymentHistory(false)}>
      <div
        className="bg-white rounded-t-2xl md:rounded-2xl w-full max-w-sm md:max-w-md p-5 space-y-4 max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">{t('orders_paymentHistory')}</h2>
          <button onClick={() => setShowPaymentHistory(false)} className="text-gray-400 hover:text-gray-600">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Timeline */}
        <div className="overflow-y-auto flex-1 -mx-1 px-1">
          {payments.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">{t('orders_noPaymentsYet')}</p>
          ) : (
            <ol className="relative border-l-2 border-gray-100 ml-3 space-y-5 py-1">
              {[...payments].sort((a, b) => a.paidAt.localeCompare(b.paidAt)).map((p, i) => (
                <li key={p.id} className="ml-5">
                  {/* Timeline dot */}
                  <div className={`absolute -left-[9px] w-4 h-4 rounded-full border-2 border-white flex items-center justify-center ${i === payments.length - 1 ? 'bg-brand-500' : 'bg-gray-300'}`}>
                    <div className="w-1.5 h-1.5 rounded-full bg-white" />
                  </div>
                  <div className="bg-gray-50 rounded-xl px-3 py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900 tabular-nums">RM {centsToRm(p.amount)}</p>
                      {p.paymentMethod && (
                        <span className="text-xs bg-white border border-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                          {PAYMENT_METHOD_LABELS[p.paymentMethod] ?? p.paymentMethod}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">{formatDate(p.paidAt)}</p>
                    {p.notes && <p className="text-xs text-gray-500 italic">{p.notes}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Summary */}
        {payments.length > 0 && (
          <div className="border-t border-gray-100 pt-3 space-y-1.5">
            {totalNum !== null && (
              <div className="flex justify-between text-xs text-gray-500">
                <span>{t('orders_orderTotal')}</span>
                <span className="tabular-nums font-medium text-gray-700">RM {centsToRm(finalTotal)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-gray-500">
              <span>{t('orders_totalPaid')}</span>
              <span className="tabular-nums font-medium text-emerald-700">RM {centsToRm(totalPaidCents)}</span>
            </div>
            {balance !== null && (
              <div className="flex justify-between text-sm font-semibold">
                <span className={balance > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                  {balance > 0 ? t('orders_remainingBalance') : t('orders_paidInFull')}
                </span>
                <span className={`tabular-nums ${balance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {balance > 0 ? `RM ${formatRm(balance)}` : '✓'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  ) : null

  return (
    <div className="min-h-screen bg-brand-50 pb-48 md:pb-28">
      {cancelModal}
      {statusModal}
      {paymentHistoryModal}

      {/* Header */}
      <header className="bg-white border-b border-gray-100 px-4 md:px-6 py-3 md:py-4 sticky top-0 z-10 print:hidden">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="text-base md:text-lg font-semibold text-gray-900 flex-1">{t('orders_detailTitle')}</h1>
          <div className="flex items-center gap-2">
            {isProduceOrder && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                {t('orders_fulfillmentProduce')}
              </span>
            )}
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusColorClass}`}>
              {STATUS_LABELS[order.status] ?? order.status}
            </span>
          </div>
        </div>
      </header>

      {/* ── Mobile layout (card-based) ── */}
      <div className="md:hidden p-4 space-y-4 print:hidden">
        {produceBanner}

        {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && canUseFeature('sales.order_status_flow') && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card px-4 py-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">{t('orders_progressLabel')}</p>
            <div className="flex items-center gap-1">
              {(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'] as const).map((s, i) => {
                const labels: Record<string, string> = {
                  PENDING: t('orders_stepReceived'),
                  CONFIRMED: t('orders_stepConfirmed'),
                  PROCESSING: t('orders_stepPreparing'),
                  READY: t('orders_stepReady'),
                }
                const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED']
                const currentIdx = statuses.indexOf(order.status)
                const stepIdx = statuses.indexOf(s)
                const isDone = stepIdx < currentIdx
                const isCurrent = s === order.status
                return (
                  <div key={s} className="flex items-center flex-1 min-w-0">
                    <div className="flex flex-col items-center flex-1 min-w-0">
                      <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isCurrent ? 'bg-brand-500' : isDone ? 'bg-brand-300' : 'bg-gray-200'}`} />
                      <span className={`text-xs mt-0.5 text-center truncate w-full ${isCurrent ? 'text-brand-600 font-semibold' : isDone ? 'text-brand-400' : 'text-gray-300'}`}>
                        {labels[s]}
                      </span>
                    </div>
                    {i < 3 && <div className={`h-0.5 flex-1 mx-1 mt-[-8px] ${isDone || isCurrent ? 'bg-brand-200' : 'bg-gray-200'}`} />}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_customer')}</p>
          <div className="space-y-1">
            <p className="text-sm font-medium text-gray-900">{order.customerName ?? t('orders_noName')}</p>
            {safePhone && (
              <a href={`tel:${safePhone}`} className="text-sm text-brand-600">
                {safePhone}
              </a>
            )}
            <div className="flex items-start gap-1.5">
              <p className="text-sm text-gray-600 flex-1">
                {order.customerAddress ?? <span className="italic text-gray-400">{t('orders_noAddress')}</span>}
              </p>
              {order.customerAddress && (
                <button
                  onClick={copyAddress}
                  className={`shrink-0 flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border transition-colors ${
                    addressCopied
                      ? 'text-emerald-600 border-emerald-200 bg-emerald-50'
                      : 'text-gray-400 border-gray-200 bg-gray-50 hover:text-brand-600 hover:border-brand-200 hover:bg-brand-50'
                  }`}
                >
                  {addressCopied
                    ? <><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>Copied</>
                    : <><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>Copy</>
                  }
                </button>
              )}
            </div>
          </div>
          {(order.covers || order.fulfillmentDate) && (
            <div className="pt-2 border-t border-gray-100 flex flex-wrap gap-3 text-xs text-gray-500">
              {order.covers && <span>{order.covers} customer{order.covers !== 1 ? 's' : ''}</span>}
              {order.fulfillmentDate && <span className="text-blue-600">{t('orders_dueDate').replace('{date}', formatDate(order.fulfillmentDate))}</span>}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_items')}</p>
          {order.items.length === 0 ? (
            <p className="text-sm text-gray-400">{t('orders_noItems')}</p>
          ) : (
            <ul className="space-y-2">
              {order.items.map((item, i) => (
                <li key={i} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-800">{item.itemName}</p>
                    <p className="text-xs text-gray-400">x{parseFloat(item.quantity)}</p>
                  </div>
                  <p className="text-sm text-gray-700 whitespace-nowrap">RM {centsToRm(item.totalPrice)}</p>
                </li>
              ))}
            </ul>
          )}
          {totalNum !== null && (
            <div className="border-t border-gray-100 pt-3 space-y-1">
              {(order.discount != null && order.discount > 0) || (order.deliveryFee != null && order.deliveryFee > 0) ? (
                <div className="flex justify-between text-sm text-gray-500">
                  <p>{t('orders_subtotal')}</p>
                  <p className="tabular-nums">RM {centsToRm(order.items.reduce((s, i) => s + (i.totalPrice ?? 0), 0))}</p>
                </div>
              ) : null}
              {order.discount != null && order.discount > 0 && (
                <div className="flex justify-between text-sm text-orange-600">
                  <p>{t('orders_discount')}</p>
                  <p className="tabular-nums">- RM {centsToRm(order.discount)}</p>
                </div>
              )}
              {order.deliveryFee != null && order.deliveryFee > 0 && (
                <div className="flex justify-between text-sm text-gray-600">
                  <p>{t('orders_deliveryFee')}</p>
                  <p className="tabular-nums">+ RM {centsToRm(order.deliveryFee)}</p>
                </div>
              )}
              <div className="flex justify-between">
                <p className="text-sm font-semibold text-gray-900">{t('orders_totalAmount')}</p>
                <p className="text-sm font-semibold text-gray-900">RM {centsToRm(finalTotal)}</p>
              </div>
            </div>
          )}
          {paymentSection}
        </div>

        {order.notes && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('orders_notes')}</p>
            <p className="text-sm text-gray-700">{order.notes}</p>
          </div>
        )}

        {utilityButtons}

        <p className="text-xs text-gray-400 text-center">
          {t('orders_receivedAt')} {formatDateTime(order.createdAt)} · {t('orders_sourceLabel')} {order.channel}
        </p>
      </div>

      {/* ── Desktop layout ── */}
      <div className="hidden md:block print:hidden">
        <div className="max-w-5xl mx-auto px-8 py-6 space-y-5">

          {produceBanner}

          {/* Order progress */}
          {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && canUseFeature('sales.order_status_flow') && (
            <div className="bg-white border border-gray-100 rounded-2xl px-6 py-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">{t('orders_progressLabel')}</p>
              <div className="flex items-center">
                {(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'] as const).map((s, i) => {
                  const labels: Record<string, string> = {
                    PENDING: t('orders_stepReceived'),
                    CONFIRMED: t('orders_stepConfirmed'),
                    PROCESSING: t('orders_stepPreparing'),
                    READY: t('orders_stepReadyToDeliver'),
                  }
                  const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'DELIVERED']
                  const currentIdx = statuses.indexOf(order.status)
                  const stepIdx = statuses.indexOf(s)
                  const isDone = stepIdx < currentIdx
                  const isCurrent = s === order.status
                  return (
                    <div key={s} className="flex items-center flex-1 min-w-0">
                      <div className="flex flex-col items-center flex-1 min-w-0">
                        <div className={`w-3 h-3 rounded-full shrink-0 ${isCurrent ? 'bg-brand-500 ring-4 ring-brand-100' : isDone ? 'bg-brand-400' : 'bg-gray-200'}`} />
                        <span className={`text-xs mt-1 text-center ${isCurrent ? 'text-brand-600 font-semibold' : isDone ? 'text-brand-400' : 'text-gray-300'}`}>
                          {labels[s]}
                        </span>
                      </div>
                      {i < 3 && <div className={`h-0.5 flex-1 mx-2 mt-[-10px] ${isDone ? 'bg-brand-300' : 'bg-gray-200'}`} />}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Two-column body */}
          <div className="grid grid-cols-[1fr_2fr] gap-5 items-start">

            {/* Left column — customer + meta */}
            <div className="space-y-4">
              <div className="bg-white border border-gray-100 rounded-2xl p-5 space-y-3">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{t('orders_customer')}</p>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-gray-900">{order.customerName ?? t('orders_noName')}</p>
                  {safePhone && (
                    <a href={`tel:${safePhone}`} className="text-sm text-brand-600 block">
                      {safePhone}
                    </a>
                  )}
                  <div className="flex items-start gap-1.5">
                    <p className="text-sm text-gray-600 flex-1">
                      {order.customerAddress ?? <span className="italic text-gray-400">{t('orders_noAddress')}</span>}
                    </p>
                    {order.customerAddress && (
                      <button onClick={copyAddress} className="shrink-0 mt-0.5 text-gray-400 hover:text-brand-500 transition-colors" title={t('orders_copyAddress')}>
                        {addressCopied
                          ? <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                          : <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                        }
                      </button>
                    )}
                  </div>
                </div>
                {(order.covers || order.fulfillmentDate) && (
                  <div className="pt-2 border-t border-gray-100 space-y-1">
                    {order.fulfillmentDate && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-gray-400">{t('orders_deliveryDate')}</span>
                        <span className="text-blue-600 font-medium">{formatDate(order.fulfillmentDate)}</span>
                      </div>
                    )}
                    {order.covers && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-gray-400">Covers</span>
                        <span className="text-gray-700 font-medium">{order.covers}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-white border border-gray-100 rounded-2xl p-5 space-y-2">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Order info</p>
                <div className="text-xs text-gray-500 space-y-1.5">
                  <div className="flex justify-between">
                    <span>Received</span>
                    <span className="text-gray-700 font-medium">{formatDateTime(order.createdAt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Channel</span>
                    <span className="text-gray-700 font-medium">{order.channel}</span>
                  </div>
                  {order.fulfillmentType && (
                    <div className="flex justify-between">
                      <span>Fulfillment</span>
                      <span className="text-gray-700 font-medium">{order.fulfillmentType}</span>
                    </div>
                  )}
                </div>
              </div>

              {order.notes && (
                <div className="bg-white border border-gray-100 rounded-2xl p-5">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{t('orders_notes')}</p>
                  <p className="text-sm text-gray-700 leading-relaxed">{order.notes}</p>
                </div>
              )}

              <div className="pt-1">
                {utilityButtons}
              </div>
            </div>

            {/* Right column — items + payment */}
            <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
              {/* Items table */}
              <div className="px-6 pt-5 pb-3">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">{t('orders_items')}</p>
                {order.items.length === 0 ? (
                  <p className="text-sm text-gray-400">{t('orders_noItems')}</p>
                ) : (
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left text-xs font-medium text-gray-400 pb-2 pr-4">Item</th>
                        <th className="text-right text-xs font-medium text-gray-400 pb-2 pr-4 w-12">Qty</th>
                        <th className="text-right text-xs font-medium text-gray-400 pb-2 pr-4 w-28">Unit price</th>
                        <th className="text-right text-xs font-medium text-gray-400 pb-2 w-24">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {order.items.map((item, i) => (
                        <tr key={i}>
                          <td className="py-2.5 pr-4">
                            <p className="text-sm text-gray-800">{item.itemName}</p>
                          </td>
                          <td className="py-2.5 pr-4 text-right">
                            <p className="text-sm text-gray-500 tabular-nums">{parseFloat(item.quantity)}</p>
                          </td>
                          <td className="py-2.5 pr-4 text-right">
                            <p className="text-sm text-gray-500 tabular-nums">RM {centsToRm(item.pricePerUnit)}</p>
                          </td>
                          <td className="py-2.5 text-right">
                            <p className="text-sm text-gray-800 font-medium tabular-nums">RM {centsToRm(item.totalPrice)}</p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {totalNum !== null && (
                      <tfoot>
                        {((order.discount != null && order.discount > 0) || (order.deliveryFee != null && order.deliveryFee > 0)) && (
                          <tr>
                            <td colSpan={3} className="pt-2 pr-4 text-sm text-gray-500">{t('orders_subtotal')}</td>
                            <td className="pt-2 text-right text-sm text-gray-500 tabular-nums">RM {centsToRm(order.items.reduce((s, i) => s + (i.totalPrice ?? 0), 0))}</td>
                          </tr>
                        )}
                        {order.discount != null && order.discount > 0 && (
                          <tr>
                            <td colSpan={3} className="pt-1 pr-4 text-sm text-orange-600">{t('orders_discount')}</td>
                            <td className="pt-1 text-right text-sm text-orange-600 tabular-nums">- RM {centsToRm(order.discount)}</td>
                          </tr>
                        )}
                        {order.deliveryFee != null && order.deliveryFee > 0 && (
                          <tr>
                            <td colSpan={3} className="pt-1 pr-4 text-sm text-gray-600">{t('orders_deliveryFee')}</td>
                            <td className="pt-1 text-right text-sm text-gray-600 tabular-nums">+ RM {centsToRm(order.deliveryFee)}</td>
                          </tr>
                        )}
                        <tr className="border-t border-gray-200">
                          <td colSpan={3} className="pt-3 pr-4 text-sm font-bold text-gray-900">{t('orders_totalAmount')}</td>
                          <td className="pt-3 text-right text-sm font-bold text-gray-900 tabular-nums">RM {centsToRm(finalTotal)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                )}
              </div>

              {/* Payment section */}
              <div className="px-6 pb-5">
                {paymentSection}
              </div>
            </div>
          </div>
        </div>
      </div>

      {actionBar}

      {/* Print-only receipt — hidden on screen, shown when window.print() is called */}
      <div className="hidden print:block text-sm font-sans max-w-xs mx-auto">
        {/* shrink browser page margins so everything fits on one page */}
        <style>{`@media print { @page { margin: 0.6cm 0.5cm; } }`}</style>

        <div className="text-center mb-3 space-y-0.5">
          <p className="text-lg font-bold text-gray-900">{orgProfile?.name ?? t('orders_receiptFallbackTitle')}</p>
          {orgProfile?.address && <p className="text-xs text-gray-600">{orgProfile.address}</p>}
          {orgProfile?.contactNumber && <p className="text-xs text-gray-600">{orgProfile.contactNumber}</p>}
        </div>

        <div className="border-t border-b border-gray-900 py-2 mb-3 space-y-0.5 text-xs">
          <div className="flex justify-between">
            <span className="text-gray-500">{t('orders_printLabelOrder')}</span>
            <span className="font-mono font-semibold">#{order.id.slice(0, 8).toUpperCase()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">{t('orders_printLabelCustomer')}</span>
            <span className="font-medium">{order.customerName ?? '—'}</span>
          </div>
          {order.customerPhone && (
            <div className="flex justify-between">
              <span className="text-gray-500">{t('orders_printLabelPhone')}</span>
              <span>{order.customerPhone}</span>
            </div>
          )}
          {order.fulfillmentDate && (
            <div className="flex justify-between">
              <span className="text-gray-500">{t('orders_printLabelDate')}</span>
              <span>{order.fulfillmentDate}</span>
            </div>
          )}
        </div>

        <div className="space-y-1 mb-3">
          {order.items.map((item, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span className="text-gray-800">{item.itemName} <span className="text-gray-400">×{parseFloat(item.quantity)}</span></span>
              <span className="tabular-nums">RM {centsToRm(item.totalPrice)}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-gray-900 pt-2 space-y-0.5 text-xs">
          {order.discount != null && order.discount > 0 && (
            <>
              <div className="flex justify-between text-gray-500">
                <span>{t('orders_subtotal')}</span>
                <span className="tabular-nums">RM {centsToRm(order.items.reduce((s, i) => s + (i.totalPrice ?? 0), 0))}</span>
              </div>
              <div className="flex justify-between text-orange-600">
                <span>{t('orders_discount')}</span>
                <span className="tabular-nums">- RM {centsToRm(order.discount)}</span>
              </div>
            </>
          )}
          {order.deliveryFee != null && order.deliveryFee > 0 && (
            <div className="flex justify-between text-gray-600">
              <span>{t('orders_deliveryFee')}</span>
              <span className="tabular-nums">+ RM {centsToRm(order.deliveryFee)}</span>
            </div>
          )}
          {totalNum !== null && (
            <div className="flex justify-between font-bold text-sm">
              <span>{t('orders_printLabelTotal')}</span>
              <span className="tabular-nums">RM {centsToRm(finalTotal)}</span>
            </div>
          )}
          {paidNum !== null && (
            <div className="flex justify-between text-gray-700">
              <span>{t('orders_amountPaid')}</span>
              <span className="tabular-nums">RM {centsToRm(order.amountPaid)}</span>
            </div>
          )}
          {balance !== null && balance > 0 && (
            <div className="flex justify-between font-semibold text-gray-900">
              <span>{t('orders_balanceDue')}</span>
              <span className="tabular-nums">RM {formatRm(balance)}</span>
            </div>
          )}
          {balance !== null && balance <= 0 && (
            <p className="text-center font-bold text-gray-900 mt-1 tracking-widest text-xs">{t('orders_paidInFull').toUpperCase()}</p>
          )}
        </div>

        {order.notes && (
          <div className="mt-2 border-t border-gray-200 pt-2 text-xs text-gray-500">
            <span className="font-semibold">{t('orders_printNotePrefix')}</span>{order.notes}
          </div>
        )}

        <p className="text-center text-xs text-gray-400 mt-3">{t('orders_printThankYou')}</p>
      </div>
    </div>
  )
}

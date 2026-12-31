import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { ApiError } from '../../../lib/api'
import { Joyride, type EventData, STATUS } from 'react-joyride'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import EmptyState from '../../../components/EmptyState'
import ErrorState from '../../../components/ErrorState'
import LoadingSpinner from '../../../components/LoadingSpinner'
import Pagination from '../../../components/Pagination'
import AddDropdown from '../../../components/AddDropdown'
import { useOnboardingTour } from '../../onboarding/hooks/useOnboardingTour'
import { useFormatDate } from '../../../hooks/useFormatDate'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { centsToRm } from '../../../lib/money'
import type { Order, ListResponse } from '../../../types'

const ORDER_TEMPLATE = `Name:
Phone:
Address:
Date of Delivery:
Time Required:

Order List :-
1.
2.
`

function copyOrderTemplate() {
  void navigator.clipboard.writeText(ORDER_TEMPLATE)
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  CONFIRMED: 'bg-brand-100 text-brand-700',
  PROCESSING: 'bg-purple-100 text-purple-700',
  READY: 'bg-emerald-100 text-emerald-700',
  DELIVERED: 'bg-gray-100 text-gray-600',
  CANCELLED: 'bg-red-100 text-red-600',
}

type PaymentFilter = 'all' | 'unpaid' | 'partial' | 'paid'

export default function OrderListPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { token, refreshToken } = useAuth()
  const t = useT()
  const { formatDate } = useFormatDate()
  const { steps, shouldRun, onTourFinish } = useOnboardingTour('orders')
  const { canUseFeature } = useFeatureFlags()
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const initPayment = searchParams.get('paymentFilter') as PaymentFilter | null
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(
    initPayment && ['unpaid', 'partial', 'paid'].includes(initPayment) ? initPayment : 'all',
  )
  const [page, setPage] = useState(1)
  const [releasing, setReleasing] = useState(false)

  async function handleReleaseDevice() {
    setReleasing(true)
    try {
      const freshToken = await refreshToken()
      await apiFetch('/api/v1/auth/release-device', { method: 'POST', token: freshToken ?? undefined })
      void refetch()
    } finally {
      setReleasing(false)
    }
  }

  const STATUS_LABELS: Record<string, string> = {
    PENDING: t('orders_pending'),
    CONFIRMED: t('orders_confirmed'),
    PROCESSING: t('orders_preparing'),
    READY: t('orders_ready'),
    DELIVERED: t('orders_delivered'),
    CANCELLED: t('orders_cancelled'),
  }

  const { data: counts } = useQuery({
    queryKey: ['orders-counts'],
    queryFn: () => apiFetch<{ preparing: number; sold: number; all: number }>('/api/v1/orders/counts', { token }),
    enabled: !!token,
  })

  function handleFilterChange(value: string) {
    setStatusFilter(value)
    setPage(1)
  }

  const filters = [
    { value: 'preparing', label: t('orders_filterPreparing'), count: counts?.preparing },
    { value: 'DELIVERED', label: t('orders_delivered'), count: counts?.sold },
    { value: 'all', label: t('orders_filterAll'), count: counts?.all },
    ...(canUseFeature('sales.future_orders')
      ? [{ value: 'future', label: t('orders_filterFuture'), count: undefined }]
      : []),
  ]

  const paymentFilters: { value: PaymentFilter; label: string }[] = [
    { value: 'all', label: t('orders_paymentAll') },
    { value: 'unpaid', label: t('orders_paymentUnpaid') },
    { value: 'partial', label: t('orders_paymentPartial') },
    { value: 'paid', label: t('orders_paymentPaid') },
  ]

  function handlePaymentFilterChange(value: PaymentFilter) {
    setPaymentFilter(value)
    setPage(1)
  }

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['orders', statusFilter, paymentFilter, page],
    queryFn: () => {
      const params = new URLSearchParams()
      params.set('page', String(page))
      if (statusFilter === 'preparing') params.set('active', 'true')
      else if (statusFilter === 'future') params.set('future', 'true')
      else if (statusFilter !== 'all') params.set('status', statusFilter)
      if (paymentFilter !== 'all') params.set('paymentStatus', paymentFilter)
      return apiFetch<ListResponse<Order>>(`/api/v1/orders?${params}`, { token })
    },
    enabled: !!token,
  })

  function handleTourCallback(data: EventData) {
    const finished = ([STATUS.FINISHED, STATUS.SKIPPED] as string[]).includes(data.status)
    if (finished) onTourFinish()
  }

  const items = data?.items ?? []
  const isDeviceLimit = isError && error instanceof ApiError && error.code === 'DEVICE_LIMIT_EXCEEDED'

  const deviceLimitBanner = (
    <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 space-y-2">
      <p className="text-sm font-medium text-orange-800">{error instanceof ApiError ? error.message : ''}</p>
      <button
        onClick={() => void handleReleaseDevice()}
        disabled={releasing}
        className="text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-colors"
      >
        {releasing ? t('common_loading') : t('auth_releaseDevice')}
      </button>
    </div>
  )

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-6">
      <Joyride
        steps={steps}
        run={shouldRun}
        continuous
        onEvent={handleTourCallback}
      />

      {/* Mobile header */}
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h1 className="text-base font-semibold text-gray-900" data-tour="order-list">{t('orders_title')}</h1>
          </div>
          <AddDropdown
            data-tour="order-whatsapp"
            label={t('common_add')}
            options={[
              { label: t('orders_add'), onClick: () => navigate('/orders/new') },
              { label: t('orders_whatsapp'), onClick: () => navigate('/orders/whatsapp') },
              { label: 'Copy order template', onClick: copyOrderTemplate },
            ]}
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {filters.map((f) => (
            <button
              key={f.value}
              onClick={() => handleFilterChange(f.value)}
              className={`text-xs px-3 py-1.5 rounded-full whitespace-nowrap font-medium transition-colors flex items-center gap-1.5 ${
                statusFilter === f.value ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {f.label}
              {f.count !== undefined && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  statusFilter === f.value ? 'bg-white/30 text-white' : 'bg-gray-200 text-gray-500'
                }`}>
                  {f.count}
                </span>
              )}
            </button>
          ))}
        </div>
        {/* Mobile payment filter */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 mt-1.5">
          {paymentFilters.map((f) => (
            <button
              key={f.value}
              onClick={() => handlePaymentFilterChange(f.value)}
              className={`text-xs px-3 py-1.5 rounded-full whitespace-nowrap font-medium transition-colors ${
                paymentFilter === f.value ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      {/* Desktop header */}
      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        <h1 className="text-base font-semibold text-gray-900 flex-1" data-tour="order-list">{t('orders_title')}</h1>
        <div className="flex gap-2">
          {filters.map((f) => (
            <button
              key={f.value}
              onClick={() => handleFilterChange(f.value)}
              className={`text-sm px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                statusFilter === f.value ? 'bg-brand-500 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {f.label}
              {f.count !== undefined && (
                <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                  statusFilter === f.value ? 'bg-white/30 text-white' : 'bg-gray-100 text-gray-500'
                }`}>
                  {f.count}
                </span>
              )}
            </button>
          ))}
        </div>
        {/* Desktop payment filter */}
        <div className="flex gap-1.5 border-l border-gray-200 pl-3">
          {paymentFilters.map((f) => (
            <button
              key={f.value}
              onClick={() => handlePaymentFilterChange(f.value)}
              className={`text-sm px-3 py-1.5 rounded-lg font-medium transition-colors ${
                paymentFilter === f.value
                  ? 'bg-amber-500 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <AddDropdown
          data-tour="order-whatsapp"
          label={t('common_add')}
          options={[
            { label: t('orders_add'), onClick: () => navigate('/orders/new') },
            { label: t('orders_whatsapp'), onClick: () => navigate('/orders/whatsapp') },
          ]}
        />
      </header>


      {/* Mobile list */}
      <div className="p-4 md:hidden">
        {isLoading && <LoadingSpinner />}
        {isError && (isDeviceLimit ? deviceLimitBanner : <ErrorState onRetry={() => void refetch()} />)}
        {!isLoading && !isError && !items.length && (
          <EmptyState
            title={t('orders_emptyTitle')}
            description={t('orders_emptyDesc')}
            secondaryActionLabel={t('orders_whatsapp')}
            onSecondaryAction={() => navigate('/orders/whatsapp')}
            secondaryActionIcon={<svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>}
            actionLabel={t('orders_emptyAction')}
            onAction={() => navigate('/orders/new')}
          />
        )}
        {!isLoading && !isError && !!items.length && (
          <>
            <ul className="space-y-2">
              {items.map((order) => (
                <li key={order.id}>
                  <button
                    onClick={() => navigate(`/orders/${order.id}`)}
                    className="w-full bg-white rounded-2xl border border-gray-100 shadow-card p-4 text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {order.channel === 'WHATSAPP' && (
                            <svg className="w-3.5 h-3.5 text-green-500 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                            </svg>
                          )}
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {order.customerName ?? t('orders_noName')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {order.customerPhone && (
                            <p className="text-xs text-gray-400">{order.customerPhone}</p>
                          )}
                          {order.itemCount !== undefined && (
                            <p className="text-xs text-gray-400">{order.itemCount} item{order.itemCount !== 1 ? 's' : ''}</p>
                          )}
                          <p className="text-xs text-gray-400">{formatDate(order.createdAt)}</p>
                        </div>
                        {order.fulfillmentDate && (
                          <p className="text-xs text-blue-600 mt-0.5">{t('orders_dueDate').replace('{date}', formatDate(order.fulfillmentDate))}</p>
                        )}
                        {order.fulfillmentType === 'PRODUCE' && order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
                          <button
                            onClick={(e) => { e.stopPropagation(); navigate(`/productions/new?fromOrderId=${order.id}`) }}
                            className="text-xs font-semibold text-purple-600 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-full mt-0.5 hover:bg-purple-100 transition-colors"
                          >
                            {t('orders_makeItems')}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <div className="flex items-center gap-1">
                          {order.fulfillmentType === 'PRODUCE' && (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">{t('orders_fulfillmentProduce')}</span>
                          )}
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                            {STATUS_LABELS[order.status] ?? order.status}
                          </span>
                        </div>
                        {order.totalAmount !== null && (
                          <p className="text-xs font-semibold text-gray-800">RM {centsToRm(order.totalAmount)}</p>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />}
          </>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block px-6 py-5">
        {isLoading && <LoadingSpinner />}
        {isError && (isDeviceLimit ? deviceLimitBanner : <ErrorState onRetry={() => void refetch()} />)}
        {!isLoading && !isError && !items.length && (
          <EmptyState
            title={t('orders_emptyTitle')}
            description={t('orders_emptyDesc')}
            secondaryActionLabel={t('orders_whatsapp')}
            onSecondaryAction={() => navigate('/orders/whatsapp')}
            secondaryActionIcon={<svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.136.561 4.14 1.535 5.874L.057 23.986l6.284-1.645A11.945 11.945 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.009-1.371l-.36-.214-3.728.977.995-3.635-.234-.374A9.818 9.818 0 1112 21.818z"/></svg>}
            actionLabel={t('orders_emptyAction')}
            onAction={() => navigate('/orders/new')}
          />
        )}
        {!isLoading && !isError && !!items.length && (
          <>
            <div className="bg-white rounded-xl border border-gray-100 shadow-card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-4 py-3 font-medium text-gray-500">{t('orders_customer')}</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">{t('orders_colStatus')}</th>
                    <th className="text-center px-4 py-3 font-medium text-gray-500">{t('orders_colItems')}</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-500">{t('orders_totalAmount')}</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">{t('orders_colDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {items.map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => navigate(`/orders/${order.id}`)}
                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          {order.channel === 'WHATSAPP' && (
                            <svg className="w-3.5 h-3.5 text-green-500 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                          )}
                          <p className="font-medium text-gray-900">{order.customerName ?? t('orders_noName')}</p>
                        </div>
                        {order.customerPhone && (
                          <p className="text-xs text-gray-400">{order.customerPhone}</p>
                        )}
                        {order.fulfillmentDate && (
                          <p className="text-xs text-blue-600">{t('orders_dueDate').replace('{date}', formatDate(order.fulfillmentDate))}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {order.fulfillmentType === 'PRODUCE' && (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">{t('orders_fulfillmentProduce')}</span>
                          )}
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                            {STATUS_LABELS[order.status] ?? order.status}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-gray-500 tabular-nums">
                        {order.itemCount ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">
                        {order.totalAmount !== null ? `RM ${centsToRm(order.totalAmount)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">{formatDate(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />}
          </>
        )}
      </div>
    </div>
  )
}

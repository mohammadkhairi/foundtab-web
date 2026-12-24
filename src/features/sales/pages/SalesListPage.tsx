import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import EmptyState from '../../../components/EmptyState'
import ErrorState from '../../../components/ErrorState'
import LoadingSpinner from '../../../components/LoadingSpinner'
import Pagination from '../../../components/Pagination'
import { useT } from '../../../hooks/useT'
import { useFormatDate } from '../../../hooks/useFormatDate'
import type { SaleRecord, ListResponse } from '../../../types'

function fmt(val: string | null): string {
  if (!val) return '—'
  return `RM ${parseFloat(val).toFixed(2)}`
}

function getMonthRange(offset: number) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + offset
  const start = new Date(year, month, 1)
  const end = new Date(year, month + 1, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return { from: fmtDate(start), to: fmtDate(end) }
}

export default function SalesListPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const t = useT()
  const { formatDate: _formatDate } = useFormatDate()
  const [page, setPage] = useState(1)
  const [monthOffset, setMonthOffset] = useState<number | null>(0)

  const range = monthOffset !== null ? getMonthRange(monthOffset) : null

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sales-records', page, monthOffset],
    queryFn: () => {
      const url = range
        ? `/api/v1/sales-records?page=${page}&from=${range.from}&to=${range.to}`
        : `/api/v1/sales-records?page=${page}`
      return apiFetch<ListResponse<SaleRecord>>(url, { token })
    },
    enabled: !!token,
  })

  const items = data?.items ?? []

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-6">

      {/* Mobile header */}
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h1 className="text-base font-semibold text-gray-900">{t('sales_title')}</h1>
          </div>
          <button
            onClick={() => navigate('/sales/scan')}
            className="w-8 h-8 rounded-full bg-brand-500 flex items-center justify-center"
            aria-label={t('sales_scan')}
          >
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </header>

      {/* Desktop header */}
      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('sales_title')}</h1>
        <button
          onClick={() => navigate('/sales/new')}
          className="text-sm text-gray-600 border border-gray-200 px-4 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
        >
          + {t('common_add')}
        </button>
        <button
          onClick={() => navigate('/sales/scan')}
          className="bg-brand-500 text-white text-sm font-medium px-4 py-1.5 rounded-lg hover:bg-brand-600 transition-colors flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          {t('sales_scan')}
        </button>
      </header>

      {/* Filter chips */}
      <div className="flex gap-2 px-4 pt-3 pb-1 overflow-x-auto scrollbar-hide md:px-6">
        {([0, -1, null] as const).map((offset) => {
          const label = offset === 0 ? 'This month' : offset === -1 ? 'Last month' : 'All'
          const isActive = monthOffset === offset
          return (
            <button
              key={String(offset)}
              onClick={() => { setMonthOffset(offset); setPage(1) }}
              className={`shrink-0 text-xs font-medium px-3 py-1.5 rounded-full transition-colors ${
                isActive
                  ? 'bg-brand-500 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:border-brand-300'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Mobile list */}
      <div className="p-4 md:hidden">
        {isLoading && <LoadingSpinner />}
        {isError && <ErrorState onRetry={() => void refetch()} />}
        {!isLoading && !isError && !items.length && (
          <EmptyState
            title={t('sales_emptyTitle')}
            description={t('sales_emptyDesc')}
            secondaryActionLabel={t('sales_scan')}
            onSecondaryAction={() => navigate('/sales/scan')}
            secondaryActionIcon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9V5a2 2 0 012-2h4m6 0h4a2 2 0 012 2v4M3 15v4a2 2 0 002 2h4m6 0h4a2 2 0 002-2v-4M9 12h6" /></svg>}
            actionLabel={t('sales_emptyAction')}
            onAction={() => navigate('/sales/new')}
          />
        )}
        {!isLoading && !isError && !!items.length && (
          <>
            <ul className="space-y-2">
              {items.map((record) => (
                <li key={record.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/sales/${record.id}`)}
                    className="w-full text-left bg-white rounded-2xl border border-gray-100 shadow-card p-4 hover:border-brand-300 transition-colors active:bg-gray-50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900">
                          {_formatDate(record.saleDate)}
                        </p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {record.grossSales ? fmt(record.grossSales) : t('sales_emptyTitle')}
                          {record.status === 'DRAFT' && (
                            <span className="ml-2 text-amber-500">{t('sales_statusDraft')}</span>
                          )}
                        </p>
                      </div>
                      {record.netSales && (
                        <p className="text-sm font-semibold text-gray-900 whitespace-nowrap">
                          {fmt(record.netSales)}
                        </p>
                      )}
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
        {isError && <ErrorState onRetry={() => void refetch()} />}
        {!isLoading && !isError && !items.length && (
          <EmptyState
            title={t('sales_emptyTitle')}
            description={t('sales_emptyDesc')}
            secondaryActionLabel={t('sales_scan')}
            onSecondaryAction={() => navigate('/sales/scan')}
            secondaryActionIcon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9V5a2 2 0 012-2h4m6 0h4a2 2 0 012 2v4M3 15v4a2 2 0 002 2h4m6 0h4a2 2 0 002-2v-4M9 12h6" /></svg>}
            actionLabel={t('sales_emptyAction')}
            onAction={() => navigate('/sales/new')}
          />
        )}
        {!isLoading && !isError && !!items.length && (
          <>
            <div className="bg-white rounded-xl border border-gray-100 shadow-card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-4 py-3 font-medium text-gray-500">{t('sales_saleDate')}</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-500">{t('sales_grossSales')}</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-500">{t('sales_netSales')}</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-500">{t('sales_cashAmount')}</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-500">{t('sales_cardAmount')}</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {items.map((record) => (
                    <tr
                      key={record.id}
                      onClick={() => navigate(`/sales/${record.id}`)}
                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3 font-medium text-gray-900">{_formatDate(record.saleDate)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-700">{fmt(record.grossSales)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">{fmt(record.netSales)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-500">{fmt(record.cashAmount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-500">{fmt(record.cardAmount)}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          record.status === 'SUBMITTED'
                            ? 'bg-green-50 text-green-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}>
                          {record.status === 'SUBMITTED' ? t('sales_statusSubmitted') : t('sales_statusDraft')}
                        </span>
                      </td>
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

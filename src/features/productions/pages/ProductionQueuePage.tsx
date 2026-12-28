import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useState, useRef } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { formatRm } from '../../../lib/money'
import { apiFetch } from '../../../lib/api'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import { useT } from '../../../hooks/useT'

type ProductSummary = {
  productId: string
  productName: string
  unit: string
  totalQty: number
  orderCount: number
}

type CatalogueItem = {
  orderId: string
  customerName: string | null
  itemName: string
  quantity: number
}

type OrderForDate = {
  id: string
  customerName: string | null
  customerPhone: string | null
  customerAddress: string | null
  fulfillmentDate: string | null
  totalAmount: number | null
  amountPaid: number | null
  notes: string | null
  createdAt: string
  status: string
}

type QueueData = {
  products: ProductSummary[]
  catalogueItems: CatalogueItem[]
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function PrintIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
    </svg>
  )
}

function groupByCatalogue(items: CatalogueItem[]) {
  const names = Array.from(new Set(items.map((i) => i.itemName))).sort()
  const customers = Array.from(new Set(items.map((i) => i.customerName ?? '—'))).sort()
  const grid: Record<string, Record<string, number>> = {}
  for (const item of items) {
    const c = item.customerName ?? '—'
    if (!grid[c]) grid[c] = {}
    grid[c][item.itemName] = (grid[c][item.itemName] ?? 0) + item.quantity
  }
  return { names, customers, grid }
}

export default function ProductionQueuePage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const { isProductRecords } = useFeatureFlags()
  const t = useT()
  const [date, setDate] = useState(todayISO())
  const [search, setSearch] = useState('')
  const printRef = useRef<HTMLDivElement>(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['production-queue', date],
    queryFn: () => apiFetch<QueueData>(`/api/v1/productions/queue?date=${date}`, { token }),
    enabled: !!token,
  })

  const { data: ordersData } = useQuery({
    queryKey: ['orders-by-date', date],
    queryFn: () => apiFetch<{ items: OrderForDate[] }>(`/api/v1/orders?fulfillmentDate=${date}&pageSize=100`, { token }),
    enabled: !!token,
  })

  function handlePrint() {
    window.print()
  }

  function downloadCSV() {
    const orderMap = new Map((ordersData?.items ?? []).map((o) => [o.id, o]))

    const headers = [
      'No.',
      'Customer',
      'Product Code',
      'Quantity',
      'Pickup Date',
      'Pickup Time',
      'Pickup Point',
      'Note',
      'Customer Phone Number',
      'Pickup Address',
    ]

    function csvCell(val: string | null | undefined): string {
      const s = val ?? ''
      if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`
      return s
    }

    function fmtDate(d: string | null): string {
      if (!d) return ''
      const [y, m, day] = d.split('-')
      return `${day}/${m}/${y}`
    }

    const rows = rawCatalogueItems.map((item, idx) => {
      const order = orderMap.get(item.orderId)
      const pickupPoint = order?.customerAddress?.trim() ? 'Delivery to Customer' : 'Pickup at HQ'
      return [
        String(idx + 1),
        item.customerName ?? '',
        item.itemName,
        String(item.quantity),
        fmtDate(order?.fulfillmentDate ?? null),
        '',
        pickupPoint,
        order?.notes ?? '',
        order?.customerPhone ?? '',
        order?.customerAddress ?? '- -',
      ].map(csvCell).join(',')
    })

    const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ORDER SUMMARY FROM DATE - ${date} to date ${date}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const q = search.trim().toLowerCase()
  const productRecordsMode = isProductRecords()

  const products = (data?.products ?? []).filter((p) =>
    q ? p.productName.toLowerCase().includes(q) : true,
  )

  const rawCatalogueItems = (data?.catalogueItems ?? []).filter((i) =>
    q ? i.itemName.toLowerCase().includes(q) : true,
  )

  // NAME_ONLY: aggregate by itemName — kitchen only cares about what to make, not who ordered it
  const aggregatedItems: { itemName: string; quantity: number }[] = productRecordsMode
    ? []
    : Object.entries(
        rawCatalogueItems.reduce<Record<string, number>>((acc, i) => {
          acc[i.itemName] = (acc[i.itemName] ?? 0) + i.quantity
          return acc
        }, {}),
      )
        .map(([itemName, quantity]) => ({ itemName, quantity }))
        .sort((a, b) => a.itemName.localeCompare(b.itemName))

  const catalogueItems = productRecordsMode ? rawCatalogueItems : []
  const hasData = (data?.products.length ?? 0) > 0 || (data?.catalogueItems.length ?? 0) > 0
  const hasOrders = (ordersData?.items.length ?? 0) > 0

  const { names: catalogueNames, customers, grid } = groupByCatalogue(catalogueItems)

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-6">
      {/* Mobile header */}
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden print:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h1 className="text-base font-semibold text-gray-900">{t('nav_production')}</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={downloadCSV}
              className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-700"
              aria-label="Download CSV"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
            <button
              onClick={handlePrint}
              className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-700"
              aria-label={t('common_print')}
            >
              <PrintIcon />
            </button>
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => { setDate(e.target.value); setSearch('') }}
            className="w-36 shrink-0 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
          />
          <div className="relative flex-1">
            <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('productions_queueSearchPlaceholder')}
              className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </div>
        </div>
      </header>

      {/* Desktop header */}
      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10 print:hidden">
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('nav_production')}</h1>
        <div className="relative">
          <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter item or customer…"
            className="pl-8 pr-3 py-1.5 w-52 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
          />
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => { setDate(e.target.value); setSearch('') }}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
        />
        {productRecordsMode && (
          <button
            onClick={() => navigate('/productions/new')}
            className="bg-brand-500 text-white text-sm font-medium px-4 py-1.5 rounded-lg hover:bg-brand-600 transition-colors"
          >
            {t('productions_newPlan')}
          </button>
        )}
        <button
          onClick={downloadCSV}
          className="flex items-center gap-1.5 text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 px-3 py-1.5 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          CSV
        </button>
        <button
          onClick={handlePrint}
          className="flex items-center gap-1.5 text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 px-3 py-1.5 rounded-lg transition-colors"
        >
          <PrintIcon />
          {t('common_print')}
        </button>
      </header>

      <div ref={printRef} className="p-4 md:px-6 md:py-5 space-y-6">
        {/* Print title */}
        <div className="hidden print:block mb-4">
          <h2 className="text-xl font-bold text-gray-900">{t('productions_queuePrintTitle').replace('{date}', date)}</h2>
        </div>

        {isLoading && <LoadingSpinner />}
        {isError && <ErrorState onRetry={() => void refetch()} />}

        {/* Orders for this date */}
        {hasOrders && (
          <section>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('productions_ordersForDate').replace('{date}', date)}</h2>
            <div className="space-y-2">
              {ordersData?.items.map((order) => {
                const total = order.totalAmount != null ? order.totalAmount / 100 : null
                const paid = order.amountPaid != null ? order.amountPaid / 100 : null
                const balance = total !== null ? total - (paid ?? 0) : null
                const timeStr = new Date(order.createdAt).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => navigate(`/orders/${order.id}`)}
                    className="w-full text-left bg-white rounded-2xl border border-gray-100 shadow-card p-4 hover:border-brand-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">{order.customerName ?? '—'}</p>
                        {order.customerAddress && (
                          <p className="text-xs text-gray-500 mt-0.5 truncate">{order.customerAddress}</p>
                        )}
                        <p className="text-xs text-gray-400 mt-0.5">{t('productions_queueOrderReceived').replace('{time}', timeStr)}</p>
                      </div>
                      <div className="text-right shrink-0">
                        {total !== null && (
                          <p className="text-sm font-semibold text-gray-900">RM {formatRm(total)}</p>
                        )}
                        {balance !== null && balance > 0 && (
                          <p className="text-xs text-amber-600 font-medium mt-0.5">{t('orders_balanceAmt').replace('{amount}', formatRm(balance))}</p>
                        )}
                        {balance !== null && balance <= 0 && (
                          <p className="text-xs text-emerald-600 font-medium mt-0.5">{t('orders_paidLabel')}</p>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {!isLoading && !isError && !hasData && !hasOrders && (
          <div className="text-center py-16 text-gray-400">
            <p className="text-sm">{t('productions_queueEmpty').replace('{date}', date)}</p>
          </div>
        )}

        {!isLoading && !isError && hasData && q && products.length === 0 && catalogueItems.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <p className="text-sm">{t('productions_queueNoMatch').replace('{search}', search)}</p>
          </div>
        )}

        {!isLoading && !isError && hasData && (
          <>
            {/* Product Records mode — two sections */}
            {productRecordsMode && (
              <>
                {/* Section 1: Product summary table */}
                {products.length > 0 && (
                  <section>
                    <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('productions_sectionProducts')}</h2>
                    {/* Mobile cards */}
                    <div className="md:hidden space-y-2">
                      {products.map((p) => (
                        <div key={p.productId} className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium text-gray-900">{p.productName}</p>
                              <p className="text-xs text-gray-500 mt-0.5">{p.orderCount} order{p.orderCount !== 1 ? 's' : ''}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-lg font-bold text-brand-700 tabular-nums">
                                {p.totalQty} <span className="text-sm font-normal text-gray-500">{p.unit}</span>
                              </p>
                              <button
                                onClick={() => navigate(`/productions/new?productId=${p.productId}&date=${date}`)}
                                className="mt-1 text-xs text-brand-600 hover:underline print:hidden"
                              >
                                {t('productions_planLink')}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Desktop table */}
                    <div className="hidden md:block bg-white rounded-xl border border-gray-100 shadow-card overflow-hidden">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="text-left px-4 py-3 font-medium text-gray-500">{t('productions_colProduct')}</th>
                            <th className="text-right px-4 py-3 font-medium text-gray-500">{t('productions_colTotalQty')}</th>
                            <th className="text-right px-4 py-3 font-medium text-gray-500">{t('productions_colOrders')}</th>
                            <th className="px-4 py-3 print:hidden" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {products.map((p) => (
                            <tr key={p.productId} className="hover:bg-gray-50 transition-colors">
                              <td className="px-4 py-3 font-medium text-gray-900">{p.productName}</td>
                              <td className="px-4 py-3 text-right tabular-nums font-semibold text-brand-700">
                                {p.totalQty} <span className="text-xs font-normal text-gray-500">{p.unit}</span>
                              </td>
                              <td className="px-4 py-3 text-right text-gray-500">{p.orderCount}</td>
                              <td className="px-4 py-3 print:hidden">
                                <button
                                  onClick={() => navigate(`/productions/new?productId=${p.productId}&date=${date}`)}
                                  className="text-xs text-brand-600 hover:underline"
                                >
                                  {t('productions_planLink')}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Section 2: Catalogue matrix (customer × item) */}
                {catalogueItems.length > 0 && (
                  <section>
                    <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('productions_sectionCatalogueByCustomer')}</h2>
                    {/* Mobile: flat list */}
                    <div className="md:hidden space-y-2">
                      {customers.map((customer) => (
                        <div key={customer} className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
                          <p className="text-sm font-semibold text-gray-900 mb-2">{customer}</p>
                          <ul className="space-y-1">
                            {catalogueNames.filter((n) => grid[customer]?.[n]).map((name) => (
                              <li key={name} className="flex justify-between text-sm">
                                <span className="text-gray-700">{name}</span>
                                <span className="font-medium tabular-nums text-gray-900">{grid[customer][name]}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                    {/* Desktop matrix */}
                    <div className="hidden md:block bg-white rounded-xl border border-gray-100 shadow-card overflow-x-auto">
                      <table className="text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="text-left px-4 py-3 font-medium text-gray-500 whitespace-nowrap">{t('productions_colCustomer')}</th>
                            {catalogueNames.map((name) => (
                              <th key={name} className="text-right px-3 py-3 font-medium text-gray-500 whitespace-nowrap">{name}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {customers.map((customer) => (
                            <tr key={customer} className="hover:bg-gray-50 transition-colors">
                              <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{customer}</td>
                              {catalogueNames.map((name) => (
                                <td key={name} className="px-3 py-3 text-right tabular-nums text-gray-700">
                                  {grid[customer]?.[name] ?? '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                          {/* Totals row */}
                          <tr className="bg-gray-50 font-semibold">
                            <td className="px-4 py-3 text-gray-700">{t('common_total')}</td>
                            {catalogueNames.map((name) => {
                              const total = customers.reduce((sum, c) => sum + (grid[c]?.[name] ?? 0), 0)
                              return (
                                <td key={name} className="px-3 py-3 text-right tabular-nums text-brand-700">{total || '—'}</td>
                              )
                            })}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* Name Only mode — aggregated by item name, no customer */}
            {!productRecordsMode && aggregatedItems.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('productions_sectionItems')}</h2>
                {/* Mobile cards */}
                <div className="md:hidden space-y-2">
                  {aggregatedItems.map((item) => (
                    <div key={item.itemName} className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-gray-900">{item.itemName}</p>
                        <p className="text-lg font-bold text-brand-700 tabular-nums">{item.quantity}</p>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop table */}
                <div className="hidden md:block bg-white rounded-xl border border-gray-100 shadow-card overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50">
                        <th className="text-left px-4 py-3 font-medium text-gray-500">{t('productions_colItem')}</th>
                        <th className="text-right px-4 py-3 font-medium text-gray-500">{t('productions_colQty')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {aggregatedItems.map((item) => (
                        <tr key={item.itemName} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-900">{item.itemName}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-brand-700">{item.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <style>{`
        @media print {
          body { background: white; }
          .print\\:hidden { display: none !important; }
          .print\\:block { display: block !important; }
        }
      `}</style>
    </div>
  )
}

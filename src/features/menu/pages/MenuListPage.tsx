import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import Pagination from '../../../components/Pagination'
import { useT } from '../../../hooks/useT'
import { centsToRm } from '../../../lib/money'
import type { MenuItem, ListResponse } from '../../../types'

export default function MenuListPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const t = useT()
  const [page, setPage] = useState(1)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['menu', page],
    queryFn: () => apiFetch<ListResponse<MenuItem>>(`/api/v1/menu?page=${page}`, { token }),
    enabled: !!token,
  })

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorState onRetry={() => void refetch()} />

  const items = data?.items ?? []

  function typeLabel(components: MenuItem['components']) {
    if (components.length === 0) return ''
    const uniqueProducts = new Set(components.map((c) => c.productId))
    const totalQty = components.reduce((sum, c) => sum + parseFloat(c.quantity), 0)
    if (uniqueProducts.size === 1 && totalQty === 1) return 'Single'
    if (uniqueProducts.size === 1) return `Pack of ${totalQty}`
    return 'Set'
  }

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-8">
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => window.dispatchEvent(new CustomEvent('open-sidebar'))} className="text-gray-500 p-1 -ml-1" aria-label="Menu">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h1 className="text-base font-semibold text-gray-900">{t('nav_catalogue')}</h1>
          </div>
          <button
            onClick={() => navigate('/catalogue/new')}
            className="w-8 h-8 rounded-full bg-brand-500 flex items-center justify-center"
            aria-label="Add item"
          >
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      </header>

      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('nav_catalogue')}</h1>
        <button
          onClick={() => navigate('/catalogue/new')}
          className="bg-brand-500 text-white font-semibold px-4 py-1.5 rounded-lg text-sm hover:bg-brand-600 transition-colors"
        >
          + Add item
        </button>
      </header>

      <div className="md:px-6 md:py-5">
        {items.length > 0 && (
          <p className="text-xs text-gray-500 px-4 pb-2 md:px-0 md:pb-3">
            Bundles and sets you sell together (e.g., "Gift Box" = 3 Cookies + 1 Card). Link these when creating orders.
          </p>
        )}
        <div className="p-4 md:p-0 space-y-3">
          {items.length === 0 ? (
            <div className="bg-white rounded-xl border-2 border-dashed border-gray-200 p-10 text-center">
              <p className="text-sm font-medium text-gray-500 mb-1">No catalogue items yet</p>
              <p className="text-xs text-gray-400 mb-4">Add your product bundles and sets here.</p>
              <button
                onClick={() => navigate('/catalogue/new')}
                className="bg-brand-500 text-white font-semibold px-4 py-2 rounded-lg text-sm"
              >
                Add first item
              </button>
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(`/catalogue/${item.id}/edit`)}
                className="w-full bg-white rounded-xl border border-gray-100 shadow-card p-4 text-left hover:border-brand-300 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {typeLabel(item.components)} · {item.components.length} product{item.components.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-900">RM {centsToRm(item.price)}</p>
                </div>
              </button>
            ))
          )}

          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />}

          <button
            onClick={() => navigate('/catalogue/new')}
            className="md:hidden w-full border-2 border-dashed border-brand-300 rounded-xl py-3 text-brand-600 text-sm font-medium"
          >
            + Add item
          </button>
        </div>
      </div>
    </div>
  )
}

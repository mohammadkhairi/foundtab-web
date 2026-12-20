import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import { useFormatDate } from '../../../hooks/useFormatDate'
import LoadingSpinner from '../../../components/LoadingSpinner'
import ErrorState from '../../../components/ErrorState'
import type { SaleRecord } from '../../../types'

type Fields = {
  saleDate: string
  grossSales: string
  netSales: string
  cashAmount: string
  cardAmount: string
  refunds: string
  discounts: string
  notes: string
}

function fmt(val: string | null) {
  if (!val) return '—'
  return `RM ${parseFloat(val).toFixed(2)}`
}

function AmountRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="text-sm font-medium text-gray-900 tabular-nums">{fmt(value)}</span>
    </div>
  )
}

function AmountInput({
  label,
  value,
  onChange,
  id,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  id: string
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor={id}>{label}</label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full border border-gray-300 rounded-xl pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          placeholder="0.00"
        />
      </div>
    </div>
  )
}

export default function SalesDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { token, refreshToken } = useAuth()
  const t = useT()
  const { formatDate } = useFormatDate()
  const queryClient = useQueryClient()

  const [editing, setEditing] = useState(false)
  const [fields, setFields] = useState<Fields | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const { data: record, isLoading, isError, refetch } = useQuery({
    queryKey: ['sale-record', id],
    queryFn: () => apiFetch<SaleRecord>(`/api/v1/sales-records/${id!}`, { token }),
    enabled: !!token && !!id,
  })

  function startEdit(r: SaleRecord) {
    setFields({
      saleDate: r.saleDate,
      grossSales: r.grossSales ? String(parseFloat(r.grossSales)) : '',
      netSales: r.netSales ? String(parseFloat(r.netSales)) : '',
      cashAmount: r.cashAmount ? String(parseFloat(r.cashAmount)) : '',
      cardAmount: r.cardAmount ? String(parseFloat(r.cardAmount)) : '',
      refunds: r.refunds ? String(parseFloat(r.refunds)) : '',
      discounts: r.discounts ? String(parseFloat(r.discounts)) : '',
      notes: r.notes ?? '',
    })
    setEditing(true)
  }

  async function handleSave() {
    if (!fields || !id) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    setSaving(true)
    setError(null)
    try {
      const payload: Record<string, unknown> = { saleDate: fields.saleDate }
      if (fields.grossSales) payload.grossSales = parseFloat(fields.grossSales)
      if (fields.netSales) payload.netSales = parseFloat(fields.netSales)
      if (fields.cashAmount) payload.cashAmount = parseFloat(fields.cashAmount)
      if (fields.cardAmount) payload.cardAmount = parseFloat(fields.cardAmount)
      if (fields.refunds) payload.refunds = parseFloat(fields.refunds)
      if (fields.discounts) payload.discounts = parseFloat(fields.discounts)
      payload.notes = fields.notes.trim() || null

      await apiFetch(`/api/v1/sales-records/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
        token: freshToken,
      })
      await queryClient.invalidateQueries({ queryKey: ['sale-record', id] })
      await queryClient.invalidateQueries({ queryKey: ['sales-records'] })
      setEditing(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('sales_saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!id) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    setDeleting(true)
    try {
      await apiFetch(`/api/v1/sales-records/${id}`, { method: 'DELETE', token: freshToken })
      await queryClient.invalidateQueries({ queryKey: ['sales-records'] })
      navigate('/sales')
    } catch {
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  const backButton = (
    <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
      </svg>
    </button>
  )

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-8">
      {/* Mobile header */}
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center gap-3">
          {backButton}
          <h1 className="text-base font-semibold text-gray-900 flex-1">{t('sales_detailTitle')}</h1>
          {record && !editing && (
            <button onClick={() => startEdit(record)} className="text-sm text-brand-600 font-medium">
              {t('common_edit')}
            </button>
          )}
        </div>
      </header>

      {/* Desktop header */}
      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        {backButton}
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('sales_detailTitle')}</h1>
        {record && !editing && (
          <button onClick={() => startEdit(record)} className="text-sm text-gray-600 border border-gray-200 px-4 py-1.5 rounded-lg hover:bg-gray-50 transition-colors">
            {t('common_edit')}
          </button>
        )}
      </header>

      <div className="p-4 md:px-8 md:py-6 md:max-w-lg mx-auto space-y-4">
        {isLoading && <LoadingSpinner />}
        {isError && <ErrorState onRetry={() => void refetch()} />}

        {record && !editing && (
          <>
            {/* Status badge */}
            <div className="flex items-center gap-2">
              <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                record.status === 'SUBMITTED'
                  ? 'bg-green-50 text-green-700'
                  : 'bg-amber-50 text-amber-700'
              }`}>
                {record.status === 'SUBMITTED' ? t('sales_statusSubmitted') : t('sales_statusDraft')}
              </span>
              <span className="text-xs text-gray-400">{formatDate(record.saleDate)}</span>
            </div>

            {/* Amounts */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
              <AmountRow label={t('sales_grossSales')} value={record.grossSales} />
              <AmountRow label={t('sales_netSales')} value={record.netSales} />
              <AmountRow label={t('sales_cashAmount')} value={record.cashAmount} />
              <AmountRow label={t('sales_cardAmount')} value={record.cardAmount} />
              <AmountRow label={t('sales_refunds')} value={record.refunds} />
              <AmountRow label={t('sales_discounts')} value={record.discounts} />
            </div>

            {/* Notes */}
            {record.notes && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">{t('sales_notes')}</p>
                <p className="text-sm text-gray-700">{record.notes}</p>
              </div>
            )}

            {/* Delete button */}
            {!confirmDelete && (
              <button
                onClick={() => setConfirmDelete(true)}
                className="w-full border border-red-200 text-red-500 py-2.5 rounded-xl text-sm font-medium hover:bg-red-50 transition-colors"
              >
                {t('sales_deleteButton')}
              </button>
            )}

            {confirmDelete && (
              <div className="bg-white rounded-2xl border border-red-100 shadow-card p-4 space-y-3">
                <p className="text-sm font-semibold text-gray-900">{t('sales_deleteConfirm')}</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => void handleDelete()}
                    disabled={deleting}
                    className="flex-1 bg-red-500 text-white py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                  >
                    {deleting ? '...' : t('sales_deleteButton')}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 bg-gray-100 text-gray-700 py-2 rounded-xl text-sm font-medium hover:bg-gray-200 transition-colors"
                  >
                    {t('common_cancel')}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Edit form */}
        {record && editing && fields && (
          <>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="edit-date">{t('sales_saleDate')}</label>
                <input
                  id="edit-date"
                  type="date"
                  value={fields.saleDate}
                  onChange={(e) => setFields((prev) => prev ? { ...prev, saleDate: e.target.value } : prev)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
              <AmountInput label={t('sales_grossSales')} value={fields.grossSales} onChange={(v) => setFields((p) => p ? { ...p, grossSales: v } : p)} id="e-gross" />
              <AmountInput label={t('sales_netSales')} value={fields.netSales} onChange={(v) => setFields((p) => p ? { ...p, netSales: v } : p)} id="e-net" />
              <AmountInput label={t('sales_cashAmount')} value={fields.cashAmount} onChange={(v) => setFields((p) => p ? { ...p, cashAmount: v } : p)} id="e-cash" />
              <AmountInput label={t('sales_cardAmount')} value={fields.cardAmount} onChange={(v) => setFields((p) => p ? { ...p, cardAmount: v } : p)} id="e-card" />
              <AmountInput label={t('sales_refunds')} value={fields.refunds} onChange={(v) => setFields((p) => p ? { ...p, refunds: v } : p)} id="e-refunds" />
              <AmountInput label={t('sales_discounts')} value={fields.discounts} onChange={(v) => setFields((p) => p ? { ...p, discounts: v } : p)} id="e-discounts" />
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
              <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="e-notes">{t('sales_notes')}</label>
              <input
                id="e-notes"
                type="text"
                value={fields.notes}
                onChange={(e) => setFields((p) => p ? { ...p, notes: e.target.value } : p)}
                placeholder={t('sales_notesPlaceholder')}
                className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {error && <p className="text-sm text-red-600 text-center">{error}</p>}

            <div className="flex gap-3">
              <button
                onClick={() => void handleSave()}
                disabled={saving || !fields.saleDate}
                className="flex-1 bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
              >
                {saving ? '...' : t('common_save')}
              </button>
              <button
                onClick={() => { setEditing(false); setError(null) }}
                className="px-6 py-3 bg-white border border-gray-200 text-gray-600 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors"
              >
                {t('common_cancel')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

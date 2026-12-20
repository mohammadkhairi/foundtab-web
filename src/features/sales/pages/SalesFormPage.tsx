import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import type { TranslationKey } from '../../../i18n/translations'

type Tab = 'manual' | 'scan'
type ScanPhase = 'upload' | 'review' | 'saving'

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

function today() {
  return new Date().toISOString().slice(0, 10)
}

function emptyFields(): Fields {
  return {
    saleDate: today(),
    grossSales: '',
    netSales: '',
    cashAmount: '',
    cardAmount: '',
    refunds: '',
    discounts: '',
    notes: '',
  }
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

function FieldsForm({
  fields,
  onChange,
  onSubmit,
  saving,
  error,
  t,
  submitLabel,
}: {
  fields: Fields
  onChange: (patch: Partial<Fields>) => void
  onSubmit: () => void
  saving: boolean
  error: string | null
  t: (k: TranslationKey) => string
  submitLabel: string
}) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="sale-date">{t('sales_saleDate')}</label>
          <input
            id="sale-date"
            type="date"
            value={fields.saleDate}
            onChange={(e) => onChange({ saleDate: e.target.value })}
            className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Sales totals</p>
        <AmountInput label={t('sales_grossSales')} value={fields.grossSales} onChange={(v) => onChange({ grossSales: v })} id="gross-sales" />
        <AmountInput label={t('sales_netSales')} value={fields.netSales} onChange={(v) => onChange({ netSales: v })} id="net-sales" />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Payment breakdown</p>
        <AmountInput label={t('sales_cashAmount')} value={fields.cashAmount} onChange={(v) => onChange({ cashAmount: v })} id="cash" />
        <AmountInput label={t('sales_cardAmount')} value={fields.cardAmount} onChange={(v) => onChange({ cardAmount: v })} id="card" />
        <AmountInput label={t('sales_refunds')} value={fields.refunds} onChange={(v) => onChange({ refunds: v })} id="refunds" />
        <AmountInput label={t('sales_discounts')} value={fields.discounts} onChange={(v) => onChange({ discounts: v })} id="discounts" />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
        <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="notes">{t('sales_notes')}</label>
        <input
          id="notes"
          type="text"
          value={fields.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder={t('sales_notesPlaceholder')}
          className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </div>

      {error && <p className="text-sm text-red-600 text-center">{error}</p>}

      <button
        onClick={onSubmit}
        disabled={saving || !fields.saleDate}
        className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
      >
        {saving ? '...' : submitLabel}
      </button>
    </div>
  )
}

export default function SalesFormPage() {
  const navigate = useNavigate()
  const { refreshToken } = useAuth()
  const t = useT()
  const queryClient = useQueryClient()

  const [tab, setTab] = useState<Tab>('scan')
  const [manualFields, setManualFields] = useState<Fields>(emptyFields())
  const [scanFields, setScanFields] = useState<Fields>(emptyFields())
  const [scanPhase, setScanPhase] = useState<ScanPhase>('upload')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)

  async function handleSave(fields: Fields, source: 'MANUAL' | 'SCAN') {
    const freshToken = await refreshToken()
    if (!freshToken) return
    setSaving(true)
    setError(null)
    try {
      const payload: Record<string, unknown> = {
        saleDate: fields.saleDate,
        source,
      }
      if (fields.grossSales) payload.grossSales = parseFloat(fields.grossSales)
      if (fields.netSales) payload.netSales = parseFloat(fields.netSales)
      if (fields.cashAmount) payload.cashAmount = parseFloat(fields.cashAmount)
      if (fields.cardAmount) payload.cardAmount = parseFloat(fields.cardAmount)
      if (fields.refunds) payload.refunds = parseFloat(fields.refunds)
      if (fields.discounts) payload.discounts = parseFloat(fields.discounts)
      if (fields.notes.trim()) payload.notes = fields.notes.trim()

      const record = await apiFetch<{ id: string }>('/api/v1/sales-records', {
        method: 'POST',
        body: JSON.stringify(payload),
        token: freshToken,
      })
      await apiFetch(`/api/v1/sales-records/${record.id}/submit`, {
        method: 'POST',
        token: freshToken,
      })
      void queryClient.invalidateQueries({ queryKey: ['sales-records'] })
      navigate('/sales')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('sales_saveError'))
    } finally {
      setSaving(false)
      setScanPhase('upload')
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    setUploading(true)
    setError(null)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const result = await apiFetch<{
        saleDate: string | null
        grossSales: number | null
        netSales: number | null
        cashAmount: number | null
        cardAmount: number | null
        refunds: number | null
        discounts: number | null
      }>('/api/v1/uploads/closing-report-ocr', {
        method: 'POST',
        body: formData,
        token: freshToken,
      })
      setScanFields({
        saleDate: result.saleDate ?? today(),
        grossSales: result.grossSales != null ? String(result.grossSales) : '',
        netSales: result.netSales != null ? String(result.netSales) : '',
        cashAmount: result.cashAmount != null ? String(result.cashAmount) : '',
        cardAmount: result.cardAmount != null ? String(result.cardAmount) : '',
        refunds: result.refunds != null ? String(result.refunds) : '',
        discounts: result.discounts != null ? String(result.discounts) : '',
        notes: '',
      })
      setScanPhase('review')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('sales_uploadError'))
    } finally {
      setUploading(false)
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
          <h1 className="text-base font-semibold text-gray-900 flex-1">{t('sales_formAddTitle')}</h1>
        </div>
      </header>

      {/* Desktop header */}
      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        {backButton}
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('sales_formAddTitle')}</h1>
      </header>

      <div className="p-4 md:px-8 md:py-6 md:max-w-lg mx-auto space-y-4">

        {/* Tab switcher */}
        <div className="flex bg-white rounded-xl border border-gray-100 p-1 gap-1 shadow-card">
          {(['scan', 'manual'] as Tab[]).map((t_) => (
            <button
              key={t_}
              onClick={() => { setTab(t_); setError(null) }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
                tab === t_ ? 'bg-brand-500 text-white' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {t_ === 'scan' ? t('sales_tabScan') : t('sales_tabManual')}
            </button>
          ))}
        </div>

        {/* Manual tab */}
        {tab === 'manual' && (
          <FieldsForm
            fields={manualFields}
            onChange={(patch) => setManualFields((prev) => ({ ...prev, ...patch }))}
            onSubmit={() => void handleSave(manualFields, 'MANUAL')}
            saving={saving}
            error={error}
            t={t}
            submitLabel={t('sales_submitButton')}
          />
        )}

        {/* Scan tab — upload phase */}
        {tab === 'scan' && scanPhase === 'upload' && (
          <div className="space-y-4">
            <div className="bg-white border-2 border-dashed border-brand-300 rounded-2xl p-6 text-center flex flex-col items-center justify-center min-h-56 gap-4">
              {uploading ? (
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-brand-500 animate-spin mx-auto" />
                  <p className="text-sm text-gray-500">{t('sales_extracting')}</p>
                </div>
              ) : (
                <div className="flex gap-4 w-full justify-center">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex-1 flex flex-col items-center gap-2 py-4 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 transition-colors"
                  >
                    <div className="w-12 h-12 rounded-full bg-brand-100 flex items-center justify-center">
                      <svg className="w-6 h-6 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <span className="text-xs font-medium text-brand-700">Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryRef.current?.click()}
                    className="flex-1 flex flex-col items-center gap-2 py-4 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 transition-colors"
                  >
                    <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center">
                      <svg className="w-6 h-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <span className="text-xs font-medium text-gray-600">Gallery</span>
                  </button>
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={handleFileSelect} className="hidden" />
            <input ref={galleryRef} type="file" accept="image/*" onChange={handleFileSelect} className="hidden" />
            {error && <p className="text-sm text-red-600 text-center">{error}</p>}
            <button onClick={() => setTab('manual')} className="w-full text-brand-600 text-sm font-medium py-2">
              Enter manually instead
            </button>
          </div>
        )}

        {/* Scan tab — review phase */}
        {tab === 'scan' && scanPhase === 'review' && (
          <div className="space-y-4">
            <p className="text-sm text-gray-500 text-center">{t('sales_reviewHint')}</p>
            <FieldsForm
              fields={scanFields}
              onChange={(patch) => setScanFields((prev) => ({ ...prev, ...patch }))}
              onSubmit={() => void handleSave(scanFields, 'SCAN')}
              saving={saving}
              error={error}
              t={t}
              submitLabel={t('sales_submitButton')}
            />
            <button
              onClick={() => { setScanPhase('upload'); setError(null) }}
              className="w-full text-gray-400 text-sm py-1"
            >
              ← Scan again
            </button>
          </div>
        )}

        {/* Saving overlay */}
        {saving && (
          <div className="flex flex-col items-center justify-center py-8 space-y-2">
            <div className="w-8 h-8 rounded-full border-[3px] border-slate-200 border-t-brand-500 animate-spin" />
            <p className="text-sm text-gray-500">{t('common_saving')}</p>
          </div>
        )}
      </div>
    </div>
  )
}

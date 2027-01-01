import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import SearchableSelect from '../../../components/SearchableSelect'
import UnitSelect from '../../../components/UnitSelect'
import { useUserPreferences } from '../../../contexts/UserPreferencesContext'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { formatRm } from '../../../lib/money'
import type { RawMaterial } from '../../../types'

type OcrItem = {
  itemName: string
  quantity: number
  unit: string
  unitPrice: number | null
  totalPrice: number | null
  suggestedRawMaterialId: string | null
  suggestedGenericName: string | null
}

type SplitItem = {
  mappedMaterialId: string | null
  mappedMaterialName: string
  quantity: string
  unit: string
}

type ReviewItem = OcrItem & {
  mappedMaterialId: string | null
  mappedMaterialName: string
  deleted: boolean
  skipped: boolean
  showPicker: boolean
  pendingVariantNames: string[]
  splits: SplitItem[]
}

type FieldState = { supplierName: string; receiptDate: string; totalAmount: string; roundingAdjustment: string }
type Phase = 'upload' | 'summary' | 'review' | 'confirm' | 'saving'

type DraftSnapshot = {
  phase: Phase
  fields: FieldState
  reviewItems: ReviewItem[]
  reviewIdx: number
  rejectedSuggestions: number[]
  trackingIdx: number | null
  roundingEnabled?: boolean
}

const FEE_KEYWORDS = ['gst', 'sst', 'service charge', 'discount', 'rounding', 'fee', 'tax', 'charge']

function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase()
  const t = target.toLowerCase()
  if (t === q) return 1
  if (t.includes(q) || q.includes(t)) return 0.8
  let score = 0
  let ti = 0
  for (let qi = 0; qi < q.length; qi++) {
    const idx = t.indexOf(q[qi]!, ti)
    if (idx >= 0) { score++; ti = idx + 1 }
  }
  return score / Math.max(q.length, t.length)
}

function isFeeItem(itemName: string): boolean {
  const lower = itemName.toLowerCase()
  return FEE_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
    return new RegExp(`\\b${escaped}\\b`).test(lower)
  })
}

type ManualItem = { name: string; materialId: string | null; quantity: string; unit: string }

export default function OcrReviewPage() {
  const navigate = useNavigate()
  const { refreshToken } = useAuth()
  const t = useT()
  const { preferences, patchPreferences } = useUserPreferences()
  const { canUseFeature, isAccessible } = useFeatureFlags()
  const canTrackMaterials = isAccessible('rawMaterials')
  const fileRef = useRef<HTMLInputElement>(null)

  const [phase, setPhase] = useState<Phase>('upload')
  const [uploading, setUploading] = useState(false)
  const [fields, setFields] = useState<FieldState>({ supplierName: '', receiptDate: '', totalAmount: '', roundingAdjustment: '' })
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([])
  const [reviewIdx, setReviewIdx] = useState(0)
  const [rejectedSuggestions, setRejectedSuggestions] = useState<Set<number>>(new Set())
  const [trackingIdx, setTrackingIdx] = useState<number | null>(null)
  const [editingConfirmIdx, setEditingConfirmIdx] = useState<number | null>(null)
  const [editingUnitIdx, setEditingUnitIdx] = useState<number | null>(null)
  const [editingUnitQty, setEditingUnitQty] = useState<string>('')
  const [splittingIdx, setSplittingIdx] = useState<number | null>(null)
  const [variantInputs, setVariantInputs] = useState<Record<number, string>>({})
  const [ocrTotal, setOcrTotal] = useState<string>('')
  const [roundingEnabled, setRoundingEnabled] = useState(true)
  const [confirmingPurchase, setConfirmingPurchase] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [materials, setMaterials] = useState<RawMaterial[]>([])
  const [materialPanelSearch, setMaterialPanelSearch] = useState('')
  const [addingManualItem, setAddingManualItem] = useState(false)
  const [manualItem, setManualItem] = useState<ManualItem>({ name: '', materialId: null, quantity: '', unit: '' })
  const [editingPriceIdx, setEditingPriceIdx] = useState<number | null>(null)
  const [editingPriceValue, setEditingPriceValue] = useState('')
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [pendingDraft, setPendingDraft] = useState<DraftSnapshot | null>(null)

  const saveDraftToDb = useCallback((draft: object, tok: string) => {
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current)
    draftSaveTimerRef.current = setTimeout(() => {
      void apiFetch('/api/v1/purchases/ocr-draft', { method: 'PUT', body: JSON.stringify(draft), token: tok })
    }, 800)
  }, [])

  // Restore in-progress draft from DB on mount
  useEffect(() => {
    refreshToken().then(async (tok) => {
      if (!tok) return
      const [draftData, materialsRes] = await Promise.all([
        apiFetch<{ phase: Phase; fields: FieldState; reviewItems: ReviewItem[]; reviewIdx: number; rejectedSuggestions: number[]; trackingIdx: number | null } | null>(
          '/api/v1/purchases/ocr-draft', { token: tok }
        ).catch(() => null),
        apiFetch<{ items: RawMaterial[] }>('/api/v1/raw-materials', { token: tok }).catch(() => ({ items: [] })),
      ])
      setMaterials(materialsRes.items ?? [])
      if (!draftData || draftData.phase === 'upload' || draftData.phase === 'saving') return
      setPendingDraft(draftData)
    })
  }, [])

  // Save draft to DB whenever in-progress state changes (debounced)
  useEffect(() => {
    if (phase === 'upload' || phase === 'saving') return
    refreshToken().then((tok) => {
      if (!tok) return
      saveDraftToDb({
        phase,
        fields,
        reviewItems,
        reviewIdx,
        rejectedSuggestions: [...rejectedSuggestions],
        trackingIdx,
        roundingEnabled,
      }, tok)
    })
  }, [phase, fields, reviewItems, reviewIdx, rejectedSuggestions, trackingIdx, roundingEnabled, saveDraftToDb])

  const subtotal = useMemo(
    () => reviewItems
      .filter((i) => !i.skipped && !isFeeItem(i.itemName))
      .reduce((sum, i) => sum + (i.totalPrice ?? 0), 0),
    [reviewItems],
  )

  // Keep totalAmount in sync — recalculate when items, rounding, or toggle change
  useEffect(() => {
    const rounding = roundingEnabled ? (parseFloat(fields.roundingAdjustment) || 0) : 0
    const total = subtotal + rounding
    if (total > 0) {
      setFields((prev) => ({ ...prev, totalAmount: total.toFixed(2) }))
    }
  }, [subtotal, roundingEnabled, fields.roundingAdjustment])

  // Derived item categories
  const feeItems = reviewItems.filter((i) => isFeeItem(i.itemName))
  const matchedItems = reviewItems.filter(
    (i) =>
      !isFeeItem(i.itemName) &&
      (i.suggestedRawMaterialId !== null ||
        materials.some((m) => m.name.toLowerCase() === i.itemName.toLowerCase().trim())),
  )
  const unmatchedItems = reviewItems.filter(
    (i) =>
      !isFeeItem(i.itemName) &&
      i.suggestedRawMaterialId === null &&
      !materials.some((m) => m.name.toLowerCase() === i.itemName.toLowerCase().trim()),
  )

  function discardDraft() {
    refreshToken().then((tok) => {
      if (tok) void apiFetch('/api/v1/purchases/ocr-draft', { method: 'DELETE', token: tok })
    })
    setPendingDraft(null)
    setPhase('upload')
    setFields({ supplierName: '', receiptDate: '', totalAmount: '', roundingAdjustment: '' })
    setOcrTotal('')
    setRoundingEnabled(true)
    setReviewItems([])
    setReviewIdx(0)
    setRejectedSuggestions(new Set())
    setTrackingIdx(null)
  }

  async function saveAndExit() {
    const tok = await refreshToken()
    if (tok) {
      try {
        await apiFetch('/api/v1/purchases/ocr-draft', {
          method: 'PUT',
          body: JSON.stringify({ phase, fields, reviewItems, reviewIdx, rejectedSuggestions: [...rejectedSuggestions], trackingIdx, roundingEnabled }),
          token: tok,
        })
      } catch { /* auto-save debounce likely already covered it */ }
    }
    navigate('/purchases')
  }

  function applyDraft(draft: DraftSnapshot) {
    setPhase(draft.phase)
    setFields(draft.fields)
    setReviewItems(draft.reviewItems)
    setReviewIdx(draft.reviewIdx ?? 0)
    setRejectedSuggestions(new Set(draft.rejectedSuggestions ?? []))
    setTrackingIdx(draft.trackingIdx ?? null)
    setRoundingEnabled(draft.roundingEnabled ?? (parseFloat(draft.fields.roundingAdjustment || '0') !== 0))
  }

  function isFirstSkip(items: ReviewItem[], targetIdx: number): boolean {
    const target = items[targetIdx]
    if (!target || target.skipped) return false
    return items.every((r, i) => r.deleted || isFeeItem(r.itemName) || i === targetIdx || !r.skipped)
  }

  function toggleSimpleItem(globalIdx: number) {
    if (isFirstSkip(reviewItems, globalIdx)) setRoundingEnabled(false)
    setReviewItems((prev) =>
      prev.map((r, i) => (i === globalIdx ? { ...r, skipped: !r.skipped } : r)),
    )
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    setUploading(true)
    setError(null)
    setPendingDraft(null)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const result = await apiFetch<{ supplierName: string | null; receiptDate: string | null; totalAmount: number | null; roundingAdjustment: number | null; items: OcrItem[] }>('/api/v1/uploads/receipt-ocr', {
        method: 'POST',
        body: formData,
        token: freshToken,
      })
      setFields({
        supplierName: result.supplierName ?? '',
        receiptDate: result.receiptDate ?? '',
        totalAmount: result.totalAmount !== null ? String(result.totalAmount) : '',
        roundingAdjustment: result.roundingAdjustment !== null ? String(result.roundingAdjustment) : '',
      })
      setOcrTotal(result.totalAmount !== null ? result.totalAmount.toFixed(2) : '')
      setRoundingEnabled(result.roundingAdjustment !== null && result.roundingAdjustment !== 0)
      const memory = preferences.receiptNameMappings
      const supplierKey = result.supplierName?.toLowerCase() ?? ''
      const mapped = result.items.map((item): ReviewItem => {
        const exactMatch = materials.find(
          (m) => m.name.toLowerCase() === item.itemName.toLowerCase().trim(),
        )
        const memKey = `${supplierKey}||${item.itemName.toLowerCase()}`
        const memMatch = memory[memKey] ? materials.find((m) => m.id === memory[memKey]) : undefined
        const materialId = memMatch?.id ?? item.suggestedRawMaterialId ?? exactMatch?.id ?? null
        const materialName =
          memMatch?.name ??
          item.suggestedGenericName ??
          exactMatch?.name ??
          item.itemName
        return {
          ...item,
          mappedMaterialId: materialId,
          mappedMaterialName: materialName,
          deleted: false,
          skipped: isFeeItem(item.itemName),
          showPicker: false,
          pendingVariantNames: [],
          splits: [],
        }
      })
      setReviewItems(mapped)
      setReviewIdx(0)
      setRejectedSuggestions(new Set())
      setTrackingIdx(null)
      // Skip review phase if there are no unmatched items (using initial derivation)
      const hasUnmatched = result.items.some(
        (item) =>
          !isFeeItem(item.itemName) &&
          item.suggestedRawMaterialId === null &&
          !materials.some((m) => m.name.toLowerCase() === item.itemName.toLowerCase().trim()),
      )
      setPhase(canTrackMaterials && hasUnmatched ? 'summary' : 'confirm')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('purchases_uploadError'))
    } finally {
      setUploading(false)
    }
  }

  function updateField(field: keyof FieldState) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setFields((prev) => ({ ...prev, [field]: e.target.value }))
  }

  function advanceReview() {
    const next = reviewIdx + 1
    if (next >= unmatchedItems.length) {
      setPhase('confirm')
    } else {
      setReviewIdx(next)
      setTrackingIdx(null)
    }
  }

  function confirmSuggestion(idx: number) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    setReviewItems((prev) =>
      prev.map((r, i) =>
        i === globalIdx
          ? { ...r, mappedMaterialId: item.suggestedRawMaterialId, mappedMaterialName: item.suggestedGenericName ?? item.itemName }
          : r,
      ),
    )
    advanceReview()
  }

  function rejectSuggestion(idx: number) {
    setRejectedSuggestions((prev) => new Set([...prev, idx]))
    setTrackingIdx(null)
  }

  function skipItem(idx: number) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    if (isFirstSkip(reviewItems, globalIdx)) setRoundingEnabled(false)
    setReviewItems((prev) =>
      prev.map((r, i) => (i === globalIdx ? { ...r, skipped: true } : r)),
    )
    advanceReview()
  }

  function trackItem(idx: number) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    const prefill = (item.suggestedGenericName ?? item.itemName).toUpperCase()
    setReviewItems((prev) =>
      prev.map((r, i) => (i === globalIdx ? { ...r, mappedMaterialName: prefill } : r)),
    )
    setTrackingIdx(idx)
  }

  function updateItemName(idx: number, name: string) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    setReviewItems((prev) =>
      prev.map((r, i) => (i === globalIdx ? { ...r, mappedMaterialName: name.toUpperCase() } : r)),
    )
  }

  function setShowPickerForIdx(idx: number) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    setReviewItems((prev) =>
      prev.map((r, i) => (i === globalIdx ? { ...r, showPicker: true } : r)),
    )
  }

  function linkToExisting({ idx, materialId, typedName }: { idx: number; materialId: string; typedName?: string }) {
    const item = unmatchedItems[idx]
    if (!item) return
    const globalIdx = reviewItems.findIndex((r) => r === item)
    if (materialId === '__new__') {
      const nameToUse = typedName?.trim() ? typedName.trim().toUpperCase() : item.itemName
      setReviewItems((prev) =>
        prev.map((r, i) =>
          i === globalIdx ? { ...r, mappedMaterialId: null, mappedMaterialName: nameToUse, showPicker: false } : r,
        ),
      )
    } else {
      const mat = materials.find((m) => m.id === materialId)
      const mappingKey = `${fields.supplierName.toLowerCase()}||${item.itemName.toLowerCase()}`
      patchPreferences({ receiptNameMappings: { ...preferences.receiptNameMappings, [mappingKey]: materialId } })
      setReviewItems((prev) =>
        prev.map((r, i) =>
          i === globalIdx
            ? { ...r, mappedMaterialId: materialId, mappedMaterialName: mat?.name ?? item.itemName, showPicker: false }
            : r,
        ),
      )
      advanceReview()
    }
  }

  function openSplit(confirmIdx: number) {
    const item = confirmedItems[confirmIdx]
    if (!item) return
    const globalIdx = reviewItems.indexOf(item)
    if (item.splits.length === 0) {
      setReviewItems((prev) =>
        prev.map((r, ri) =>
          ri === globalIdx
            ? {
                ...r,
                splits: [
                  { mappedMaterialId: item.mappedMaterialId, mappedMaterialName: item.mappedMaterialName, quantity: String(item.quantity), unit: item.unit },
                  { mappedMaterialId: null, mappedMaterialName: '', quantity: '', unit: item.unit },
                ],
              }
            : r,
        ),
      )
    }
    setSplittingIdx(confirmIdx)
    setEditingConfirmIdx(null)
    setEditingUnitIdx(null)
  }

  function updateSplit({ confirmIdx, splitIdx, patch }: { confirmIdx: number; splitIdx: number; patch: Partial<SplitItem> }) {
    const item = confirmedItems[confirmIdx]
    if (!item) return
    const globalIdx = reviewItems.indexOf(item)
    setReviewItems((prev) =>
      prev.map((r, ri) =>
        ri === globalIdx
          ? { ...r, splits: r.splits.map((s, si) => si === splitIdx ? { ...s, ...patch } : s) }
          : r,
      ),
    )
  }

  function addSplitRow(confirmIdx: number) {
    const item = confirmedItems[confirmIdx]
    if (!item) return
    const globalIdx = reviewItems.indexOf(item)
    setReviewItems((prev) =>
      prev.map((r, ri) =>
        ri === globalIdx
          ? { ...r, splits: [...r.splits, { mappedMaterialId: null, mappedMaterialName: '', quantity: '', unit: '' }] }
          : r,
      ),
    )
  }

  function removeSplitRow(confirmIdx: number, splitIdx: number) {
    const item = confirmedItems[confirmIdx]
    if (!item) return
    const globalIdx = reviewItems.indexOf(item)
    setReviewItems((prev) =>
      prev.map((r, ri) =>
        ri === globalIdx
          ? { ...r, splits: r.splits.filter((_, si) => si !== splitIdx) }
          : r,
      ),
    )
  }

  function clearSplits(confirmIdx: number) {
    const item = confirmedItems[confirmIdx]
    if (!item) return
    const globalIdx = reviewItems.indexOf(item)
    setReviewItems((prev) =>
      prev.map((r, ri) => ri === globalIdx ? { ...r, splits: [] } : r),
    )
    setSplittingIdx(null)
  }

  async function handleConfirm() {
    const freshToken = await refreshToken()
    if (!freshToken) return
    setPhase('saving')
    setError(null)
    const activeItems = reviewItems.filter((i) => !i.deleted && !i.skipped && !isFeeItem(i.itemName))

    // Flatten splits into individual payload items, tracking variant queues by submit index
    type PayloadItem = {
      rawMaterialId?: string
      rawMaterialName: string
      purchasedAs?: string
      quantity: number
      purchaseUnit: string
      pricePerUnit?: number
      totalPrice?: number
    }
    const payloadItems: PayloadItem[] = []
    const variantQueue: { names: string[] }[] = []

    for (const item of activeItems) {
      const validSplits = item.splits.filter((s) => s.mappedMaterialName.trim() && Number(s.quantity) > 0)
      if (validSplits.length > 0) {
        for (const s of validSplits) {
          const splitName = s.mappedMaterialName.trim().toUpperCase()
          if (!splitName) continue
          payloadItems.push({
            rawMaterialId: s.mappedMaterialId ?? undefined,
            rawMaterialName: splitName,
            quantity: Number(s.quantity),
            purchaseUnit: (s.unit || item.unit || 'pcs').trim().slice(0, 20),
          })
          variantQueue.push({ names: [] })
        }
      } else {
        // For non-material-tracking plans, fall back to the OCR item name directly
        const mappedName = item.mappedMaterialName.trim().toUpperCase()
        const matName = mappedName || item.itemName.trim().toUpperCase()
        if (!matName) continue
        const receiptName = item.itemName.trim().toUpperCase()
        const purchasedAs = receiptName && receiptName !== matName ? receiptName.slice(0, 200) : undefined
        payloadItems.push({
          rawMaterialId: item.mappedMaterialId ?? undefined,
          rawMaterialName: matName.slice(0, 200),
          ...(purchasedAs ? { purchasedAs } : {}),
          quantity: item.quantity > 0 ? item.quantity : 1,
          purchaseUnit: (item.unit || 'pcs').trim().slice(0, 20),
          ...(item.unitPrice !== null && item.unitPrice >= 0 ? { pricePerUnit: Math.round(item.unitPrice * 100) } : {}),
          ...(item.totalPrice !== null && item.totalPrice >= 0 ? { totalPrice: Math.round(item.totalPrice * 100) } : {}),
        })
        variantQueue.push({ names: item.pendingVariantNames })
      }
    }

    // Validate receipt date — default to today if OCR couldn't extract one
    const rawDate = fields.receiptDate.trim()
    const isValidDate =
      /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(rawDate) &&
      (() => { const d = new Date(`${rawDate}T00:00:00`); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === rawDate })()
    const receiptDate = isValidDate ? rawDate : new Date().toISOString().slice(0, 10)

    // Guard totalAmount — reject NaN/negative
    const parsedTotal = fields.totalAmount !== '' ? parseFloat(fields.totalAmount) : NaN
    const totalAmount = !isNaN(parsedTotal) && parsedTotal >= 0 ? Math.round(parsedTotal * 100) : undefined

    const parsedRounding = roundingEnabled && fields.roundingAdjustment !== '' ? parseFloat(fields.roundingAdjustment) : 0
    const roundingAdjustment = parsedRounding !== 0 ? Math.round(parsedRounding * 100) : undefined

    try {
      const draft = await apiFetch<{ id: string }>('/api/v1/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: fields.supplierName.trim() || undefined,
          receiptDate,
          totalAmount,
          roundingAdjustment,
          items: payloadItems,
        }),
        token: freshToken,
      })
      // Always submit to finalize the purchase (changes DRAFT → SUBMITTED)
      const submitted = await apiFetch<{ items: Array<{ id: string; rawMaterialId: string | null }> }>(
        `/api/v1/purchases/${draft.id}/submit`,
        { method: 'POST', token: freshToken },
      )
      // Only create variants for plans that track raw materials
      if (canTrackMaterials) {
        for (let i = 0; i < variantQueue.length; i++) {
          const { names } = variantQueue[i]!
          if (!names.length) continue
          const submittedItem = submitted?.items?.[i]
          if (!submittedItem?.rawMaterialId) continue
          for (const variantName of names) {
            try {
              await apiFetch(`/api/v1/raw-materials/${submittedItem.rawMaterialId}/variants`, {
                method: 'POST',
                body: JSON.stringify({ name: variantName }),
                token: freshToken,
              })
            } catch { /* non-fatal */ }
          }
        }
      }
      void apiFetch('/api/v1/purchases/ocr-draft', { method: 'DELETE', token: freshToken })
      navigate('/purchases')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('purchases_saveError'))
      setPhase('confirm')
    }
  }

  const currentUnmatchedItem = unmatchedItems[reviewIdx] as ReviewItem | undefined
  const confirmedItems = reviewItems.filter((i) => !i.deleted && !i.skipped && !isFeeItem(i.itemName))

  const panelMaterials = useMemo(() => {
    const q = materialPanelSearch.trim().toLowerCase()
    return materials
      .filter((m) => !q || m.name.toLowerCase().includes(q))
      .map((m) => ({
        m,
        score: currentUnmatchedItem ? fuzzyScore(currentUnmatchedItem.itemName, m.name) : 0,
      }))
      .sort((a, b) => b.score - a.score || a.m.name.localeCompare(b.m.name))
  }, [materials, materialPanelSearch, currentUnmatchedItem])

  function handleMaterialPanelClick(material: RawMaterial) {
    if (!currentUnmatchedItem) return
    const globalIdx = reviewItems.findIndex((r) => r === currentUnmatchedItem)
    const mappingKey = `${fields.supplierName.toLowerCase()}||${currentUnmatchedItem.itemName.toLowerCase()}`
    patchPreferences({ receiptNameMappings: { ...preferences.receiptNameMappings, [mappingKey]: material.id } })
    setReviewItems((prev) =>
      prev.map((r, i) =>
        i === globalIdx
          ? { ...r, mappedMaterialId: material.id, mappedMaterialName: material.name, showPicker: false }
          : r,
      ),
    )
    setTrackingIdx(null)
    advanceReview()
  }

  const backButton = (
    <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
      </svg>
    </button>
  )

  return (
    <div className="min-h-screen bg-brand-50 pb-20 md:pb-8 flex flex-col">
      <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10 md:hidden">
        <div className="flex items-center gap-3">
          {backButton}
          <h1 className="text-base font-semibold text-gray-900 flex-1">{t('purchases_scan')}</h1>
          {phase !== 'upload' && phase !== 'saving' && (
            <div className="flex items-center gap-3">
              <button onClick={() => void saveAndExit()} className="text-xs text-brand-600 font-medium">
                Save & exit
              </button>
              <button onClick={discardDraft} className="text-xs text-gray-400 hover:text-red-500 transition-colors">
                Discard
              </button>
            </div>
          )}
        </div>
      </header>

      <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
        {backButton}
        <h1 className="text-base font-semibold text-gray-900 flex-1">{t('purchases_scan')}</h1>
        {phase !== 'upload' && phase !== 'saving' && (
          <div className="flex items-center gap-4">
            <button onClick={() => void saveAndExit()} className="text-sm text-brand-600 font-medium hover:text-brand-700 transition-colors">
              Save & exit
            </button>
            <button onClick={discardDraft} className="text-sm text-gray-400 hover:text-red-500 transition-colors">
              Discard draft
            </button>
          </div>
        )}
      </header>

      <div className={phase === 'upload' ? 'flex-1 flex flex-col items-center justify-center p-4 w-full' : 'p-4 md:px-8 md:py-6 md:max-w-4xl mx-auto w-full'}>

        {/* Upload phase */}
        {phase === 'upload' && (
          <div className="space-y-4 w-full max-w-lg">
            {pendingDraft && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-amber-900">In-progress scan found</p>
                    <p className="text-xs text-amber-600 mt-0.5">
                      {pendingDraft.reviewItems.filter((i) => !isFeeItem(i.itemName)).length} items — tap to continue
                    </p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      onClick={() => {
                        refreshToken().then((tok) => {
                          if (tok) void apiFetch('/api/v1/purchases/ocr-draft', { method: 'DELETE', token: tok })
                        })
                        setPendingDraft(null)
                      }}
                      className="text-xs text-amber-700 font-medium px-3 py-1.5 rounded-lg border border-amber-300 hover:bg-amber-100 transition-colors"
                    >
                      Discard
                    </button>
                    <button
                      onClick={() => { applyDraft(pendingDraft); setPendingDraft(null) }}
                      className="text-xs bg-amber-500 text-white font-medium px-3 py-1.5 rounded-lg hover:bg-amber-600 transition-colors"
                    >
                      Continue →
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="bg-white border-2 border-dashed border-brand-300 rounded-2xl overflow-hidden">
              {uploading ? (
                <div className="flex flex-col items-center justify-center gap-3 py-16 px-6">
                  <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-brand-500 animate-spin" />
                  <p className="text-sm text-gray-500">{t('purchases_extracting')}</p>
                </div>
              ) : (
                <div className="w-full flex flex-col items-center gap-5 py-10 px-6 text-center">
                  <div className="w-16 h-16 rounded-full bg-brand-50 border-2 border-brand-200 flex items-center justify-center">
                    <svg className="w-8 h-8 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-gray-900">{t('purchases_takePhoto')}</p>
                    <p className="text-sm text-gray-500 mt-1">{t('purchases_takePhotoDesc')}</p>
                  </div>
                  <div className="flex gap-3 w-full">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex-1 bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl"
                    >
                      {t('common_camera')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleFileSelect} className="hidden" />
            {error && <p className="text-sm text-red-600 text-center">{error}</p>}
            <button onClick={() => navigate('/purchases/new')} className="w-full text-brand-600 text-sm font-medium py-2">
              {t('purchases_manualEntry')}
            </button>
          </div>
        )}

        {/* Summary phase */}
        {phase === 'summary' && (
          <div className="space-y-4">
            {/* Purchase header fields */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">{t('purchases_supplier')}</label>
                <input type="text" value={fields.supplierName} onChange={updateField('supplierName')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">{t('purchases_date')}</label>
                <input type="date" value={fields.receiptDate} onChange={updateField('receiptDate')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div className="border-t border-gray-100 pt-3 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Subtotal</span>
                  <span className="font-medium text-gray-900 tabular-nums">RM {subtotal.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500">Rounding adjustment</span>
                  <button
                    type="button"
                    onClick={() => setRoundingEnabled((e) => !e)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${roundingEnabled ? 'bg-brand-500' : 'bg-gray-200'}`}
                    aria-label="Toggle rounding"
                  >
                    <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${roundingEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                {roundingEnabled && (
                  <input type="number" inputMode="decimal" step="0.01" value={fields.roundingAdjustment} onChange={updateField('roundingAdjustment')} placeholder="0.00" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                )}
                <div className="flex justify-between text-sm font-semibold border-t border-gray-100 pt-2">
                  <span className="text-gray-900">Total</span>
                  <span className="text-gray-900 tabular-nums">RM {fields.totalAmount || subtotal.toFixed(2)}</span>
                </div>
                {ocrTotal && <p className="text-[11px] text-gray-400">OCR read: RM {ocrTotal}</p>}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-3">
              <p className="font-semibold text-gray-900">Receipt has {reviewItems.length} items</p>
              {matchedItems.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-green-500">✓</span>
                  <span className="text-sm text-gray-700">{matchedItems.length} items — already in your stock. Matched.</span>
                </div>
              )}
              {unmatchedItems.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-amber-500">?</span>
                  <span className="text-sm text-gray-700">{unmatchedItems.length} new item{unmatchedItems.length !== 1 ? 's' : ''} — we need your help to identify them.</span>
                </div>
              )}
              {feeItems.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-gray-400">✕</span>
                  <span className="text-sm text-gray-500">{feeItems.length} items — fees/taxes, we'll skip them.</span>
                </div>
              )}
            </div>

            <button
              onClick={() => setPhase('review')}
              className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm"
            >
              Review {unmatchedItems.length} items →
            </button>
          </div>
        )}

        {/* Review phase — one unmatched item at a time */}
        {phase === 'review' && currentUnmatchedItem && (
          <div className="md:flex md:gap-5 md:items-start">

            {/* ── Left: review card ─────────────────────────────────────── */}
            <div className="md:flex-1 space-y-4">

              {/* Mobile quick-pick strip — top fuzzy matches */}
              {materials.length > 0 && (
                <div className="md:hidden">
                  <p className="text-xs text-gray-400 mb-2">Your materials — tap to match:</p>
                  <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                    {panelMaterials.slice(0, 8).map(({ m, score }) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleMaterialPanelClick(m)}
                        className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          score > 0.5
                            ? 'bg-brand-500 text-white border-brand-500'
                            : 'bg-white text-gray-700 border-gray-200 hover:border-brand-300 hover:bg-brand-50'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Case A: LLM matched to existing and user has NOT rejected */}
              {currentUnmatchedItem.suggestedRawMaterialId !== null && !rejectedSuggestions.has(reviewIdx) && (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
                    <p className="text-xs text-gray-400 mb-1">{currentUnmatchedItem.itemName}</p>
                    <p className="text-sm text-gray-600">
                      {currentUnmatchedItem.quantity} {currentUnmatchedItem.unit}
                      {currentUnmatchedItem.totalPrice ? ` · RM ${formatRm(currentUnmatchedItem.totalPrice)}` : ''}
                    </p>
                    <div className="mt-4">
                      <p className="text-sm font-medium text-gray-900 mb-3">Is this the same as:</p>
                      <button
                        onClick={() => confirmSuggestion(reviewIdx)}
                        className="w-full flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-xl text-sm font-medium text-green-700"
                      >
                        <span>✓</span> Yes — {currentUnmatchedItem.suggestedGenericName}
                      </button>
                      <button
                        onClick={() => rejectSuggestion(reviewIdx)}
                        className="w-full mt-2 flex items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-600"
                      >
                        <span>✕</span> No, it's different
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-center text-gray-400">Item {reviewIdx + 1} of {unmatchedItems.length}</p>
                </div>
              )}

              {/* Case B: New item OR rejected suggestion — not yet tracking */}
              {(currentUnmatchedItem.suggestedRawMaterialId === null || rejectedSuggestions.has(reviewIdx)) &&
                trackingIdx !== reviewIdx &&
                !currentUnmatchedItem.showPicker && (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-4">
                    <div>
                      <p className="text-xs text-gray-400 mb-1">{currentUnmatchedItem.itemName}</p>
                      <p className="text-sm text-gray-600">
                        {currentUnmatchedItem.quantity} {currentUnmatchedItem.unit}
                        {currentUnmatchedItem.totalPrice ? ` · RM ${formatRm(currentUnmatchedItem.totalPrice)}` : ''}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900 mb-3">Do you want to track this in your stock?</p>
                      {canUseFeature('purchases.link_raw_materials') && (
                        <button
                          onClick={() => trackItem(reviewIdx)}
                          className="w-full flex items-center gap-3 p-3 bg-brand-50 border border-brand-200 rounded-xl text-sm font-medium text-brand-700 mb-2"
                        >
                          <span>✓</span> Yes, track this item
                        </button>
                      )}
                      <button
                        onClick={() => skipItem(reviewIdx)}
                        className="w-full flex items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-600"
                      >
                        <span>✕</span> No, skip it
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-center text-gray-400">Item {reviewIdx + 1} of {unmatchedItems.length}</p>
                </div>
              )}

              {/* Case B: tracking — name editing sub-view */}
              {trackingIdx === reviewIdx && !currentUnmatchedItem.showPicker && (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-3">
                    <p className="text-xs text-gray-400 mb-1">{currentUnmatchedItem.itemName}</p>
                    <p className="text-sm font-medium text-gray-900">What do you call this item?</p>
                    <input
                      type="text"
                      value={currentUnmatchedItem.mappedMaterialName}
                      onChange={(e) => updateItemName(reviewIdx, e.target.value)}
                      className="w-full border border-amber-200 bg-amber-50 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                    <p className="text-xs text-gray-400">Use a simple name, e.g. "TEPUNG GANDUM" not "TEPUNG GANDUM CAP SAWAH"</p>
                    <button
                      onClick={() => advanceReview()}
                      className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm"
                    >
                      Save & next →
                    </button>
                    <button
                      onClick={() => setShowPickerForIdx(reviewIdx)}
                      className="block w-full text-center text-xs text-brand-600 font-medium"
                    >
                      Link to existing item instead →
                    </button>
                  </div>
                  <p className="text-xs text-center text-gray-400">Item {reviewIdx + 1} of {unmatchedItems.length}</p>
                </div>
              )}

              {/* Picker sub-view */}
              {currentUnmatchedItem.showPicker && (() => {
                const topMatches = panelMaterials.filter(({ score }) => score > 0.3).slice(0, 3)
                return (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-3">
                      <p className="text-xs text-gray-400 mb-1">{currentUnmatchedItem.itemName}</p>
                      <p className="text-sm font-medium text-gray-900">Search your stock:</p>
                      {topMatches.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-xs text-gray-400">Quick picks:</p>
                          <div className="flex flex-wrap gap-2">
                            {topMatches.map(({ m }) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => linkToExisting({ idx: reviewIdx, materialId: m.id })}
                                className="px-3 py-1.5 bg-brand-50 border border-brand-200 text-brand-700 text-xs font-medium rounded-full hover:bg-brand-100 transition-colors"
                              >
                                {m.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <SearchableSelect
                        value={currentUnmatchedItem.mappedMaterialId ?? '__new__'}
                        onChange={(id, typedName) => linkToExisting({ idx: reviewIdx, materialId: id, typedName })}
                        options={materials.map((m) => ({ id: m.id, label: m.name, sublabel: m.baseUnit }))}
                        createOption={{ id: '__new__', label: (q) => q ? `Add as new: "${q.toUpperCase()}" →` : 'Add as new item →' }}
                        placeholder="Type to search..."
                        searchPlaceholder="Search or type a name to add new…"
                      />
                    </div>
                    <p className="text-xs text-center text-gray-400">Item {reviewIdx + 1} of {unmatchedItems.length}</p>
                  </div>
                )
              })()}
            </div>

            {/* ── Right: materials panel (desktop only) ─────────────────── */}
            {materials.length > 0 && (
              <div className="hidden md:flex md:flex-col md:w-64 md:flex-shrink-0 md:sticky md:top-20">
                <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Your Materials</p>
                    <input
                      type="text"
                      value={materialPanelSearch}
                      onChange={(e) => setMaterialPanelSearch(e.target.value)}
                      placeholder="Search…"
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-400"
                    />
                  </div>
                  <ul className="divide-y divide-gray-50 overflow-y-auto max-h-[calc(100vh-240px)]">
                    {panelMaterials.map(({ m, score }) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => handleMaterialPanelClick(m)}
                          className={`w-full text-left px-4 py-2.5 hover:bg-brand-50 transition-colors group ${
                            score > 0.5 ? 'bg-brand-50/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-medium text-gray-900 truncate group-hover:text-brand-700 transition-colors">
                              {m.name}
                            </span>
                            {score > 0.5 && (
                              <span className="flex-shrink-0 text-[10px] font-semibold text-brand-500 bg-brand-100 px-1.5 py-0.5 rounded-full">
                                Match
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-gray-400">{m.baseUnit}</span>
                        </button>
                      </li>
                    ))}
                    {panelMaterials.length === 0 && (
                      <li className="px-4 py-6 text-center text-xs text-gray-400">No materials found</li>
                    )}
                  </ul>
                </div>
                <p className="text-xs text-center text-gray-400 mt-3">
                  Click any material to match
                </p>
              </div>
            )}
          </div>
        )}

        {/* Confirm phase — simple checklist (rawMaterials module not accessible) */}
        {phase === 'confirm' && !canTrackMaterials && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">{t('purchases_supplier')}</label>
                <input type="text" value={fields.supplierName} onChange={updateField('supplierName')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">{t('purchases_date')}</label>
                <input type="date" value={fields.receiptDate} onChange={updateField('receiptDate')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                {!fields.receiptDate && (
                  <p className="text-[11px] text-amber-600 mt-1">Date not found — will save as today</p>
                )}
              </div>
              <div className="border-t border-gray-100 pt-3 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Subtotal</span>
                  <span className="font-medium text-gray-900 tabular-nums">RM {subtotal.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500">Rounding adjustment</span>
                  <button
                    type="button"
                    onClick={() => setRoundingEnabled((e) => !e)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${roundingEnabled ? 'bg-brand-500' : 'bg-gray-200'}`}
                    aria-label="Toggle rounding"
                  >
                    <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${roundingEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                {roundingEnabled && (
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={fields.roundingAdjustment}
                    onChange={updateField('roundingAdjustment')}
                    placeholder="0.00"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                )}
                <div className="flex justify-between text-sm font-semibold border-t border-gray-100 pt-2">
                  <span className="text-gray-900">Total</span>
                  <span className="text-gray-900 tabular-nums">RM {fields.totalAmount || subtotal.toFixed(2)}</span>
                </div>
                {ocrTotal && <p className="text-[11px] text-gray-400">OCR read: RM {ocrTotal}</p>}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <p className="text-sm font-semibold text-gray-900">
                  {reviewItems.filter((i) => !isFeeItem(i.itemName)).length} items on this receipt
                </p>
                <p className="text-xs text-gray-400 mt-0.5">Uncheck any items you want to exclude</p>
              </div>
              <ul className="divide-y divide-gray-50">
                {reviewItems.map((item, globalIdx) => {
                  if (isFeeItem(item.itemName)) return null
                  const included = !item.skipped
                  return (
                    <li key={globalIdx} className="flex items-center gap-3 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSimpleItem(globalIdx)}
                        aria-label={included ? 'Exclude item' : 'Include item'}
                        className={`flex-shrink-0 w-6 h-6 rounded border-2 flex items-center justify-center transition-colors ${included ? 'bg-brand-500 border-brand-500' : 'bg-white border-gray-300'}`}
                      >
                        {included && (
                          <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${included ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                          {item.itemName}
                        </p>
                        <p className={`text-xs mt-0.5 ${included ? 'text-gray-500' : 'text-gray-300'}`}>
                          {item.quantity} {item.unit}
                          {item.totalPrice !== null && item.totalPrice > 0 && (
                            editingPriceIdx === globalIdx ? (
                              <span className="inline-flex items-center gap-1 ml-1">
                                <span>· RM</span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  min="0"
                                  value={editingPriceValue}
                                  autoFocus
                                  onChange={(e) => setEditingPriceValue(e.target.value)}
                                  onBlur={() => {
                                    const val = parseFloat(editingPriceValue)
                                    if (!isNaN(val) && val >= 0) {
                                      setReviewItems((prev) => prev.map((r, i) => i === globalIdx ? { ...r, totalPrice: val } : r))
                                    }
                                    setEditingPriceIdx(null)
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                                    if (e.key === 'Escape') setEditingPriceIdx(null)
                                  }}
                                  className="w-20 border border-brand-400 rounded px-1.5 py-0.5 text-xs text-gray-900 bg-white focus:outline-none focus:ring-1 focus:ring-brand-500"
                                />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => { setEditingPriceIdx(globalIdx); setEditingPriceValue(String(item.totalPrice)) }}
                                className="ml-1 underline decoration-dashed underline-offset-2 hover:text-brand-600 transition-colors"
                                title="Tap to correct price"
                              >
                                · RM {formatRm(item.totalPrice)}
                              </button>
                            )
                          )}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {feeItems.length > 0 && (
                <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100">
                  <p className="text-xs text-gray-400">
                    {feeItems.length} fee{feeItems.length !== 1 ? 's' : ''}/tax item{feeItems.length !== 1 ? 's' : ''} — excluded automatically
                  </p>
                </div>
              )}
            </div>

            {/* Totals confirmation */}
            <div className="bg-gray-50 rounded-xl border border-gray-100 p-3 space-y-1.5">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1">Confirm before saving</p>
              <div className="flex justify-between text-sm text-gray-600">
                <span>Subtotal</span>
                <span className="tabular-nums">RM {subtotal.toFixed(2)}</span>
              </div>
              {roundingEnabled && parseFloat(fields.roundingAdjustment || '0') !== 0 && (
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Rounding</span>
                  <span className="tabular-nums">+ RM {parseFloat(fields.roundingAdjustment).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-gray-900 border-t border-gray-200 pt-1.5">
                <span>Total to save</span>
                <span className="tabular-nums">RM {fields.totalAmount || subtotal.toFixed(2)}</span>
              </div>
              {ocrTotal && fields.totalAmount !== ocrTotal && (
                <p className="text-[11px] text-amber-600 mt-0.5">OCR read RM {ocrTotal} — differs from total above</p>
              )}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            {confirmingPurchase ? (
              <div className="space-y-2">
                <p className="text-sm text-center text-gray-700 font-medium">Save this purchase?</p>
                <div className="flex gap-2">
                  <button onClick={() => setConfirmingPurchase(false)} className="flex-1 border border-gray-300 text-gray-700 font-semibold py-3 rounded-xl text-sm">Cancel</button>
                  <button onClick={() => void handleConfirm()} className="flex-1 bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm">Yes, save</button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmingPurchase(true)}
                className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm"
              >
                Save purchase
              </button>
            )}
          </div>
        )}

        {/* Confirm phase — full material tracking */}
        {phase === 'confirm' && canTrackMaterials && (
          <div className="space-y-4">
            <p className="text-sm font-medium text-gray-900">
              These {confirmedItems.length} items will be saved. Check the mappings below.
            </p>
            {confirmedItems.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-card divide-y divide-gray-50">
                {confirmedItems.map((item, i) => {
                  const isNew = item.mappedMaterialId === null
                  const globalIdx = reviewItems.indexOf(item)
                  const isEditing = editingConfirmIdx === i
                  const isSplitting = splittingIdx === i
                  const hasSplits = item.splits.length > 0
                  return (
                    <div key={i} className="px-4 py-3 space-y-2">
                      {/* Receipt line */}
                      <p className="text-[10px] text-gray-400 uppercase tracking-wide">From receipt</p>
                      <p className="text-xs font-medium text-gray-700">{item.itemName.toUpperCase()}</p>

                      {/* Material change panel */}
                      {isEditing && (
                        <div className="space-y-2 bg-brand-50 rounded-xl p-3">
                          <p className="text-xs font-medium text-gray-700">Select material or type a name:</p>
                          <SearchableSelect
                            autoOpen
                            value={item.mappedMaterialId ?? '__new__'}
                            onChange={(id, typedName) => {
                              if (id === '__new__') {
                                const nameToUse = typedName?.trim() ? typedName.trim().toUpperCase() : item.itemName
                                setReviewItems((prev) =>
                                  prev.map((r, ri) =>
                                    ri === globalIdx ? { ...r, mappedMaterialId: null, mappedMaterialName: nameToUse } : r,
                                  ),
                                )
                              } else {
                                const mat = materials.find((m) => m.id === id)
                                setReviewItems((prev) =>
                                  prev.map((r, ri) =>
                                    ri === globalIdx
                                      ? { ...r, mappedMaterialId: id, mappedMaterialName: mat?.name ?? item.itemName }
                                      : r,
                                  ),
                                )
                              }
                              setEditingConfirmIdx(null)
                            }}
                            options={materials.map((m) => ({ id: m.id, label: m.name.toUpperCase(), sublabel: m.baseUnit }))}
                            createOption={{ id: '__new__', label: (q) => q ? `Create "${q.toUpperCase()}" as new material` : `Create "${item.itemName.toUpperCase()}" as new material` }}
                            placeholder="Search materials…"
                            searchPlaceholder="Search or type a name to add new…"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingConfirmIdx(null)}
                            className="text-xs text-gray-400 w-full text-center py-1"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {/* Split editor */}
                      {isSplitting && (
                        <div className="space-y-3 bg-brand-50 rounded-xl p-3">
                          <p className="text-xs font-medium text-gray-600">Split into separate stock items:</p>
                          {item.splits.map((s, si) => (
                            <div key={si} className="space-y-1.5 pb-3 border-b border-brand-100 last:border-0 last:pb-0">
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 min-w-0">
                                  <SearchableSelect
                                    value={s.mappedMaterialId ?? '__new__'}
                                    onChange={(id, typedName) => {
                                      if (id === '__new__') {
                                        updateSplit({ confirmIdx: i, splitIdx: si, patch: { mappedMaterialId: null, mappedMaterialName: typedName?.trim().toUpperCase() ?? '' } })
                                      } else {
                                        const mat = materials.find((m) => m.id === id)
                                        updateSplit({ confirmIdx: i, splitIdx: si, patch: { mappedMaterialId: id, mappedMaterialName: mat?.name ?? '' } })
                                      }
                                    }}
                                    options={materials.map((m) => ({ id: m.id, label: m.name, sublabel: m.baseUnit }))}
                                    createOption={{ id: '__new__', label: (q) => q ? `Add "${q.toUpperCase()}"` : 'Add new item…' }}
                                    placeholder="Material name…"
                                    searchPlaceholder="Search or add new…"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeSplitRow(i, si)}
                                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center text-gray-400 hover:text-red-500 transition-colors"
                                >
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                                </button>
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={s.quantity}
                                  onChange={(e) => updateSplit({ confirmIdx: i, splitIdx: si, patch: { quantity: e.target.value } })}
                                  placeholder="Qty"
                                  className="w-16 border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-brand-400"
                                />
                                <div className="flex-1">
                                  <UnitSelect value={s.unit} onChange={(u) => updateSplit({ confirmIdx: i, splitIdx: si, patch: { unit: u } })} />
                                </div>
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => addSplitRow(i)}
                            className="text-xs text-brand-600 font-medium"
                          >
                            + Add item
                          </button>
                          <div className="flex items-center gap-3 pt-1 border-t border-brand-100">
                            <button
                              type="button"
                              onClick={() => setSplittingIdx(null)}
                              className="flex-1 bg-brand-500 text-white font-semibold py-2 rounded-xl text-xs"
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              onClick={() => clearSplits(i)}
                              className="text-xs text-red-400 hover:text-red-600 font-medium transition-colors"
                            >
                              Remove split
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Normal single-item row */}
                      {!isEditing && !isSplitting && !hasSplits && (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span className="text-sm font-semibold text-gray-900 truncate">
                                {item.mappedMaterialName.toUpperCase()}
                              </span>
                              {isNew ? (
                                <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full flex-shrink-0">New</span>
                              ) : (
                                <span className="text-[10px] font-medium text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full flex-shrink-0">Existing</span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUnitIdx(editingUnitIdx === i ? null : i)
                                  setEditingUnitQty(String(item.quantity))
                                }}
                                className="text-xs text-gray-400 hover:text-brand-600 border-b border-dashed border-gray-300 hover:border-brand-400 transition-colors"
                              >
                                {item.quantity} {item.unit}
                              </button>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                type="button"
                                onClick={() => { openSplit(i); setEditingUnitIdx(null) }}
                                className="text-xs text-brand-600 font-medium px-2 py-1 rounded-lg hover:bg-brand-50 transition-colors"
                              >
                                Split
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingConfirmIdx(i); setEditingUnitIdx(null) }}
                                className="text-xs text-brand-600 font-medium px-2 py-1 rounded-lg hover:bg-brand-50 transition-colors"
                              >
                                Change
                              </button>
                            </div>
                          </div>
                          {/* Unit override panel */}
                          {editingUnitIdx === i && (
                            <div className="flex items-center gap-2 bg-brand-50 rounded-xl p-2">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={editingUnitQty}
                                onChange={(e) => setEditingUnitQty(e.target.value)}
                                className="w-16 border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-brand-400"
                              />
                              <div className="flex-1">
                                <UnitSelect
                                  value={item.unit}
                                  onChange={(u) => {
                                    if (!u) return
                                    setReviewItems((prev) =>
                                      prev.map((r, ri) =>
                                        ri === globalIdx
                                          ? { ...r, quantity: parseFloat(editingUnitQty) || r.quantity, unit: u }
                                          : r,
                                      ),
                                    )
                                    setEditingUnitIdx(null)
                                  }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingUnitIdx(null)}
                                className="flex-shrink-0 text-gray-400 hover:text-gray-600 text-sm"
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      {/* Splits summary */}
                      {!isEditing && !isSplitting && hasSplits && (
                        <div className="space-y-1.5">
                          {item.splits.map((s, si) => (
                            <div key={si} className="flex items-center gap-2 text-xs">
                              <span className="font-medium text-gray-900">{s.mappedMaterialName || '—'}</span>
                              {s.quantity && <span className="text-gray-400">{s.quantity} {s.unit}</span>}
                            </div>
                          ))}
                          <div className="flex items-center gap-3 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setSplittingIdx(i)}
                              className="text-xs text-brand-600 font-medium"
                            >
                              Edit splits
                            </button>
                            <button
                              type="button"
                              onClick={() => clearSplits(i)}
                              className="text-xs text-red-400 hover:text-red-600"
                            >
                              Remove split
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Brands / Variants — only for new single-material items */}
                      {isNew && !isEditing && !isSplitting && !hasSplits && (
                        <div className="mt-2 border-t border-gray-100 pt-2 space-y-1.5">
                          <p className="text-[10px] text-gray-400 uppercase tracking-wide">Other brands for this material</p>
                          {item.pendingVariantNames.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {item.pendingVariantNames.map((v) => (
                                <span key={v} className="inline-flex items-center gap-1 text-[10px] bg-brand-50 text-brand-700 px-1.5 py-0.5 rounded-full">
                                  {v}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReviewItems((prev) =>
                                        prev.map((r, ri) =>
                                          ri === globalIdx
                                            ? { ...r, pendingVariantNames: r.pendingVariantNames.filter((n) => n !== v) }
                                            : r,
                                        ),
                                      )
                                    }
                                    className="text-brand-400 hover:text-brand-600"
                                  >×</button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={variantInputs[i] ?? ''}
                              onChange={(e) => setVariantInputs((prev) => ({ ...prev, [i]: e.target.value.toUpperCase() }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const val = (variantInputs[i] ?? '').trim()
                                  if (!val || item.pendingVariantNames.includes(val)) return
                                  setReviewItems((prev) =>
                                    prev.map((r, ri) =>
                                      ri === globalIdx
                                        ? { ...r, pendingVariantNames: [...r.pendingVariantNames, val] }
                                        : r,
                                    ),
                                  )
                                  setVariantInputs((prev) => ({ ...prev, [i]: '' }))
                                }
                              }}
                              placeholder="e.g. CAP LAYAR"
                              className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-brand-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const val = (variantInputs[i] ?? '').trim()
                                if (!val || item.pendingVariantNames.includes(val)) return
                                setReviewItems((prev) =>
                                  prev.map((r, ri) =>
                                    ri === globalIdx
                                      ? { ...r, pendingVariantNames: [...r.pendingVariantNames, val] }
                                      : r,
                                  ),
                                )
                                setVariantInputs((prev) => ({ ...prev, [i]: '' }))
                              }}
                              className="text-xs bg-brand-100 text-brand-700 font-medium px-2 py-1.5 rounded-lg hover:bg-brand-200 transition-colors"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {confirmedItems.length === 0 && !addingManualItem && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5 text-center space-y-3">
                <p className="text-sm text-gray-400">No items to save.</p>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="inline-flex items-center gap-2 text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Scan receipt again
                </button>
              </div>
            )}

            {/* Add manual item panel */}
            {addingManualItem ? (
              <div className="bg-white rounded-2xl border border-brand-200 shadow-card p-4 space-y-3">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Add item manually</p>
                <SearchableSelect
                  value={manualItem.materialId ?? '__new__'}
                  onChange={(id, typedName) => {
                    if (id === '__new__') {
                      setManualItem((m) => ({ ...m, materialId: null, name: typedName?.trim().toUpperCase() ?? '' }))
                    } else {
                      const mat = materials.find((x) => x.id === id)
                      setManualItem((m) => ({ ...m, materialId: id, name: mat?.name ?? '' }))
                    }
                  }}
                  options={materials.map((m) => ({ id: m.id, label: m.name, sublabel: m.baseUnit }))}
                  createOption={{ id: '__new__', label: (q) => q ? `Add as new: "${q.toUpperCase()}"` : 'Add as new item' }}
                  placeholder="Material name…"
                  searchPlaceholder="Search or type a name…"
                />
                <div className="flex gap-2">
                  <input
                    type="number" inputMode="decimal" min="0" step="any"
                    value={manualItem.quantity}
                    onChange={(e) => setManualItem((m) => ({ ...m, quantity: e.target.value }))}
                    placeholder="Qty"
                    className="w-20 border border-gray-300 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-1 focus:ring-brand-400"
                  />
                  <div className="flex-1">
                    <UnitSelect value={manualItem.unit} onChange={(u) => setManualItem((m) => ({ ...m, unit: u }))} />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const name = manualItem.name.trim().toUpperCase()
                      const qty = parseFloat(manualItem.quantity)
                      if (!name || !qty || qty <= 0 || !manualItem.unit) return
                      const newItem: ReviewItem = {
                        itemName: name,
                        quantity: qty,
                        unit: manualItem.unit,
                        unitPrice: null,
                        totalPrice: null,
                        suggestedRawMaterialId: manualItem.materialId,
                        suggestedGenericName: name,
                        mappedMaterialId: manualItem.materialId,
                        mappedMaterialName: name,
                        deleted: false,
                        skipped: false,
                        showPicker: false,
                        pendingVariantNames: [],
                        splits: [],
                      }
                      setReviewItems((prev) => [...prev, newItem])
                      setManualItem({ name: '', materialId: null, quantity: '', unit: '' })
                      setAddingManualItem(false)
                    }}
                    className="flex-1 bg-brand-500 text-white font-semibold py-2 rounded-xl text-sm"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAddingManualItem(false); setManualItem({ name: '', materialId: null, quantity: '', unit: '' }) }}
                    className="px-4 py-2 text-sm text-gray-500 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingManualItem(true)}
                className="w-full border border-dashed border-gray-300 rounded-xl py-2.5 text-sm text-brand-600 font-medium hover:border-brand-400 hover:bg-brand-50 transition-colors"
              >
                + Add item manually
              </button>
            )}

            {/* Totals confirmation */}
            <div className="bg-gray-50 rounded-xl border border-gray-100 p-3 space-y-1.5">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1">Confirm before saving</p>
              <div className="flex justify-between text-sm text-gray-600">
                <span>Subtotal</span>
                <span className="tabular-nums">RM {subtotal.toFixed(2)}</span>
              </div>
              {roundingEnabled && parseFloat(fields.roundingAdjustment || '0') !== 0 && (
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Rounding</span>
                  <span className="tabular-nums">+ RM {parseFloat(fields.roundingAdjustment).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-gray-900 border-t border-gray-200 pt-1.5">
                <span>Total to save</span>
                <span className="tabular-nums">RM {fields.totalAmount || subtotal.toFixed(2)}</span>
              </div>
              {ocrTotal && fields.totalAmount !== ocrTotal && (
                <p className="text-[11px] text-amber-600 mt-0.5">OCR read RM {ocrTotal} — differs from total above</p>
              )}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            {confirmingPurchase ? (
              <div className="space-y-2">
                <p className="text-sm text-center text-gray-700 font-medium">Save this purchase?</p>
                <div className="flex gap-2">
                  <button onClick={() => setConfirmingPurchase(false)} className="flex-1 border border-gray-300 text-gray-700 font-semibold py-3 rounded-xl text-sm">Cancel</button>
                  <button onClick={() => void handleConfirm()} className="flex-1 bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm">Yes, save</button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmingPurchase(true)}
                className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm"
              >
                Yes, all good
              </button>
            )}
          </div>
        )}

        {/* Saving phase */}
        {phase === 'saving' && (
          <div className="flex flex-col items-center justify-center py-16 space-y-3">
            <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-brand-500 animate-spin" />
            <p className="text-sm text-gray-500">{t('common_saving')}</p>
          </div>
        )}
      </div>
    </div>
  )
}

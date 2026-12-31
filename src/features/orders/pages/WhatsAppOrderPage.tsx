import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import { formatRm } from '../../../lib/money'

type ParsedItem = {
  itemName: string
  quantity: number
  pricePerUnit: number | null
  totalPrice: number | null
}

type ParsedOrder = {
  customerName: string | null
  customerPhone: string | null
  customerAddress: string | null
  deliveryDate: string | null
  notes: string | null
  items: ParsedItem[]
  totalAmount: number | null
}

type EditableItem = ParsedItem & {
  productId: string | null
  productName: string | null
}

type Product = { id: string; name: string; unit: string }

function emptyItem(): EditableItem {
  return { itemName: '', quantity: 1, pricePerUnit: null, totalPrice: null, productId: null, productName: null }
}

const LANG_LABELS = [
  { key: 'en', label: 'EN' },
  { key: 'bm', label: 'BM' },
  { key: 'zh', label: '中文' },
  { key: 'ta', label: 'தமிழ்' },
] as const

type TemplateLang = (typeof LANG_LABELS)[number]['key']

const ORDER_TEMPLATES: Record<TemplateLang, string> = {
  en: `Name:
Phone:
Address:
Date of Delivery:
Time Required:

Order List :-
1.
2.
`,
  bm: `Nama:
No. Telefon:
Alamat:
Tarikh Penghantaran:
Masa Diperlukan:

Senarai Pesanan :-
1.
2.
`,
  zh: `姓名：
电话：
地址：
送货日期：
所需时间：

订单列表：
1.
2.
`,
  ta: `பெயர்:
தொலைபேசி:
முகவரி:
டெலிவரி தேதி:
தேவையான நேரம்:

ஆர்டர் பட்டியல் :-
1.
2.
`,
}

async function copyOrderTemplate(lang: TemplateLang) {
  await navigator.clipboard.writeText(ORDER_TEMPLATES[lang])
}

export default function WhatsAppOrderPage() {
  const navigate = useNavigate()
  const { refreshToken } = useAuth()
  const t = useT()
  const { canUseFeature, isProductRecords } = useFeatureFlags()

  const [lang, setLang] = useState<TemplateLang>('en')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parsed, setParsed] = useState<ParsedOrder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const isSavingRef = useRef(false)
  const [savedOrder, setSavedOrder] = useState<{ id: string; customerName: string; total: number | null; balance: number | null } | null>(null)

  // Editable fields
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [deliveryDate, setDeliveryDate] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<EditableItem[]>([])
  const [amountPaid, setAmountPaid] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [deliveryFee, setDeliveryFee] = useState('')
  const [deliveryMethod, setDeliveryMethod] = useState('')

  // Product linking
  const [products, setProducts] = useState<Product[]>([])
  const canLinkProduct = canUseFeature('sales.product_linking')
  const productRecordsMode = isProductRecords()

  // Quick-create modal
  const [createModalIdx, setCreateModalIdx] = useState<number | null>(null)
  const [newProductName, setNewProductName] = useState('')
  const [newProductUnit, setNewProductUnit] = useState('pcs')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!parsed || !canLinkProduct) return
    void refreshToken().then((tok) => {
      if (!tok) return
      apiFetch<{ items: Product[] }>('/api/v1/products', { token: tok })
        .then((res) => setProducts(res.items))
        .catch(() => {})
    })
  }, [parsed, canLinkProduct])

  function hydrate(result: ParsedOrder) {
    setParsed(result)
    setCustomerName(result.customerName?.toUpperCase() ?? '')
    setCustomerPhone(result.customerPhone ?? '')
    setCustomerAddress(result.customerAddress ?? '')
    setDeliveryDate(result.deliveryDate ?? '')
    setNotes(result.notes ?? '')
    setItems(
      result.items.map((item) => ({
        ...item,
        itemName: item.itemName?.toUpperCase() ?? item.itemName,
        productId: null,
        productName: null,
      })),
    )
  }

  async function handleParse() {
    if (!message.trim()) { setError(t('orders_errorPasteFirst')); return }
    const freshToken = await refreshToken()
    if (!freshToken) return
    setParsing(true)
    setError(null)
    try {
      const result = await apiFetch<ParsedOrder>('/api/v1/orders/parse-whatsapp', {
        method: 'POST',
        body: JSON.stringify({ text: message }),
        token: freshToken,
      })
      hydrate(result)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('orders_errorParse'))
    } finally {
      setParsing(false)
    }
  }

  function updateItem(i: number, patch: Partial<EditableItem>) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)))
  }

  function removeItem(i: number) {
    setItems((prev) => prev.filter((_, idx) => idx !== i))
  }

  function addItem() {
    setItems((prev) => [...prev, emptyItem()])
  }

  function linkProduct(i: number, productId: string) {
    const product = products.find((p) => p.id === productId)
    updateItem(i, {
      productId: product?.id ?? null,
      productName: product?.name ?? null,
      itemName: product ? product.name.toUpperCase() : items[i].itemName,
    })
  }

  async function handleQuickCreate(i: number) {
    if (!newProductName.trim()) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    setCreating(true)
    try {
      const created = await apiFetch<Product>('/api/v1/products/quick-create', {
        method: 'POST',
        body: JSON.stringify({ name: newProductName.trim(), unit: newProductUnit.trim() }),
        token: freshToken,
      })
      setProducts((prev) => [...prev, created])
      updateItem(i, { productId: created.id, productName: created.name, itemName: created.name.toUpperCase() })
      setCreateModalIdx(null)
      setNewProductName('')
      setNewProductUnit('pcs')
    } catch {
      // silent — user stays in modal
    } finally {
      setCreating(false)
    }
  }

  async function handleConfirm() {
    if (!parsed || isSavingRef.current) return
    const freshToken = await refreshToken()
    if (!freshToken) return
    isSavingRef.current = true
    setSaving(true)
    setError(null)
    const totalAmountRm = parsed.totalAmount ?? undefined
    const paidRm = amountPaid !== '' ? parseFloat(amountPaid) : undefined
    try {
      const created = await apiFetch<{ id: string }>('/api/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName || undefined,
          customerPhone: customerPhone || undefined,
          customerAddress: customerAddress || undefined,
          notes: notes || undefined,
          fulfillmentDate: deliveryDate || undefined,
          totalAmount: totalAmountRm != null ? Math.round(totalAmountRm * 100) : undefined,
          amountPaid: paidRm != null ? Math.round(paidRm * 100) : undefined,
          paymentMethod: paymentMethod || undefined,
          deliveryFee: deliveryFee !== '' ? Math.round(parseFloat(deliveryFee) * 100) : undefined,
          deliveryMethod: deliveryMethod || undefined,
          channel: 'WHATSAPP',
          whatsappRawText: message,
          items: items.map((item) => ({
            itemName: item.itemName,
            quantity: Number(item.quantity),
            pricePerUnit: Math.round(Number(item.pricePerUnit ?? 0) * 100),
            totalPrice: Math.round(Number(item.totalPrice ?? 0) * 100),
            itemType: item.productId ? 'PRODUCT' : 'CATALOGUE',
            productId: item.productId ?? undefined,
          })),
        }),
        token: freshToken,
      })
      const balance = totalAmountRm !== undefined && paidRm !== undefined ? totalAmountRm - paidRm : null
      setSavedOrder({ id: created.id, customerName, total: totalAmountRm ?? null, balance })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('orders_errorSaveOrder'))
    } finally {
      setSaving(false)
      isSavingRef.current = false
    }
  }

  return (
    <div className="min-h-screen bg-brand-50 pb-20">
      <header className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="text-base font-semibold text-gray-900" data-tour="order-whatsapp">
            {t('orders_whatsapp')}
          </h1>
        </div>
      </header>

      <div className="p-4 space-y-4">
        {!parsed ? (
          <>
            <div className="bg-green-50 border border-green-200 rounded-2xl p-4 text-sm text-green-800">
              {t('orders_whatsappDesc')}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex rounded-lg border border-gray-200 overflow-hidden">
                {LANG_LABELS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setLang(key)}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                      lang === key
                        ? 'bg-brand-500 text-white'
                        : 'bg-white text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => { void copyOrderTemplate(lang).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }) }}
                className="flex items-center gap-2 text-sm text-brand-600 font-medium border border-brand-200 bg-white rounded-xl px-4 py-2.5 hover:bg-brand-50 transition-colors"
              >
                {copied ? (
                  <>
                    <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="text-emerald-600">Copied!</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Copy order template
                  </>
                )}
              </button>
            </div>

            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={8}
              placeholder={t('orders_whatsappPlaceholder')}
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
            />

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              onClick={() => void handleParse()}
              disabled={parsing || !message.trim()}
              className="w-full bg-green-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
            >
              {parsing ? t('orders_parsing') : t('orders_parseButton')}
            </button>
          </>
        ) : (
          <>
            <div className="bg-green-50 border border-green-200 rounded-2xl px-4 py-3">
              <p className="text-xs text-green-700 font-medium">{t('orders_reviewParsed')}</p>
            </div>

            {/* Customer fields — all editable */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('orders_customerName')}</label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value.toUpperCase())}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('orders_customerPhone')}</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-gray-500 mb-1">{t('orders_deliveryAddress')}</label>
                  <textarea
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder={t('orders_deliveryAddressPlaceholder')}
                    rows={2}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-gray-500 mb-1">{t('orders_deliveryDate')}</label>
                  <input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-gray-500 mb-1">{t('orders_notes')}</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Items — editable rows */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
              <p className="text-xs font-medium text-gray-600 mb-3">{t('orders_items')}</p>
              <ul className="space-y-3">
                {items.map((item, i) => (
                  <li key={i} className="border border-gray-100 rounded-xl p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <div className="flex-1 space-y-2">
                        {/* Item name */}
                        <input
                          value={item.itemName}
                          onChange={(e) => updateItem(i, { itemName: e.target.value.toUpperCase() })}
                          placeholder="Item name"
                          className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                        />
                        {/* Qty + price row */}
                        <div className="flex gap-2">
                          <div className="w-20">
                            <label className="block text-[10px] text-gray-400 mb-0.5">Qty</label>
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) => updateItem(i, { quantity: parseFloat(e.target.value) || 1 })}
                              className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                            />
                          </div>
                          <div className="flex-1">
                            <label className="block text-[10px] text-gray-400 mb-0.5">Price/unit</label>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              value={item.pricePerUnit ?? ''}
                              onChange={(e) => {
                                const v = e.target.value === '' ? null : parseFloat(e.target.value)
                                updateItem(i, { pricePerUnit: v, totalPrice: v !== null ? v * item.quantity : null })
                              }}
                              placeholder="0.00"
                              className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                            />
                          </div>
                          <div className="flex-1">
                            <label className="block text-[10px] text-gray-400 mb-0.5">Total</label>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              value={item.totalPrice ?? ''}
                              onChange={(e) => updateItem(i, { totalPrice: e.target.value === '' ? null : parseFloat(e.target.value) })}
                              placeholder="0.00"
                              className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                            />
                          </div>
                        </div>

                        {/* Product linking — Product Records users */}
                        {canLinkProduct && (
                          <div className="flex items-center gap-2">
                            {item.productId ? (
                              <div className="flex-1 flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 text-xs bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full font-medium">
                                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 015.656 0l4-4a4 4 0 01-5.656-5.656l-1.102 1.101" /></svg>
                                  {item.productName}
                                </span>
                                <button
                                  onClick={() => updateItem(i, { productId: null, productName: null })}
                                  className="text-xs text-gray-400 hover:text-red-500"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <div className="flex-1 flex items-center gap-1.5">
                                <select
                                  className="flex-1 text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white"
                                  value=""
                                  onChange={(e) => { if (e.target.value) linkProduct(i, e.target.value) }}
                                >
                                  <option value="">Link to product…</option>
                                  {products.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                  ))}
                                </select>
                                {productRecordsMode && (
                                  <button
                                    onClick={() => { setCreateModalIdx(i); setNewProductName(item.itemName) }}
                                    className="text-xs text-brand-600 border border-brand-200 rounded-lg px-2 py-1.5 hover:bg-brand-50 whitespace-nowrap"
                                  >
                                    + New
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Delete row */}
                      <button
                        onClick={() => removeItem(i)}
                        className="mt-0.5 text-gray-300 hover:text-red-500 transition-colors"
                        aria-label="Remove item"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Add row */}
              <button
                onClick={addItem}
                className="mt-3 w-full border border-dashed border-gray-300 text-gray-500 text-xs py-2 rounded-xl hover:border-brand-400 hover:text-brand-600 transition-colors"
              >
                + Add item
              </button>

              {parsed.totalAmount !== null && (
                <div className="border-t border-gray-100 mt-3 pt-3 flex justify-between">
                  <p className="text-sm font-semibold text-gray-900">{t('orders_totalAmount')}</p>
                  <p className="text-sm font-semibold text-gray-900">RM {formatRm(parsed.totalAmount)}</p>
                </div>
              )}
            </div>

            {/* Payment */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
              <p className="text-xs font-medium text-gray-600 mb-1">Payment received</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Amount paid (RM)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Payment method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
                  >
                    <option value="">—</option>
                    <option value="CASH">Cash</option>
                    <option value="ONLINE">Online</option>
                    <option value="TRANSFER">Transfer</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Delivery fee (RM)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={deliveryFee}
                    onChange={(e) => setDeliveryFee(e.target.value)}
                    placeholder="0.00"
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Delivery method</label>
                  <select
                    value={deliveryMethod}
                    onChange={(e) => setDeliveryMethod(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300"
                  >
                    <option value="">—</option>
                    <option value="SELF_DELIVERY">Self Delivery</option>
                    <option value="SELF_PICKUP">Self Pickup</option>
                    <option value="COURIER">Courier</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex gap-3">
              <button
                onClick={() => setParsed(null)}
                className="flex-1 border border-gray-300 text-gray-700 font-medium py-3 rounded-xl text-sm"
              >
                {t('common_back')}
              </button>
              <button
                onClick={() => void handleConfirm()}
                disabled={saving || items.length === 0}
                className="flex-1 bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
              >
                {saving ? t('common_saving') : t('common_confirm')}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Success sheet */}
      {savedOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40">
          <div className="bg-white rounded-t-2xl w-full max-w-sm p-6 space-y-4">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
                <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-base font-semibold text-gray-900">Order saved!</p>
              {savedOrder.customerName && (
                <p className="text-sm text-gray-500">{savedOrder.customerName}</p>
              )}
            </div>
            {(savedOrder.total !== null || savedOrder.balance !== null) && (
              <div className="bg-gray-50 rounded-xl p-3 space-y-1">
                {savedOrder.total !== null && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Total</span>
                    <span className="font-medium text-gray-900">RM {formatRm(savedOrder.total)}</span>
                  </div>
                )}
                {savedOrder.balance !== null && savedOrder.balance > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Balance due</span>
                    <span className="font-semibold text-amber-600">RM {formatRm(savedOrder.balance)}</span>
                  </div>
                )}
                {savedOrder.balance !== null && savedOrder.balance <= 0 && (
                  <p className="text-sm text-emerald-600 font-medium text-center">✓ Fully paid</p>
                )}
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => navigate('/orders')}
                className="flex-1 border border-gray-300 text-gray-700 font-medium py-2.5 rounded-xl text-sm"
              >
                Done
              </button>
              <button
                onClick={() => navigate(`/orders/${savedOrder.id}`)}
                className="flex-1 bg-brand-500 text-white font-semibold py-2.5 rounded-xl text-sm"
              >
                View order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick-create product modal */}
      {createModalIdx !== null && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={() => setCreateModalIdx(null)}>
          <div className="bg-white rounded-t-2xl w-full max-w-sm p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-semibold text-gray-900">Create new product</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Product name</label>
                <input
                  value={newProductName}
                  onChange={(e) => setNewProductName(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Unit</label>
                <input
                  value={newProductUnit}
                  onChange={(e) => setNewProductUnit(e.target.value)}
                  placeholder="pcs, kg, litre…"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setCreateModalIdx(null)}
                className="flex-1 border border-gray-300 text-gray-700 font-medium py-2.5 rounded-xl text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleQuickCreate(createModalIdx)}
                disabled={creating || !newProductName.trim()}
                className="flex-1 bg-brand-500 text-white font-semibold py-2.5 rounded-xl text-sm disabled:opacity-60"
              >
                {creating ? 'Creating…' : 'Create & link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

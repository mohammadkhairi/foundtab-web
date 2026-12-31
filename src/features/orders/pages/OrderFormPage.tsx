import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch, ApiError } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import SearchableSelect from '../../../components/SearchableSelect'
import { useFeatureFlags } from '../../../contexts/FeatureFlagsContext'
import type { Product, MenuItem, ListResponse } from '../../../types'
import { formatRm } from '../../../lib/money'
import { tomorrowMYT } from '../../../lib/date'

type OrderItem = {
  itemType: 'CATALOGUE' | 'PRODUCT'
  menuItemId: string | null
  productId: string | null
  itemName: string
  quantity: string
  catalogPrice: string   // original price from product/menu settings (read-only reference)
  pricePerUnit: string   // actual charged price (editable, can be discounted)
}

type FormData = {
  customerName: string
  customerPhone: string
  customerAddress: string
  notes: string
}

type FulfillmentType = 'STOCK' | 'PRODUCE'
type PaymentMethod = 'CASH' | 'CARD' | 'ONLINE' | 'TRANSFER'
type DeliveryMethod = 'SELF_DELIVERY' | 'SELF_PICKUP' | 'COURIER' | 'OTHER'

const BackArrow = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
  </svg>
)

export default function OrderFormPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { token, refreshToken } = useAuth()
  const t = useT()
  const paymentMethods: { value: PaymentMethod; label: string }[] = [
    { value: 'CASH', label: t('orders_paymentCash') },
    { value: 'CARD', label: t('orders_paymentCard') },
    { value: 'ONLINE', label: t('orders_paymentOnline') },
    { value: 'TRANSFER', label: t('orders_paymentTransfer') },
  ]
  const deliveryMethods: { value: DeliveryMethod; label: string }[] = [
    { value: 'SELF_DELIVERY', label: t('orders_deliveryMethodSelfDelivery') },
    { value: 'SELF_PICKUP', label: t('orders_deliveryMethodSelfPickup') },
    { value: 'COURIER', label: t('orders_deliveryMethodCourier') },
    { value: 'OTHER', label: t('orders_deliveryMethodOther') },
  ]
  const { canUseFeature, isAccessible } = useFeatureFlags()
  const canFulfillFromStock = isAccessible('products')
  const canProduce = canUseFeature('productions.order_link')

  const [form, setForm] = useState<FormData>({ customerName: '', customerPhone: '', customerAddress: '', notes: '' })
  const [covers, setCovers] = useState<string>('')
  const [fulfillmentDate, setFulfillmentDate] = useState<string>('')
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('STOCK')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
  const [items, setItems] = useState<OrderItem[]>([
    { itemType: 'CATALOGUE', menuItemId: null, productId: null, itemName: '', quantity: '1', catalogPrice: '', pricePerUnit: '' },
  ])
  const [discount, setDiscount] = useState<string>('')
  const [deliveryFee, setDeliveryFee] = useState<string>('')
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | null>(null)
  const [amountPaid, setAmountPaid] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [savingMode, setSavingMode] = useState<'draft' | 'confirm'>('draft')
  const savingModeRef = useRef<'draft' | 'confirm'>('draft')
  const isSavingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const { data: productsData } = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => apiFetch<{ items: Product[] }>('/api/v1/products?isActive=true&pageSize=500', { token }),
    enabled: !!token && canFulfillFromStock,
  })

  const { data: menuData } = useQuery({
    queryKey: ['menu'],
    queryFn: () => apiFetch<ListResponse<MenuItem>>('/api/v1/menu?pageSize=500', { token }),
    enabled: !!token,
  })

  const products = productsData?.items ?? []
  const menuItems = menuData?.items ?? []

  const itemOptions = [
    ...menuItems.map((m) => ({ id: `cat_${m.id}`, label: m.name, sublabel: 'Catalogue' })),
    ...products.map((p) => ({ id: `prod_${p.id}`, label: p.name, sublabel: 'Product' })),
  ]

  const UPPERCASE_FIELDS: (keyof FormData)[] = ['customerName']

  function updateField(field: keyof FormData) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = UPPERCASE_FIELDS.includes(field) ? e.target.value.toUpperCase() : e.target.value
      setForm((prev) => ({ ...prev, [field]: value }))
    }
  }

  function selectItem(idx: number, value: string) {
    if (!value) {
      setItems((prev) =>
        prev.map((it, i) =>
          i === idx
            ? { ...it, menuItemId: null, productId: null, itemName: '', catalogPrice: '', pricePerUnit: '' }
            : it,
        ),
      )
      return
    }

    if (value.startsWith('cat_')) {
      const menuItemId = value.slice(4)
      const menuItem = menuItems.find((m) => m.id === menuItemId)
      if (!menuItem) return
      setItems((prev) =>
        prev.map((it, i) =>
          i === idx
            ? { itemType: 'CATALOGUE', menuItemId, productId: null, itemName: menuItem.name, quantity: it.quantity, catalogPrice: (menuItem.price / 100).toFixed(2), pricePerUnit: (menuItem.price / 100).toFixed(2) }
            : it,
        ),
      )
    } else if (value.startsWith('prod_')) {
      const productId = value.slice(5)
      const product = products.find((p) => p.id === productId)
      if (!product) return
      const price = product.salePrice != null ? (product.salePrice / 100).toFixed(2) : ''
      setItems((prev) =>
        prev.map((it, i) =>
          i === idx
            ? { itemType: 'PRODUCT', menuItemId: null, productId, itemName: product.name, quantity: it.quantity, catalogPrice: price, pricePerUnit: price }
            : it,
        ),
      )
    }
  }

  function getSelectValue(item: OrderItem): string {
    if (item.itemType === 'CATALOGUE' && item.menuItemId) return `cat_${item.menuItemId}`
    if (item.itemType === 'PRODUCT' && item.productId) return `prod_${item.productId}`
    return ''
  }

  function updateItemField(idx: number, field: 'quantity' | 'pricePerUnit') {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: e.target.value } : item)))
    }
  }

  function addItem() {
    setItems((prev) => [
      ...prev,
      { itemType: 'CATALOGUE', menuItemId: null, productId: null, itemName: '', quantity: '1', catalogPrice: '', pricePerUnit: '' },
    ])
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const totalAmount = items.reduce((sum, item) => {
    const qty = parseFloat(item.quantity) || 0
    const price = parseFloat(item.pricePerUnit) || 0
    return sum + qty * price
  }, 0)

  const discountAmt = Math.max(0, parseFloat(discount) || 0)
  const totalDiscountedPrice = Math.max(0, totalAmount - discountAmt)
  const deliveryFeeAmt = Math.max(0, parseFloat(deliveryFee) || 0)
  const grandTotal = totalDiscountedPrice + deliveryFeeAmt
  const balance = grandTotal - (parseFloat(amountPaid) || 0)

  // Effective fulfillment type — constrained to what modules are accessible
  const effectiveFulfillmentType: FulfillmentType =
    !canFulfillFromStock && canProduce ? 'PRODUCE' :
    !canProduce && canFulfillFromStock ? 'STOCK' :
    fulfillmentType

  const lowStockItems = effectiveFulfillmentType === 'STOCK'
    ? items.filter(item => {
        if (item.itemType !== 'PRODUCT' || !item.productId) return false
        const product = products.find(p => p.id === item.productId)
        if (!product) return false
        return parseFloat(item.quantity || '0') > parseFloat(product.currentStockUnits)
      })
    : []

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSavingRef.current) return
    if (items.every((item) => !item.itemName.trim())) {
      setError(t('orders_errorAtLeastOneItem'))
      return
    }
    isSavingRef.current = true
    const mode = savingModeRef.current
    const freshToken = await refreshToken()
    if (!freshToken) { isSavingRef.current = false; return }
    setSaving(true)
    setSavingMode(mode)
    setError(null)

    try {
      const created = await apiFetch<{ id: string; status: string }>('/api/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: form.customerName.trim() || undefined,
          customerPhone: form.customerPhone.trim() || undefined,
          customerAddress: form.customerAddress.trim() || undefined,
          notes: form.notes.trim() || undefined,
          channel: 'MANUAL',
          fulfillmentType: effectiveFulfillmentType,
          paymentMethod: paymentMethod ?? undefined,
          covers: covers ? parseInt(covers, 10) : undefined,
          items: items
            .filter((i) => i.itemName.trim())
            .map((i) => {
              const qty = parseFloat(i.quantity) || 1
              const price = parseFloat(i.pricePerUnit) || 0
              return {
                itemType: i.itemType,
                menuItemId: i.menuItemId ?? undefined,
                productId: i.productId ?? undefined,
                itemName: i.itemName.trim(),
                quantity: qty,
                pricePerUnit: Math.round(price * 100),
                totalPrice: Math.round(qty * price * 100),
              }
            }),
          totalAmount: totalAmount > 0 ? Math.round(totalAmount * 100) : undefined,
          discount: discountAmt > 0 ? Math.round(discountAmt * 100) : undefined,
          totalDiscountedPrice: totalAmount > 0 ? Math.round(totalDiscountedPrice * 100) : undefined,
          deliveryFee: deliveryFeeAmt > 0 ? Math.round(deliveryFeeAmt * 100) : undefined,
          deliveryMethod: deliveryMethod ?? undefined,
          amountPaid: amountPaid ? Math.round(parseFloat(amountPaid) * 100) : undefined,
          fulfillmentDate: fulfillmentDate || undefined,
        }),
        token: freshToken,
      })

      if (mode === 'confirm' && created.status !== 'CONFIRMED') {
        await apiFetch(`/api/v1/orders/${created.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'CONFIRMED' }),
          token: freshToken,
        })
      }

      void queryClient.invalidateQueries({ queryKey: ['orders'] })
      void queryClient.invalidateQueries({ queryKey: ['orders-counts'] })

      if (effectiveFulfillmentType === 'PRODUCE' && mode === 'confirm') {
        navigate(`/productions/new?fromOrderId=${created.id}`)
      } else {
        navigate(`/orders/${created.id}`)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('orders_errorSave'))
    } finally {
      setSaving(false)
      isSavingRef.current = false
    }
  }

  const tomorrowStr = tomorrowMYT()

  function formatDisplayDate(isoDate: string): string {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const [y, m, d] = isoDate.split('-').map(Number)
    return `${d} ${months[m - 1]} ${y}`
  }

  // Show the toggle only when both options are available
  const typeToggle = canFulfillFromStock && canProduce ? (
    <div className="flex rounded-xl border border-gray-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setFulfillmentType('STOCK')}
        className={`flex-1 py-3 text-sm font-semibold transition-colors ${fulfillmentType === 'STOCK' ? 'bg-brand-500 text-white' : 'bg-white text-gray-500'}`}
      >
        {t('orders_fromStock')}
      </button>
      <button
        type="button"
        onClick={() => setFulfillmentType('PRODUCE')}
        className={`flex-1 py-3 text-sm font-semibold transition-colors border-l border-gray-200 ${fulfillmentType === 'PRODUCE' ? 'bg-brand-500 text-white' : 'bg-white text-gray-500'}`}
      >
        {t('orders_produceToggle')}
      </button>
    </div>
  ) : null

  const paymentMethodPicker = (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
        {t('orders_paymentMethodLabel')} <span className="normal-case font-normal text-gray-400">({t('common_optional')})</span>
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {paymentMethods.map((pm) => (
          <button
            key={pm.value}
            type="button"
            onClick={() => setPaymentMethod(paymentMethod === pm.value ? null : pm.value)}
            className={`py-2 text-sm font-medium rounded-lg border transition-colors ${
              paymentMethod === pm.value
                ? 'bg-brand-500 text-white border-brand-500'
                : 'bg-white text-gray-600 border-gray-200 hover:border-brand-300'
            }`}
          >
            {pm.label}
          </button>
        ))}
      </div>
    </div>
  )

  const deliveryMethodPicker = (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
        {t('orders_deliveryMethod')} <span className="normal-case font-normal text-gray-400">({t('common_optional')})</span>
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {deliveryMethods.map((dm) => (
          <button
            key={dm.value}
            type="button"
            onClick={() => setDeliveryMethod(deliveryMethod === dm.value ? null : dm.value)}
            className={`py-2 text-sm font-medium rounded-lg border transition-colors ${
              deliveryMethod === dm.value
                ? 'bg-brand-500 text-white border-brand-500'
                : 'bg-white text-gray-600 border-gray-200 hover:border-brand-300'
            }`}
          >
            {dm.label}
          </button>
        ))}
      </div>
    </div>
  )

  const stockWarning = (
    <div className="rounded-xl bg-orange-50 border border-orange-200 px-4 py-3 space-y-1">
      <p className="text-sm font-semibold text-orange-700">{t('orders_insufficientStock')}</p>
      {lowStockItems.map(item => (
        <p key={item.productId} className="text-xs text-orange-600">
          {t('orders_stockShortfall').replace('{name}', item.itemName).replace('{needed}', String(item.quantity)).replace('{available}', products.find(p => p.id === item.productId)?.currentStockUnits ?? '0')}
        </p>
      ))}
      <button
        type="button"
        onClick={() => setFulfillmentType('PRODUCE')}
        className="text-xs font-semibold text-orange-700 underline mt-1"
      >
        {t('orders_switchToProduce')}
      </button>
    </div>
  )

  const canLinkProduct = canFulfillFromStock && canUseFeature('sales.product_linking')

  const itemsSection = (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_items')}</p>
      {items.map((item, idx) => {
        const isDiscounted = item.catalogPrice && item.pricePerUnit &&
          parseFloat(item.pricePerUnit) < parseFloat(item.catalogPrice)
        return (
          <div key={idx} className="space-y-2 border-b border-gray-100 pb-3 last:border-0 last:pb-0">
            <div className="flex items-center gap-2">
              {canLinkProduct ? (
                <SearchableSelect
                  className="flex-1"
                  options={itemOptions}
                  value={getSelectValue(item)}
                  onChange={(id) => selectItem(idx, id)}
                  placeholder={t('orders_selectItemPlaceholder')}
                />
              ) : (
                <input
                  type="text"
                  value={item.itemName}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, itemName: e.target.value } : it,
                      ),
                    )
                  }
                  placeholder={t('orders_itemNamePlaceholder')}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              )}
              {items.length > 1 && (
                <button type="button" onClick={() => removeItem(idx)} className="text-gray-300 hover:text-red-400" aria-label={t('orders_removeItem')}>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
            {item.itemName ? (
              <div className="flex gap-2 items-end">
                {/* Qty */}
                <div>
                  <p className="text-xs text-gray-400 mb-1">{t('orders_qtyLabel')}</p>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="1"
                    value={item.quantity}
                    onChange={updateItemField(idx, 'quantity')}
                    className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                    aria-label={t('orders_qtyLabel')}
                  />
                </div>
                {/* Normal price (read-only) */}
                {item.catalogPrice && (
                  <div>
                    <p className="text-xs text-gray-400 mb-1">{t('orders_normalPrice')}</p>
                    <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 bg-gray-50 h-[38px]">
                      <span className="text-xs text-gray-400 mr-1">RM</span>
                      <span className="text-sm text-gray-500">{parseFloat(item.catalogPrice).toFixed(2)}</span>
                    </div>
                  </div>
                )}
                {/* Charged price */}
                <div className="flex-1">
                  <p className="text-xs mb-1">
                    <span className={isDiscounted ? 'text-orange-500 font-medium' : 'text-gray-400'}>
                      {isDiscounted ? t('orders_afterDiscount') : t('orders_priceLabel')}
                    </span>
                  </p>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={item.pricePerUnit}
                      onChange={updateItemField(idx, 'pricePerUnit')}
                      placeholder="0.00"
                      className={`w-full border rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                        isDiscounted ? 'border-orange-300 bg-orange-50' : 'border-gray-300'
                      }`}
                      aria-label="Price per unit"
                    />
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
      <button type="button" onClick={addItem} className="text-brand-600 text-sm font-medium hover:text-brand-700">
        + {t('orders_addItem')}
      </button>
    </div>
  )

  return (
    <>
      {/* ── Mobile layout ── */}
      <div className="min-h-screen bg-brand-50 pb-40 md:hidden">
        <header className="bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
              <BackArrow />
            </button>
            <h1 className="text-base font-semibold text-gray-900">{t('orders_formAddTitle')}</h1>
          </div>
        </header>

        <form id="order-form-mobile" onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Type toggle — only shown when >1 fulfillment option is accessible */}
          {(canFulfillFromStock || canProduce) && typeToggle && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{t('orders_orderTypeLabel')}</p>
              {typeToggle}
              {effectiveFulfillmentType === 'PRODUCE' && (
                <div className="mt-3 rounded-xl bg-purple-50 border border-purple-200 px-4 py-3 space-y-1">
                  <p className="text-sm font-semibold text-purple-700">{t('orders_produceRequiredTitle')}</p>
                  <p className="text-xs text-purple-600">
                    {t('orders_produceRequiredHint')}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Customer */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_customerInfo')}</p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="cust-name-m">
                {t('orders_customerName')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
              </label>
              <input id="cust-name-m" type="text" value={form.customerName} onChange={updateField('customerName')} placeholder={t('orders_customerNamePlaceholder')} className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="cust-phone-m">
                {t('orders_customerPhone')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
              </label>
              <input id="cust-phone-m" type="tel" value={form.customerPhone} onChange={updateField('customerPhone')} placeholder={t('orders_customerPhonePlaceholder')} className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="cust-addr-m">
                {t('orders_deliveryAddress')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
              </label>
              <textarea id="cust-addr-m" value={form.customerAddress} onChange={updateField('customerAddress')} rows={2} placeholder={t('orders_deliveryAddressPlaceholder')} className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
            </div>
          </div>

          {/* Items */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4">
            {itemsSection}
          </div>

          {/* Stock warning */}
          {lowStockItems.length > 0 && stockWarning}

          {/* Discount + delivery fee (always visible) + totals (only when items) */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('orders_discount')} <span className="text-gray-400">({t('common_optional')})</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  disabled={totalAmount === 0}
                  placeholder="0.00"
                  className="w-full border border-gray-300 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('orders_deliveryFee')} <span className="text-gray-400">({t('common_optional')})</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  disabled={totalAmount === 0}
                  placeholder="0.00"
                  className="w-full border border-gray-300 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            {totalAmount > 0 && (
              <>
                {discountAmt > 0 && (
                  <div className="flex justify-between items-center text-sm text-gray-500">
                    <p>{t('orders_subtotal')}</p>
                    <p className="tabular-nums">RM {formatRm(totalAmount)}</p>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <p className="text-sm font-semibold text-gray-900">{t('orders_totalAmount')}</p>
                  <p className="text-sm font-semibold text-gray-900">RM {formatRm(grandTotal)}</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    {t('orders_amountPaid')} <span className="text-gray-400">({t('common_optional')})</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                {amountPaid !== '' && (
                  <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                    <p className="text-sm text-gray-600">{t('orders_balance')}</p>
                    <p className={`text-sm font-semibold ${balance < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                      RM {formatRm(balance)}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Details */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-4 space-y-4">
            {paymentMethodPicker}
            {deliveryMethodPicker}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="fulfillment-m">
                {t('orders_fulfillmentDateLabel')} <span className="text-gray-400 font-normal">{t('orders_fulfillmentDateHint')}</span>
              </label>
              <input id="fulfillment-m" type="date" min={tomorrowStr} value={fulfillmentDate} onChange={(e) => setFulfillmentDate(e.target.value)} className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              {fulfillmentDate && <p className="text-xs text-blue-600 mt-1">{t('orders_scheduledFor').replace('{date}', formatDisplayDate(fulfillmentDate))}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="order-notes-m">
                {t('orders_notes')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
              </label>
              <textarea id="order-notes-m" value={form.notes} onChange={updateField('notes')} rows={3} placeholder={t('orders_notesPlaceholder')} className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="order-covers-m">
                {t('orders_covers')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
              </label>
              <input id="order-covers-m" type="number" inputMode="numeric" min="1" step="1" value={covers} onChange={(e) => setCovers(e.target.value)} placeholder={t('orders_coversPlaceholder')} className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
          </div>

          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        </form>

        {/* Fixed bottom CTA */}
        <div className="fixed bottom-14 left-0 right-0 z-30 bg-white border-t border-gray-100 px-4 py-3 space-y-2">
          <div className="flex gap-2">
            <button
              type="submit"
              form="order-form-mobile"
              onClick={() => { savingModeRef.current = 'draft' }}
              disabled={saving}
              className="flex-1 border border-gray-300 text-gray-700 font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
            >
              {saving && savingMode === 'draft' ? t('common_saving') : t('orders_saveDraft')}
            </button>
            <button
              type="submit"
              form="order-form-mobile"
              onClick={() => { savingModeRef.current = 'confirm' }}
              disabled={saving}
              className="flex-1 bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60"
            >
              {saving && savingMode === 'confirm'
                ? t('orders_confirming')
                : effectiveFulfillmentType === 'PRODUCE'
                  ? t('orders_confirmAndProduce')
                  : t('orders_saveAndConfirm')}
            </button>
          </div>
          <p className="text-xs text-center text-gray-400">
            {t('orders_draftHint')}
          </p>
        </div>
      </div>

      {/* ── Desktop layout ── */}
      <div className="hidden md:block min-h-screen bg-brand-50">
        <header className="hidden md:flex items-center gap-3 bg-white border-b border-gray-200 px-6 h-14 sticky top-0 z-10">
          <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-gray-600 transition-colors" aria-label={t('common_back')}>
            <BackArrow />
          </button>
          <h1 className="text-base font-semibold text-gray-900 flex-1">{t('orders_formAddTitle')}</h1>
        </header>

        <form onSubmit={handleSubmit} className="p-6">
          <div className="flex gap-6 items-start">
            {/* Left: customer + items */}
            <div className="flex-1 space-y-4">
              <div className="bg-white rounded-xl border border-gray-100 shadow-card p-6 space-y-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_customerInfo')}</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="cust-name-d">
                      {t('orders_customerName')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                    </label>
                    <input id="cust-name-d" type="text" value={form.customerName} onChange={updateField('customerName')} placeholder={t('orders_customerNamePlaceholder')} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="cust-phone-d">
                      {t('orders_customerPhone')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                    </label>
                    <input id="cust-phone-d" type="tel" value={form.customerPhone} onChange={updateField('customerPhone')} placeholder={t('orders_customerPhonePlaceholder')} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="cust-addr-d">
                      {t('orders_deliveryAddress')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                    </label>
                    <textarea id="cust-addr-d" value={form.customerAddress} onChange={updateField('customerAddress')} rows={2} placeholder={t('orders_deliveryAddressPlaceholder')} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 shadow-card p-6">
                {itemsSection}
                {lowStockItems.length > 0 && <div className="mt-4">{stockWarning}</div>}
                <div className="pt-4 mt-4 border-t border-gray-100 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('orders_discount')} <span className="text-gray-400">({t('common_optional')})</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        disabled={totalAmount === 0}
                        placeholder="0.00"
                        className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('orders_deliveryFee')} <span className="text-gray-400">({t('common_optional')})</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">RM</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        disabled={totalAmount === 0}
                        placeholder="0.00"
                        className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>
                  {totalAmount > 0 && (
                    <>
                      {discountAmt > 0 && (
                        <div className="flex justify-between items-center text-sm text-gray-500">
                          <p>{t('orders_subtotal')}</p>
                          <p className="tabular-nums">RM {formatRm(totalAmount)}</p>
                        </div>
                      )}
                      <div className="flex justify-between items-center">
                        <p className="text-sm font-semibold text-gray-900">{t('orders_totalAmount')}</p>
                        <p className="text-sm font-semibold text-gray-900">RM {formatRm(grandTotal)}</p>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          {t('orders_amountPaid')} <span className="text-gray-400">({t('common_optional')})</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={amountPaid}
                          onChange={(e) => setAmountPaid(e.target.value)}
                          placeholder="0.00"
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      </div>
                      {amountPaid !== '' && (
                        <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                          <p className="text-sm text-gray-600">{t('orders_balance')}</p>
                          <p className={`text-sm font-semibold ${balance < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                            RM {formatRm(balance)}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right: type + details + submit */}
            <div className="w-72 space-y-4">
              <div className="bg-white rounded-xl border border-gray-100 shadow-card p-6 space-y-4">
                {typeToggle && (
                  <>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('orders_orderTypeLabel')}</p>
                    {typeToggle}
                    {effectiveFulfillmentType === 'PRODUCE' && (
                      <div className="rounded-xl bg-purple-50 border border-purple-200 px-4 py-3 space-y-1">
                        <p className="text-sm font-semibold text-purple-700">{t('orders_produceRequiredTitleShort')}</p>
                        <p className="text-xs text-purple-600">
                          {t('orders_produceRequiredHintShort')}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {paymentMethodPicker}

                {deliveryMethodPicker}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="fulfillment-d">
                    {t('orders_fulfillmentDateLabel')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                  </label>
                  <input id="fulfillment-d" type="date" min={tomorrowStr} value={fulfillmentDate} onChange={(e) => setFulfillmentDate(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  {fulfillmentDate && <p className="text-xs text-blue-600 mt-1">{t('orders_scheduledFor').replace('{date}', formatDisplayDate(fulfillmentDate))}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="order-notes-d">
                    {t('orders_notes')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                  </label>
                  <textarea id="order-notes-d" value={form.notes} onChange={updateField('notes')} rows={3} placeholder={t('orders_notesPlaceholder')} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5" htmlFor="order-covers-d">
                    {t('orders_covers')} <span className="text-gray-400 font-normal">({t('common_optional')})</span>
                  </label>
                  <input id="order-covers-d" type="number" inputMode="numeric" min="1" step="1" value={covers} onChange={(e) => setCovers(e.target.value)} placeholder={t('orders_coversPlaceholder')} className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>

                {error && <p className="text-sm text-red-600">{error}</p>}

                <div className="space-y-2">
                  <button
                    type="submit"
                    onClick={() => { savingModeRef.current = 'confirm' }}
                    disabled={saving}
                    className="w-full bg-brand-500 text-white font-semibold py-2.5 rounded-lg text-sm hover:bg-brand-600 transition-colors disabled:opacity-60"
                  >
                    {saving && savingMode === 'confirm'
                      ? t('orders_confirming')
                      : effectiveFulfillmentType === 'PRODUCE'
                        ? t('orders_confirmAndProduce')
                        : t('orders_saveAndConfirm')}
                  </button>
                  <button
                    type="submit"
                    onClick={() => { savingModeRef.current = 'draft' }}
                    disabled={saving}
                    className="w-full border border-gray-200 text-gray-600 font-medium py-2 rounded-lg text-sm hover:bg-gray-50 transition-colors disabled:opacity-60"
                  >
                    {saving && savingMode === 'draft' ? t('common_saving') : t('orders_saveDraftAlt')}
                  </button>
                  <p className="text-xs text-center text-gray-400">
                    {t('orders_draftHintShort')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </>
  )
}

// Shared domain types used across multiple feature pages.
// Keep this file to plain record shapes only — no methods, no imports.

export type ListResponse<T> = {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export type RawMaterial = {
  id: string
  name: string
  baseUnit: string
  currentStockBaseUnit: string
  lowThresholdBaseUnit: string | null
  isActive: boolean
}

export type Product = {
  id: string
  name: string
  sku: string | null
  unit: string
  salePrice: number | null
  isActive?: boolean
  currentStockUnits: string
  expiryDate?: string | null
}

export type RecipeOutput = {
  id?: string
  recipeId?: string
  productId: string
  productName?: string
  quantityPerBatch: string
  unit?: string
}

export type RecipeIngredient = {
  id?: string
  recipeId?: string
  rawMaterialId: string
  rawMaterialName?: string
  quantityBaseUnit: string
  unit?: string
  description?: string
}

export type Recipe = {
  id: string
  name: string
  type?: string
  outputs: RecipeOutput[]
  ingredients: RecipeIngredient[]
}

export type MenuItem = {
  id: string
  name: string
  price: number
  components: { productId: string; quantity: string }[]
}

export type Purchase = {
  id: string
  supplierName: string | null
  receiptDate: string | null
  totalAmount: number | null
  status: string
  itemCount?: number
  createdAt: string
}

export type Order = {
  id: string
  customerName: string | null
  customerPhone: string | null
  status: string
  channel?: string
  fulfillmentType?: 'STOCK' | 'PRODUCE'
  totalAmount: number | null
  amountPaid: number | null
  fulfillmentDate: string | null
  itemCount?: number
  createdAt: string
  updatedAt?: string
}

export type SaleRecord = {
  id: string
  status: 'DRAFT' | 'SUBMITTED'
  source: 'MANUAL' | 'SCAN'
  saleDate: string
  grossSales: number | null
  netSales: number | null
  cashAmount: number | null
  cardAmount: number | null
  refunds: number | null
  discounts: number | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

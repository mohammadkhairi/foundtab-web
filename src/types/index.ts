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
  salePrice: string | null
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
  price: string
  components: { productId: string; quantity: string }[]
}

export type Purchase = {
  id: string
  supplierName: string | null
  receiptDate: string | null
  totalAmount: string | null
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
  totalAmount: string | null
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
  grossSales: string | null
  netSales: string | null
  cashAmount: string | null
  cardAmount: string | null
  refunds: string | null
  discounts: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

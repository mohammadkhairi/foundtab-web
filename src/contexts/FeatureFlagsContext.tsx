import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '../lib/api'
import { useAuth } from '../hooks/useAuth'
import { env } from '../config/env'

export type Plan = 'TRIAL' | 'STARTER' | 'GROWTH' | 'ADVANCE' | 'PRO'
export type OrgMode = 'TRIAL' | 'PAID'
export type Methodology = 'NAME_ONLY' | 'PRODUCT_RECORDS'

export type ModuleStatus = {
  key: string
  label: string
  requiredTier: Plan
  flagEnabled: boolean
  tierAccessible: boolean
  accessible: boolean
}

type FlagsResponse = {
  plan: Plan
  mode: OrgMode
  methodology: Methodology
  modules: ModuleStatus[]
  features: Record<string, boolean>
  subscriptionEndsAt: string | null
}

type ContextValue = {
  plan: Plan
  mode: OrgMode
  methodology: Methodology
  modules: ModuleStatus[]
  features: Record<string, boolean>
  subscriptionEndsAt: string | null
  loading: boolean
  isAccessible: (key: string) => boolean
  isLocked: (key: string) => boolean
  canUseFeature: (featureKey: string) => boolean
  isNameOnly: () => boolean
  isProductRecords: () => boolean
}

const DEFAULT_MODULES: ModuleStatus[] = [
  { key: 'dashboard',    label: 'Summary Dashboard',   requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'purchases',    label: 'Purchases',            requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'rawMaterials', label: 'Raw Materials',        requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'products',     label: 'Products / SKU',       requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'recipes',      label: 'Recipes / Costing',    requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'orders',       label: 'Orders / Sales',       requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'productions',  label: 'Productions',          requiredTier: 'STARTER', flagEnabled: true,  tierAccessible: true,  accessible: true },
  { key: 'wastageReport', label: 'Wastage',             requiredTier: 'ADVANCE', flagEnabled: true,  tierAccessible: true,  accessible: true },
]

const DEFAULT_CTX: ContextValue = {
  plan: 'STARTER',
  mode: 'PAID',
  methodology: 'NAME_ONLY',
  modules: DEFAULT_MODULES,
  features: {},
  subscriptionEndsAt: null,
  loading: true,
  isAccessible: () => true,
  isLocked: () => false,
  canUseFeature: () => true,
  isNameOnly: () => true,
  isProductRecords: () => false,
}

const FeatureFlagsContext = createContext<ContextValue>(DEFAULT_CTX)

const isLocal = env.VITE_APP_ENV === 'local'

export function FeatureFlagsProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const lastVersionRef = useRef<string | null>(null)

  // Main flags query — cached 60s in memory, browser HTTP cache also holds 60s
  const { data, isPending } = useQuery<FlagsResponse>({
    queryKey: ['feature-flags'],
    queryFn: async () => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10_000)
      try {
        return await apiFetch<FlagsResponse>('/api/v1/feature-flags', { token, signal: controller.signal })
      } finally {
        clearTimeout(timer)
      }
    },
    enabled: !!token,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    networkMode: 'always',
    retry: 2,
  })

  // Version polling — only on staging/prod, every 10s
  // When portal changes flags or org plan, version bumps → immediate refetch
  const { data: versionData } = useQuery<{ version: string }>({
    queryKey: ['feature-flags-version'],
    queryFn: () => apiFetch<{ version: string }>('/api/v1/feature-flags/version', { token }),
    enabled: !!token && !isLocal,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 10_000,
    networkMode: 'always',
    retry: false,
  })

  useEffect(() => {
    if (!versionData?.version) return
    if (lastVersionRef.current === null) {
      lastVersionRef.current = versionData.version
      return
    }
    if (versionData.version !== lastVersionRef.current) {
      lastVersionRef.current = versionData.version
      void queryClient.invalidateQueries({ queryKey: ['feature-flags'] })
    }
  }, [versionData?.version, queryClient])

  const plan = data?.plan ?? 'STARTER'
  const mode: OrgMode = data?.mode ?? 'PAID'
  const methodology: Methodology = data?.methodology ?? 'NAME_ONLY'
  const modules = data?.modules ?? DEFAULT_MODULES
  const features = data?.features ?? {}
  const subscriptionEndsAt = data?.subscriptionEndsAt ?? null

  function isAccessible(key: string) {
    const mod = modules.find((m) => m.key === key)
    return mod?.accessible ?? false
  }

  function isLocked(key: string) {
    const mod = modules.find((m) => m.key === key)
    if (!mod) return false
    return mod.flagEnabled && !mod.tierAccessible
  }

  function canUseFeature(featureKey: string) {
    // During loading, default to true so UI doesn't flicker hidden
    if (isPending) return true
    return features[featureKey] ?? false
  }

  function isNameOnly() {
    return methodology === 'NAME_ONLY'
  }

  function isProductRecords() {
    return methodology === 'PRODUCT_RECORDS'
  }

  return (
    <FeatureFlagsContext.Provider value={{ plan, mode, methodology, modules, features, subscriptionEndsAt, loading: isPending, isAccessible, isLocked, canUseFeature, isNameOnly, isProductRecords }}>
      {children}
    </FeatureFlagsContext.Provider>
  )
}

export function useFeatureFlags() {
  return useContext(FeatureFlagsContext)
}

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { apiFetch } from '../lib/api'
import { useFeatureFlags } from '../contexts/FeatureFlagsContext'

type Checklist = {
  productsCount: number
  catalogueItemsCount: number
  recipesCount: number
}

export default function MethodologySetupBanner() {
  const { token } = useAuth()
  const { isProductRecords } = useFeatureFlags()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(false)

  const { data } = useQuery({
    queryKey: ['setup-checklist'],
    queryFn: () => apiFetch<Checklist>('/api/v1/orgs/setup-checklist', { token }),
    enabled: !!token && isProductRecords(),
    staleTime: 60_000,
  })

  if (!isProductRecords()) return null
  if (dismissed) return null
  if (!data) return null

  const steps = [
    { label: 'Create your products (SKUs)', done: data.productsCount > 0, path: '/products/new' },
    { label: 'Add recipes to products', done: data.recipesCount > 0, path: '/recipes/new' },
    { label: 'Set up your catalogue', done: data.catalogueItemsCount > 0, path: '/catalogue/new' },
  ]
  const allDone = steps.every((s) => s.done)
  if (allDone) return null

  const remaining = steps.filter((s) => !s.done).length

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-amber-800">
            Product Records setup — {remaining} step{remaining !== 1 ? 's' : ''} remaining
          </p>
          <div className="flex flex-wrap gap-2 mt-1.5">
            {steps.map((step, i) => (
              <button
                key={i}
                onClick={() => navigate(step.path)}
                className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border transition-colors ${
                  step.done
                    ? 'bg-emerald-100 text-emerald-700 border-emerald-200 line-through'
                    : 'bg-white text-amber-700 border-amber-300 hover:bg-amber-100'
                }`}
              >
                {step.done ? '✓' : '○'} {step.label}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-amber-500 hover:text-amber-700 mt-0.5 shrink-0"
          aria-label="Dismiss"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}

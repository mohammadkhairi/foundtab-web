'use client'

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { apiFetch } from '../lib/api'

type Invoice = {
  id: string
  invoiceNumber: string
  amount: number
  currency: string
  status: 'PENDING' | 'PAID' | 'VOID'
  dueDate: string | null
  createdAt: string
}

function daysOld(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24))
}

export default function InvoiceReminderBanner() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(false)

  const { data: invoices } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => apiFetch<Invoice[]>('/api/v1/invoices', { token }),
    enabled: !!token,
    staleTime: 5 * 60_000,
  })

  if (dismissed) return null

  const pending = (invoices ?? []).filter((inv) => inv.status === 'PENDING')
  if (pending.length === 0) return null

  const oldest = pending.reduce((a, b) => (new Date(a.createdAt) < new Date(b.createdAt) ? a : b))
  const age = daysOld(oldest.createdAt)
  const isUrgent = age >= 14

  return (
    <div className={`border-b px-4 py-2.5 flex items-center justify-between gap-3 ${isUrgent ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
      <div className="flex items-center gap-2 min-w-0">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className={`shrink-0 ${isUrgent ? 'text-red-500' : 'text-amber-500'}`}>
          <path d="M7 1.5L13 11.5H1L7 1.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M7 5.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="7" cy="9.5" r="0.75" fill="currentColor" />
        </svg>
        <p className={`text-xs font-medium truncate ${isUrgent ? 'text-red-800' : 'text-amber-800'}`}>
          {pending.length} unpaid invoice{pending.length > 1 ? 's' : ''} — oldest is {age} day{age !== 1 ? 's' : ''} old.{' '}
          <button
            onClick={() => navigate('/billing')}
            className={`underline font-semibold ${isUrgent ? 'text-red-700' : 'text-amber-700'}`}
          >
            View & pay
          </button>
        </p>
      </div>
      <button
        onClick={() => setDismissed(true)}
        className={`shrink-0 ${isUrgent ? 'text-red-400 hover:text-red-600' : 'text-amber-400 hover:text-amber-600'}`}
        aria-label="Dismiss"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'

export default function AccountSettingsPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [validationError, setValidationError] = useState('')
  const [done, setDone] = useState(false)

  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/auth/me/password', {
        method: 'PUT',
        token: token ?? undefined,
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword }),
      }),
    onSuccess: () => {
      setDone(true)
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setValidationError('')
    setDone(false)
    reset()
    if (form.newPassword !== form.confirmPassword) {
      setValidationError('New passwords do not match')
      return
    }
    if (form.newPassword.length < 8) {
      setValidationError('New password must be at least 8 characters')
      return
    }
    mutate()
  }

  const serverError =
    error instanceof Error
      ? error.message.includes('401') || error.message.toLowerCase().includes('unauthori')
        ? 'Current password is incorrect'
        : 'Something went wrong. Please try again.'
      : ''

  return (
    <div className="min-h-screen bg-brand-50 pb-20">
      <header className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-gray-500" aria-label="Back">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="text-base font-semibold text-gray-900">Account</h1>
        </div>
      </header>

      <div className="p-4 space-y-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Change Password</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Current password</label>
              <input
                type="password"
                required
                value={form.currentPassword}
                onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">New password</label>
              <input
                type="password"
                required
                minLength={8}
                value={form.newPassword}
                onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
              <p className="text-xs text-gray-400 mt-1">At least 8 characters</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Confirm new password</label>
              <input
                type="password"
                required
                value={form.confirmPassword}
                onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>

            {(validationError || serverError) && (
              <p className="text-sm text-red-600">{validationError || serverError}</p>
            )}
            {done && (
              <p className="text-sm text-emerald-600">Password changed successfully.</p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {isPending ? 'Saving…' : 'Change password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

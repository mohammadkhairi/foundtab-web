import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'

type OrgProfile = {
  name: string | null
  address: string | null
  contactNumber: string | null
}

export default function AccountSettingsPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const queryClient = useQueryClient()

  // Password form
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [pwValidationError, setPwValidationError] = useState('')
  const [pwDone, setPwDone] = useState(false)

  // Business profile form
  const [profileForm, setProfileForm] = useState({ name: '', address: '', contactNumber: '' })
  const [profileDone, setProfileDone] = useState(false)

  const { data: profile } = useQuery({
    queryKey: ['org-profile'],
    queryFn: () => apiFetch<OrgProfile>('/api/v1/orgs/profile', { token }),
    enabled: !!token,
  })

  useEffect(() => {
    if (profile) {
      setProfileForm({
        name: profile.name ?? '',
        address: profile.address ?? '',
        contactNumber: profile.contactNumber ?? '',
      })
    }
  }, [profile])

  const { mutate: mutatePassword, isPending: savingPassword, error: pwError, reset: resetPw } = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/auth/me/password', {
        method: 'PUT',
        token: token ?? undefined,
        body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword }),
      }),
    onSuccess: () => {
      setPwDone(true)
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    },
  })

  const { mutate: mutateProfile, isPending: savingProfile } = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/orgs/profile', {
        method: 'PATCH',
        token: token ?? undefined,
        body: JSON.stringify({
          name: profileForm.name.trim() || undefined,
          address: profileForm.address.trim() || undefined,
          contactNumber: profileForm.contactNumber.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['org-profile'] })
      setProfileDone(true)
      setTimeout(() => setProfileDone(false), 3000)
    },
  })

  function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPwValidationError('')
    setPwDone(false)
    resetPw()
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwValidationError('New passwords do not match')
      return
    }
    if (pwForm.newPassword.length < 8) {
      setPwValidationError('New password must be at least 8 characters')
      return
    }
    mutatePassword()
  }

  const pwServerError =
    pwError instanceof Error
      ? pwError.message.includes('401') || pwError.message.toLowerCase().includes('unauthori')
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
          <h1 className="text-base font-semibold text-gray-900">Account & Settings</h1>
        </div>
      </header>

      <div className="p-4 md:px-8 md:py-6 md:max-w-lg mx-auto space-y-4">

        {/* Business profile */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Business Profile</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Business name</label>
              <input
                type="text"
                value={profileForm.name}
                onChange={(e) => setProfileForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Your business name"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Address</label>
              <input
                type="text"
                value={profileForm.address}
                onChange={(e) => setProfileForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Business address"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Contact number</label>
              <input
                type="tel"
                value={profileForm.contactNumber}
                onChange={(e) => setProfileForm((f) => ({ ...f, contactNumber: e.target.value }))}
                placeholder="+60 12-345 6789"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            {profileDone && (
              <p className="text-sm text-emerald-600">Profile saved.</p>
            )}
            <button
              onClick={() => mutateProfile()}
              disabled={savingProfile}
              className="w-full bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {savingProfile ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </div>

        {/* Change password */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Change Password</h2>
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Current password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">New password</label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
              <p className="text-xs text-gray-400 mt-1">At least 8 characters</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Confirm new password</label>
              <input
                type="password"
                required
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            {(pwValidationError || pwServerError) && (
              <p className="text-sm text-red-600">{pwValidationError || pwServerError}</p>
            )}
            {pwDone && (
              <p className="text-sm text-emerald-600">Password changed successfully.</p>
            )}
            <button
              type="submit"
              disabled={savingPassword}
              className="w-full bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {savingPassword ? 'Saving…' : 'Change password'}
            </button>
          </form>
        </div>

      </div>
    </div>
  )
}

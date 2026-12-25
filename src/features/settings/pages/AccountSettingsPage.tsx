import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { apiFetch } from '../../../lib/api'
import { useT } from '../../../hooks/useT'

type OrgProfile = {
  name: string | null
  address: string | null
  contactNumber: string | null
}

export default function AccountSettingsPage() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const t = useT()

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
      setPwValidationError(t('settings_pwMismatch'))
      return
    }
    if (pwForm.newPassword.length < 8) {
      setPwValidationError(t('settings_pwTooShort'))
      return
    }
    mutatePassword()
  }

  const pwServerError =
    pwError instanceof Error
      ? pwError.message.includes('401') || pwError.message.toLowerCase().includes('unauthori')
        ? t('settings_pwWrong')
        : t('common_errorGeneric')
      : ''

  return (
    <div className="min-h-screen bg-brand-50 pb-20">
      <header className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-gray-500" aria-label={t('common_back')}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="text-base font-semibold text-gray-900">{t('settings_accountTitle')}</h1>
        </div>
      </header>

      <div className="p-4 md:px-8 md:py-6 md:max-w-lg mx-auto space-y-4">

        {/* Business profile */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">{t('settings_businessProfile')}</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_businessName')}</label>
              <input
                type="text"
                value={profileForm.name}
                onChange={(e) => setProfileForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={t('settings_businessNamePlaceholder')}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_address')}</label>
              <input
                type="text"
                value={profileForm.address}
                onChange={(e) => setProfileForm((f) => ({ ...f, address: e.target.value }))}
                placeholder={t('settings_addressPlaceholder')}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_contactNumber')}</label>
              <input
                type="tel"
                value={profileForm.contactNumber}
                onChange={(e) => setProfileForm((f) => ({ ...f, contactNumber: e.target.value }))}
                placeholder={t('settings_contactNumberPlaceholder')}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            {profileDone && (
              <p className="text-sm text-emerald-600">{t('settings_profileSaved')}</p>
            )}
            <button
              onClick={() => mutateProfile()}
              disabled={savingProfile}
              className="w-full bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {savingProfile ? t('common_saving') : t('settings_saveProfile')}
            </button>
          </div>
        </div>

        {/* Change password */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">{t('settings_changePassword')}</h2>
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_currentPassword')}</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_newPassword')}</label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
              <p className="text-xs text-gray-400 mt-1">{t('settings_passwordHint')}</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t('settings_confirmPassword')}</label>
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
              <p className="text-sm text-emerald-600">{t('settings_pwChanged')}</p>
            )}
            <button
              type="submit"
              disabled={savingPassword}
              className="w-full bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {savingPassword ? t('common_saving') : t('settings_changePasswordButton')}
            </button>
          </form>
        </div>

      </div>
    </div>
  )
}

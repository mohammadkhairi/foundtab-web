import { createContext, useContext, useState, useEffect } from 'react'
import { useAuth } from '../hooks/useAuth'
import { apiFetch } from '../lib/api'

type Preferences = {
  onboardingDone: boolean
  toursSeen: string[]
  receiptNameMappings: Record<string, string>
}

type CtxVal = {
  loading: boolean
  preferences: Preferences
  patchPreferences: (patch: Partial<Preferences>) => void
}

const defaults: Preferences = { onboardingDone: false, toursSeen: [], receiptNameMappings: {} }

const UserPreferencesContext = createContext<CtxVal>({
  loading: true,
  preferences: defaults,
  patchPreferences: () => {},
})

export function UserPreferencesProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  const [loading, setLoading] = useState(true)
  const [preferences, setPreferences] = useState<Preferences>(defaults)

  useEffect(() => {
    if (!token) {
      setPreferences(defaults)
      setLoading(false)
      return
    }
    setLoading(true)
    void apiFetch<{ onboardingDone: boolean; toursSeen: string[]; receiptNameMappings: Record<string, string> }>(
      '/api/v1/auth/me',
      { token },
    )
      .then((data) => {
        setPreferences({
          onboardingDone: data.onboardingDone ?? false,
          toursSeen: data.toursSeen ?? [],
          receiptNameMappings: (data.receiptNameMappings as Record<string, string>) ?? {},
        })
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [token])

  function patchPreferences(patch: Partial<Preferences>) {
    if (!token) return
    setPreferences((prev) => ({ ...prev, ...patch }))
    void apiFetch('/api/v1/auth/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
      token,
    }).catch(() => {})
  }

  return (
    <UserPreferencesContext.Provider value={{ loading, preferences, patchPreferences }}>
      {children}
    </UserPreferencesContext.Provider>
  )
}

export function useUserPreferences() {
  return useContext(UserPreferencesContext)
}

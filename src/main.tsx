import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from '@tanstack/react-query'
import App from './App'
import { LangProvider } from './contexts/LangContext'
import { FeatureFlagsProvider } from './contexts/FeatureFlagsContext'
import { UserPreferencesProvider } from './contexts/UserPreferencesContext'
import { ApiError } from './lib/api'
import './index.css'

function handleOrgNotFound(error: unknown) {
  if (
    error instanceof ApiError &&
    error.status === 403 &&
    error.message.toLowerCase().includes('no organisation found')
  ) {
    const path = window.location.pathname
    if (path === '/onboarding' || path === '/sign-in' || path === '/sign-up') return
    localStorage.removeItem('ft-onboarding-done')
    window.location.replace('/onboarding')
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleOrgNotFound }),
  mutationCache: new MutationCache({ onError: handleOrgNotFound }),
  defaultOptions: {
    queries: { retry: 1, staleTime: 0 },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LangProvider>
      <QueryClientProvider client={queryClient}>
        <FeatureFlagsProvider>
          <UserPreferencesProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </UserPreferencesProvider>
        </FeatureFlagsProvider>
      </QueryClientProvider>
    </LangProvider>
  </React.StrictMode>,
)

import { useState, useEffect } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type PWAInstallState =
  | { type: 'android'; install: () => Promise<void> }
  | { type: 'android-manual' }
  | { type: 'ios' }
  | { type: 'installed' }
  | { type: 'unsupported' }

// Capture the event at module load time — it can fire before React mounts.
let _captured: BeforeInstallPromptEvent | null = null
let _installed = false

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    _captured = e as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    _installed = true
    _captured = null
  })
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

function isAndroid() {
  return /android/i.test(navigator.userAgent)
}

function isInStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  )
}

export function usePWAInstall(): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => _captured)
  const [installed, setInstalled] = useState(() => _installed || isInStandaloneMode())

  useEffect(() => {
    if (isInStandaloneMode()) {
      setInstalled(true)
      return
    }

    // Sync in case the module-level listener fired before this component mounted
    if (_captured && _captured !== deferredPrompt) setDeferredPrompt(_captured)

    function handleBeforeInstall(e: Event) {
      _captured = e as BeforeInstallPromptEvent
      setDeferredPrompt(_captured)
    }

    function handleAppInstalled() {
      _installed = true
      _captured = null
      setInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (installed) return { type: 'installed' }

  if (deferredPrompt) {
    return {
      type: 'android',
      install: async () => {
        await deferredPrompt.prompt()
        const { outcome } = await deferredPrompt.userChoice
        if (outcome === 'accepted') {
          _installed = true
          setInstalled(true)
        }
        _captured = null
        setDeferredPrompt(null)
      },
    }
  }

  if (isIos()) return { type: 'ios' }

  // Android Chrome without the auto-prompt: show manual instructions
  if (isAndroid()) return { type: 'android-manual' }

  return { type: 'unsupported' }
}

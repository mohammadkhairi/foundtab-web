import { useRegisterSW } from 'virtual:pwa-register/react'

export default function UpdatePrompt() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-gray-900 text-white text-sm px-4 py-3 rounded-xl shadow-lg">
      <span>New version available.</span>
      <button
        onClick={() => updateServiceWorker(true)}
        className="font-semibold underline underline-offset-2 hover:text-gray-300 transition-colors"
      >
        Refresh
      </button>
    </div>
  )
}

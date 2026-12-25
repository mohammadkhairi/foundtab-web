import { useEffect } from 'react'
import { useT } from '../../../hooks/useT'

export default function IosInstallSheet({ onClose }: { onClose: () => void }) {
  const t = useT()

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="fixed inset-0 bg-black/50" />
      <div
        className="relative bg-white rounded-t-2xl w-full max-w-sm p-6 space-y-4 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-base font-semibold text-gray-900">{t('pwa_iosSheetTitle')}</h2>
          <button onClick={onClose} className="text-gray-400 p-1 -mr-1" aria-label="Close">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <ol className="space-y-3 text-sm text-gray-700">
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>{t('pwa_iosStep1')} <strong>Safari</strong></span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>
              {t('pwa_iosStep2Start')} <strong>{t('pwa_iosStep2Share')}</strong>{' '}
              <span className="inline-flex items-center gap-0.5 bg-gray-100 rounded px-1.5 py-0.5 text-xs font-medium">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                {t('pwa_iosStep2Share')}
              </span>{' '}
              {t('pwa_iosStep2End')}
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
            <span>{t('pwa_iosStep3')}</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">4</span>
            <span>{t('pwa_iosStep4')}</span>
          </li>
        </ol>
        <button
          onClick={onClose}
          className="w-full bg-brand-500 text-white font-semibold py-3 rounded-xl text-sm mt-2"
        >
          {t('pwa_iosGotIt')}
        </button>
      </div>
    </div>
  )
}

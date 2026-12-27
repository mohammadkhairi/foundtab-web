import { useState, useRef, useEffect } from 'react'

type Option = {
  label: string
  onClick: () => void
}

type Props = {
  label: string
  options: Option[]
  'data-tour'?: string
}

export default function AddDropdown({ label, options, 'data-tour': dataTour }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        data-tour={dataTour}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-sm text-brand-600 bg-white border border-brand-200 rounded-full px-3.5 py-1.5 font-medium shadow-sm hover:bg-brand-50 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        {label}
        <svg
          className={`w-3 h-3 text-brand-400 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden min-w-[160px] z-50">
          {options.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => { setOpen(false); opt.onClick() }}
              className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition-colors"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

import type { ReactNode } from 'react'

type EmptyStateProps = {
  icon?: ReactNode
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
  secondaryActionLabel?: string
  onSecondaryAction?: () => void
  secondaryActionIcon?: ReactNode
}

export default function EmptyState({ icon, title, description, actionLabel, onAction, secondaryActionLabel, onSecondaryAction, secondaryActionIcon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      {icon && (
        <div className="mb-5 w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-gray-900 mb-1.5">{title}</h3>
      {description && <p className="text-sm text-gray-400 mb-6 max-w-xs leading-relaxed">{description}</p>}
      <div className="flex flex-col items-center gap-3">
        {secondaryActionLabel && onSecondaryAction && (
          <button
            onClick={onSecondaryAction}
            className="flex items-center gap-2 px-5 py-2.5 bg-green-500 text-white text-sm font-semibold rounded-lg hover:bg-green-600 active:bg-green-700 transition-colors shadow-sm"
          >
            {secondaryActionIcon}
            {secondaryActionLabel}
          </button>
        )}
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="px-5 py-2.5 bg-brand-500 text-white text-sm font-semibold rounded-lg hover:bg-brand-600 active:bg-brand-700 transition-colors shadow-sm"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  )
}

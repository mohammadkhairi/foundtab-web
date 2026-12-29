import { useLang } from '../contexts/LangContext'

export function useFormatDate() {
  const { lang } = useLang()
  const locale = lang === 'ms' ? 'ms-MY' : 'en-MY'

  function formatDate(dateStr: string): string {
    // YYYY-MM-DD is a calendar date — parse as local midnight to avoid UTC offset shifting the display date
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m, day] = dateStr.split('-').map(Number)
      return new Date(y, m - 1, day).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    }
    // ISO timestamp — display in Malaysia time
    return new Date(dateStr).toLocaleDateString(locale, {
      day: 'numeric', month: 'short', year: 'numeric',
      timeZone: 'Asia/Kuala_Lumpur',
    })
  }

  function formatDateOrDash(dateStr: string | null | undefined): string {
    return dateStr ? formatDate(dateStr) : '—'
  }

  function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString(locale, {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  }

  return { formatDate, formatDateOrDash, formatDateTime }
}

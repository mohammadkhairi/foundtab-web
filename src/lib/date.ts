const MYT = 'Asia/Kuala_Lumpur'

export function todayMYT(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: MYT })
}

export function monthStartMYT(): string {
  return todayMYT().slice(0, 7) + '-01'
}

export function monthEndMYT(): string {
  const today = todayMYT()
  const [y, m] = today.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return `${today.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`
}

export function tomorrowMYT(): string {
  const today = todayMYT()
  const [y, m, d] = today.split('-').map(Number)
  const t = new Date(y, m - 1, d + 1)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

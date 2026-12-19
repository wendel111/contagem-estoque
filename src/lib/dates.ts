export const DAY = 86400000
export const dayNum = (ts: number) => {
  const d = new Date(ts)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}
export const addDaysTs = (ts: number, n: number) => {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  return d.getTime()
}
const p2 = (n: number) => String(n).padStart(2, '0')
export const fmtDate = (ts: number) => {
  const d = new Date(ts)
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`
}
export const fmtShort = (ts: number) => {
  const d = new Date(ts)
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`
}
export const fmtTime = (ts: number) => {
  const d = new Date(ts)
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`
}
export const fmtDateTime = (ts: number) => `${fmtDate(ts)} ${fmtTime(ts)}`
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const fmtWeekday = (ts: number) => WD[new Date(ts).getDay()]

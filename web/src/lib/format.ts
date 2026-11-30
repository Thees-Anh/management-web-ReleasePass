const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
})
const vietnamNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']

export function formatEpochSeconds(seconds: number | null): string {
  return seconds === null ? '—' : vietnamTime.format(seconds * 1000)
}

export function compareDecimalStrings(left: string, right: string): -1 | 0 | 1 {
  const a = BigInt(left)
  const b = BigInt(right)
  if (a === b) return 0
  return a < b ? -1 : 1
}

export function formatBytes(bytes: number): string {
  const unit = bytes >= 1024 ? Math.min(Math.floor(Math.log2(bytes) / 10), units.length - 1) : 0
  return `${vietnamNumber.format(bytes / 1024 ** unit)} ${units[unit]}`
}

export function shortHash(hash: string, visible = 8): string {
  return hash.length > visible * 2 ? `${hash.slice(0, visible)}…${hash.slice(-visible)}` : hash
}

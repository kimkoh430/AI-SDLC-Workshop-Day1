import { format, toZonedTime } from 'date-fns-tz'

const TIMEZONE = 'Asia/Singapore'

export function getSingaporeNow(): Date {
  return toZonedTime(new Date(), TIMEZONE)
}

export function formatSingaporeDate(
  date: Date | string,
  fmt: string = 'yyyy-MM-dd HH:mm:ss'
): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return format(toZonedTime(d, TIMEZONE), fmt, { timeZone: TIMEZONE })
}

export function toSingaporeISOString(date: Date = new Date()): string {
  return toZonedTime(date, TIMEZONE).toISOString()
}

export { TIMEZONE }

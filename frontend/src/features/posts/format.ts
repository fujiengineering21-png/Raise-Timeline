/** 時間は日本時間で出す（見る人の PC の時計の地域に左右されないように） */
const TIME_ZONE = 'Asia/Tokyo'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

interface DateParts {
  year: number
  month: number
  day: number
  hour: string
  minute: string
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function partsOf(date: Date): DateParts {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  )
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: parts.hour ?? '00',
    minute: parts.minute ?? '00',
  }
}

/** 日付と時刻をすべて出す（例：2026年12月22日 09:05）。時間の上にマウスを置いたときに出す（R-209） */
export function formatFullTime(iso: string): string {
  const p = partsOf(new Date(iso))
  return `${p.year}年${p.month}月${p.day}日 ${p.hour}:${p.minute}`
}

/**
 * 投稿した時間の見せ方（R-209）。
 * たった今 / 〇分前 / 〇時間前 / 今年なら「12月22日」/ 去年より前なら「2025年12月22日」
 */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  // 時計が少しずれていて、未来の時間になったときも「たった今」にする
  const diff = Math.max(0, now.getTime() - date.getTime())
  if (diff < MINUTE_MS) {
    return 'たった今'
  }
  if (diff < HOUR_MS) {
    return `${Math.floor(diff / MINUTE_MS)}分前`
  }
  if (diff < DAY_MS) {
    return `${Math.floor(diff / HOUR_MS)}時間前`
  }
  const p = partsOf(date)
  const monthDay = `${p.month}月${p.day}日`
  return p.year === partsOf(now).year ? monthDay : `${p.year}年${monthDay}`
}

/** いいね・コメントの数。1万からは「1.2万」のように縮める（モックと同じ） */
export function formatCount(n: number): string {
  if (n < 10_000) {
    return String(n)
  }
  return `${(Math.floor(n / 1000) / 10).toString()}万`
}

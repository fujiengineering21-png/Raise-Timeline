/** リンクにする文字：https:// で始まり、空白・引用符・<> の前まで（R-305。http:// はリンクにしない） */
const URL_PATTERN = /https:\/\/[^\s<>"]+/g

export interface Segment {
  text: string
  isLink: boolean
}

/** 本文を、ふつうの文字とリンクに分ける */
export function splitLinks(body: string): Segment[] {
  const segments: Segment[] = []
  let last = 0
  for (const match of body.matchAll(URL_PATTERN)) {
    const start = match.index
    if (start > last) {
      segments.push({ text: body.slice(last, start), isLink: false })
    }
    segments.push({ text: match[0], isLink: true })
    last = start + match[0].length
  }
  if (last < body.length) {
    segments.push({ text: body.slice(last), isLink: false })
  }
  return segments
}

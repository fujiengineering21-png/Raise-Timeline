/**
 * リンクにする文字：https:// で始まり、URL に使える文字（英数字と -._~:/?#[]@!$&'()*+,;=%）が続く所まで
 * （R-305。http:// はリンクにしない）。
 * 空白で区切るだけだと、日本語の文はふつう空白を入れないので、「を見てね。」まで URL に入ってしまう。
 * 引用符（"）と <> は、URL の文字に入れない
 */
const URL_PATTERN = /https:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g

/** 文の終わりの記号。URL の最後にあっても、文の区切りとして外す */
const TRAILING_PUNCTUATION = /[.,;:!?'*]+$/

const SCHEME = 'https://'

export interface Segment {
  text: string
  isLink: boolean
}

function count(text: string, char: string): number {
  return text.split(char).length - 1
}

/**
 * URL の最後から、文の区切りの記号と、対になっていない閉じかっこを外す。
 * 「(https://example.com)」の ) は外し、「…/Foo_(bar)」の ) は残す
 */
function trimUrl(url: string): string {
  let result = url
  for (;;) {
    const trimmed = result.replace(TRAILING_PUNCTUATION, '')
    if (trimmed.endsWith(')') && count(trimmed, ')') > count(trimmed, '(')) {
      result = trimmed.slice(0, -1)
      continue
    }
    if (trimmed === result) {
      return result
    }
    result = trimmed
  }
}

/** 本文を、ふつうの文字とリンクに分ける */
export function splitLinks(body: string): Segment[] {
  const segments: Segment[] = []
  let text = ''
  let last = 0
  const flushText = () => {
    if (text !== '') {
      segments.push({ text, isLink: false })
      text = ''
    }
  }
  for (const match of body.matchAll(URL_PATTERN)) {
    const start = match.index
    text += body.slice(last, start)
    const url = trimUrl(match[0])
    if (url.length > SCHEME.length) {
      flushText()
      segments.push({ text: url, isLink: true })
      text += match[0].slice(url.length)
    } else {
      // https:// のあとに中身がなければ、リンクにしない
      text += match[0]
    }
    last = start + match[0].length
  }
  text += body.slice(last)
  flushText()
  return segments
}

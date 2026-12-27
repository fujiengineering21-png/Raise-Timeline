import { splitLinks } from './linkify'

interface PostBodyProps {
  body: string
}

/**
 * 投稿の本文。HTML としては扱わず、文字のまま出す（R-305・N-15）。
 * https:// の部分だけを、新しいタブで開くリンクにする
 */
export function PostBody({ body }: PostBodyProps) {
  return (
    <div className="mt-0.5 [overflow-wrap:anywhere] whitespace-pre-wrap">
      {splitLinks(body).map((segment, index) =>
        segment.isLink ? (
          <a
            key={index}
            href={segment.text}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary no-underline hover:underline"
          >
            {segment.text}
          </a>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </div>
  )
}

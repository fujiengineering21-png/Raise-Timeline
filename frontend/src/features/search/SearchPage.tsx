import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../../api/client'
import { ICON_BUTTON } from '../../components/buttonStyles'
import { Icon } from '../../components/icons'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { Spinner } from '../../components/Spinner'
import { trimSpaces } from '../../lib/text'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { TOO_MANY_REQUESTS } from '../posts/LikeButton'
import { feedRows, userSearchKey } from '../profile/profileQuery'
import { UserRow } from '../profile/UserRow'
import { LoadMoreTrigger } from '../timeline/LoadMoreTrigger'
import { searchResultPath } from './searchPath'
import { userSearchQueryOptions } from './searchQuery'
import { normalizeSearchWord, searchWordError } from './searchWord'

// 文（08 の6章）
const FIRST_MESSAGE = 'ユーザーIDか名前を入れて検索してください'
const SEARCH_FAILED = '検索できませんでした。もう一度お試しください'
const NEXT_FAILED = '続きを読み込めませんでした'

/** 入力欄の下のエラーの文の ID（入力欄の aria-describedby で結ぶ） */
const ERROR_ID = 'e-search'

/** 読めなかったときの文。押しすぎ（429）だけ、別の文にする */
function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.status === 429 ? TOO_MANY_REQUESTS : fallback
}

/** 検索の結果。20人ずつ、下まで来たら続きを読む。終わりに文は出さない（見本と同じ） */
function Results({ q }: { q: string }) {
  const query = useInfiniteQuery(userSearchQueryOptions(q))
  const { data, error, isPending, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    query
  const rows = feedRows(data)

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      void query.fetchNextPage()
    }
  }

  if (isPending) {
    return <Skeletons />
  }
  if (isError && !data) {
    return (
      <ListMessage
        text={failureText(error, SEARCH_FAILED)}
        onRetry={() => void query.refetch()}
        retryLabel="もう一度検索する"
      />
    )
  }
  return (
    <>
      {rows.length === 0 && !hasNextPage ? (
        <ListMessage
          text={`『${normalizeSearchWord(q)}』に一致するユーザーは見つかりませんでした`}
        />
      ) : (
        rows.map((row) => <UserRow key={row.user.id} row={row} />)
      )}
      {isFetchingNextPage && <Spinner />}
      {isFetchNextPageError && !isFetchingNextPage && (
        <ListMessage
          text={failureText(error, NEXT_FAILED)}
          onRetry={() => void query.fetchNextPage()}
        />
      )}
      {hasNextPage && !isFetchingNextPage && !isFetchNextPageError && (
        <LoadMoreTrigger key={data.pages.length} onVisible={loadMore} />
      )}
    </>
  )
}

interface SearchPageProps {
  /** 住所の ?q= の言葉（なければ空）。言葉が替わるたびに、画面を作り直す */
  q: string
}

/**
 * S-10 ユーザー検索画面（機能定義書 08、画面設計 3.11。見本の search.js）。
 * - Enter か虫めがねで探す。入力しながらは探さない（R-803）
 * - 言葉は住所（?q=）に入れる。戻ると、同じ言葉の結果が出る（R-808）
 */
export function SearchPage({ q }: SearchPageProps) {
  useDocumentTitle(q ? `「${q}」の検索結果` : '検索')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(q)
  // 住所の言葉が長すぎるときも、入力欄の下に知らせる（見本と同じ）
  const [error, setError] = useState(() => searchWordError(q))
  const word = normalizeSearchWord(q)

  // 言葉がないときは、すぐ打てるように入力欄に選択を置く（見本と同じ）
  useEffect(() => {
    if (!q) {
      inputRef.current?.focus()
    }
  }, [q])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const problem = searchWordError(value)
    setError(problem)
    if (problem) {
      return
    }
    const next = trimSpaces(value)
    if (next === q) {
      // 同じ言葉でもう一度押したときも、最初から探し直す（見本と同じ）。
      // ただし読み込み中（続きを含む）は、何もしない。押すたびに読み直さないため
      const filters = { queryKey: userSearchKey(q), exact: true }
      if (queryClient.isFetching(filters) === 0) {
        void queryClient.resetQueries(filters)
      }
      return
    }
    void navigate(searchResultPath(next))
  }

  return (
    <>
      <header className="sticky top-0 z-10 flex min-h-[53px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white/90 px-4 pt-2 backdrop-blur-md">
        <form role="search" className="mb-2 flex-1" onSubmit={submit}>
          <span className="flex items-center rounded-full border border-transparent bg-[#eff3f4] px-1 focus-within:border-primary focus-within:bg-white">
            <button type="submit" aria-label="検索する" className={ICON_BUTTON}>
              <Icon name="search" />
            </button>
            <input
              ref={inputRef}
              type="search"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="ユーザーを検索"
              aria-label="ユーザーを検索"
              enterKeyHint="search"
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? ERROR_ID : undefined}
              className="min-w-0 flex-1 border-none bg-transparent py-2.5 pr-2 pl-0 outline-none"
            />
          </span>
        </form>
        {error && (
          <p
            id={ERROR_ID}
            role="alert"
            className="-mt-1 mb-2 basis-full text-[13px] text-danger-ink"
          >
            {error}
          </p>
        )}
      </header>
      {word === '' ? (
        <ListMessage text={FIRST_MESSAGE} />
      ) : (
        searchWordError(q) === null && <Results q={q} />
      )}
    </>
  )
}

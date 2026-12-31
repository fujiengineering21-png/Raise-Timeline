import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { isComposeRequest } from '../../components/composeRequest'
import { Spinner } from '../../components/Spinner'
import { useToast } from '../../components/useToast'
import type { ImageChange } from '../../lib/imageFile'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { Composer, type ComposerHandle } from '../posts/Composer'
import { createPost, type TimelineTab } from '../posts/postApi'
import { NewPostsNotice } from '../timeline/NewPostsNotice'
import { loadTab, saveTab } from '../timeline/tabStorage'
import { TimelineEmpty, TimelineFeed } from '../timeline/TimelineFeed'
import { prependPost, timelineQueryOptions } from '../timeline/timelineQuery'
import { useNewPostsCheck } from '../timeline/useNewPostsCheck'
import { useTimelineReload } from '../timeline/useTimelineReload'
import { PULL_THRESHOLD, usePullToRefresh } from '../timeline/usePullToRefresh'

const TABS: readonly { key: TimelineTab; label: string }[] = [
  { key: 'all', label: 'すべて' },
  { key: 'following', label: 'フォロー中' },
]

/**
 * S-03 タイムライン画面（ホーム。機能定義書 02・03、画面設計 3.4）。
 * - 上：「ホーム」とタブ。新しい投稿のお知らせも、ここに出す（スクロールしても見える）
 * - 投稿の入力欄、投稿の一覧
 */
export function HomePage() {
  useDocumentTitle('ホーム')
  const queryClient = useQueryClient()
  const showToast = useToast()
  const location = useLocation()
  const composerRef = useRef<ComposerHandle>(null)
  const [tab, setTab] = useState<TimelineTab>(loadTab)
  const query = useInfiniteQuery(timelineQueryOptions(tab))
  const since = query.data?.pages[0]?.sinceId ?? null
  const { hasNew, dismiss } = useNewPostsCheck(tab, since)
  const { reload: reloadLatest, reloading } = useTimelineReload(tab)

  // 最新の20件を読み直す（タブの押し直し・お知らせ・引っぱる。R-207）。
  // 読めるまでは今の一覧を残す。失敗しても一覧は消さない（02 の6章）。
  // 「新しい投稿があります」は、読めてから消す。失敗したら残して、もう一度押せるようにする
  const reload = useCallback(() => {
    window.scrollTo(0, 0)
    void reloadLatest().then((reloaded) => {
      if (reloaded) {
        dismiss()
      }
    })
  }, [dismiss, reloadLatest])

  const pulled = usePullToRefresh(reload)

  const selectTab = (next: TimelineTab) => {
    saveTab(next)
    if (next === tab) {
      reload()
      return
    }
    setTab(next)
    window.scrollTo(0, 0)
  }

  // 左のメニューの「投稿する」から来たら、入力欄へ移る（R-301）
  const composeRequest = isComposeRequest(location.state) ? location.state.compose : null
  useEffect(() => {
    if (composeRequest !== null) {
      window.scrollTo(0, 0)
      composerRef.current?.focus()
    }
  }, [composeRequest])

  const submitPost = async (body: string, image: ImageChange) => {
    const post = await createPost(body, image.type === 'replace' ? image.file : null)
    // 送っている途中に別の人に替わっていたら、一覧に入れず、お知らせも出さない（点検 LOW-1）
    if (await prependPost(queryClient, post)) {
      showToast('投稿しました')
    }
  }

  return (
    <>
      <header className="sticky top-0 z-10 flex flex-wrap items-center border-b border-line bg-white/90 px-4 pt-2 backdrop-blur-md">
        <h1 className="m-0 mb-2 text-xl font-extrabold">ホーム</h1>
        <div role="tablist" aria-label="タイムラインの種類" className="-mx-4 flex basis-full">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={key === tab}
              className={`relative flex-1 cursor-pointer border-none bg-transparent px-2 py-3.5 text-center hover:bg-hover ${
                key === tab
                  ? 'font-extrabold text-ink after:absolute after:bottom-0 after:left-1/2 after:h-1 after:w-14 after:-translate-x-1/2 after:rounded-sm after:bg-primary'
                  : 'font-semibold text-muted'
              }`}
              onClick={() => selectTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <NewPostsNotice visible={hasNew} onClick={reload} />
      </header>
      {pulled > 0 && (
        <p
          className="m-0 flex items-end justify-center overflow-hidden text-sm text-muted"
          style={{ height: pulled }}
        >
          {pulled >= PULL_THRESHOLD
            ? '離すと最新を読み込みます'
            : '下に引っぱると最新を読み込みます'}
        </p>
      )}
      {reloading && <Spinner label="最新の投稿を読み込み中" />}
      <div className="border-b border-line">
        <Composer
          ref={composerRef}
          placeholder="いまどうしてる？"
          submitLabel="投稿する"
          failText="投稿できませんでした。もう一度お試しください"
          showAvatar
          withImage
          onSubmit={submitPost}
        />
      </div>
      <TimelineFeed query={query} empty={<TimelineEmpty tab={tab} />} />
    </>
  )
}

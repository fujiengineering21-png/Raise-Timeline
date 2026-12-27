import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { useToast } from '../../components/useToast'
import type { TimelineTab } from '../posts/postApi'
import { reloadFeed, timelineKey } from './timelineQuery'

/** 読み直しに失敗したときのお知らせ（02 の6章） */
export const RELOAD_FAILED = '最新の投稿を読み込めませんでした'

interface TimelineReload {
  /** 最新の20件を読み直す（タブの押し直し・お知らせ・引っぱる。R-207） */
  reload: () => void
  /** 読み直している最中 */
  reloading: boolean
}

/**
 * 最新の読み直し（02 の6章「最新が読めない」）。
 * - 読めるまでは、今の一覧を残す。失敗しても一覧は消さず、お知らせだけ出す
 * - まだ一覧がない（最初の読み込み中・読めなかった）ときは、残すものがないので、ふつうに読み直す
 * - 読み直している最中に、もう一度頼まれても、重ねて読まない
 */
export function useTimelineReload(tab: TimelineTab): TimelineReload {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const [reloading, setReloading] = useState(false)
  const busy = useRef(false)

  const reload = useCallback(() => {
    const key = timelineKey(tab)
    if (!queryClient.getQueryData(key)) {
      void queryClient.refetchQueries({ queryKey: key, exact: true })
      return
    }
    if (busy.current) {
      return
    }
    busy.current = true
    setReloading(true)
    reloadFeed(queryClient, tab)
      .catch(() => showToast(RELOAD_FAILED))
      .finally(() => {
        busy.current = false
        setReloading(false)
      })
  }, [queryClient, showToast, tab])

  return { reload, reloading }
}

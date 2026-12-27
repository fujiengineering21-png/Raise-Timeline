import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { useToast } from '../../components/useToast'
import type { TimelineTab } from '../posts/postApi'
import { reloadFeed, timelineKey } from './timelineQuery'

/** 読み直しに失敗したときのお知らせ（02 の6章） */
export const RELOAD_FAILED = '最新の投稿を読み込めませんでした'

interface TimelineReload {
  /**
   * 最新の20件を読み直す（タブの押し直し・お知らせ・引っぱる。R-207）。
   * 読めて、一覧を入れ替えたら true。失敗・重ねて頼まれた・途中で人やタブが替わったら false
   */
  reload: () => Promise<boolean>
  /** 今のタブを、読み直している最中 */
  reloading: boolean
}

/**
 * 最新の読み直し（02 の6章「最新を読み直せない」）。
 * - 読めるまでは、今の一覧を残す。失敗しても一覧は消さず、お知らせだけ出す
 * - まだ一覧がない（最初の読み込み中・読めなかった）ときは、残すものがないので、ふつうに読み直す
 * - 読み直している最中に、同じタブをもう一度頼まれても、重ねて読まない
 * - 読み直し中の印は、タブごとに持つ。「すべて」の読み直し中でも、「フォロー中」は
 *   くるくるを出さず、押し直せば読み直す（2026-12-27 の点検 MEDIUM-1）
 */
export function useTimelineReload(tab: TimelineTab): TimelineReload {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const [reloadingTabs, setReloadingTabs] = useState<ReadonlySet<TimelineTab>>(() => new Set())
  // 画面に出す印（state）とは別に、すぐ読める写しを持つ（続けて押されたときに、描き直しを待たずに止める）
  const busy = useRef<ReadonlySet<TimelineTab>>(new Set())

  const mark = useCallback((target: TimelineTab, on: boolean) => {
    const next = new Set(busy.current)
    if (on) {
      next.add(target)
    } else {
      next.delete(target)
    }
    busy.current = next
    setReloadingTabs(next)
  }, [])

  const reload = useCallback(async (): Promise<boolean> => {
    const target = tab
    const key = timelineKey(target)
    if (!queryClient.getQueryData(key)) {
      await queryClient.refetchQueries({ queryKey: key, exact: true })
      return false
    }
    if (busy.current.has(target)) {
      return false
    }
    mark(target, true)
    try {
      return (await reloadFeed(queryClient, target)) === 'reloaded'
    } catch {
      showToast(RELOAD_FAILED)
      return false
    } finally {
      mark(target, false)
    }
  }, [mark, queryClient, showToast, tab])

  return { reload, reloading: reloadingTabs.has(tab) }
}

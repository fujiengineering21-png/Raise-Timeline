import type { TimelineTab } from '../posts/postApi'

/** 最後に見ていたタブを置く場所（R-203。ブラウザの localStorage） */
export const TAB_STORAGE_KEY = 'raise-timeline.tab'

/** 最後に見ていたタブ。初めて・読めないときは「すべて」 */
export function loadTab(): TimelineTab {
  try {
    return localStorage.getItem(TAB_STORAGE_KEY) === 'following' ? 'following' : 'all'
  } catch {
    // ブラウザの設定で保存が止められているときは、ふつうに「すべて」で開く
    return 'all'
  }
}

export function saveTab(tab: TimelineTab): void {
  try {
    localStorage.setItem(TAB_STORAGE_KEY, tab)
  } catch {
    // 保存できなくても、タブの切り替えはできる（次に開くと「すべて」になるだけ）
  }
}

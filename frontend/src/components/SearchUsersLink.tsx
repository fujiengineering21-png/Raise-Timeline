import { Link } from 'react-router'
import { SEARCH_PATH } from '../features/search/searchPath'
import { BUTTON_OUTLINE } from './buttonStyles'

/**
 * 「ユーザーを探す」（S-10 へのリンク。見本の白い枠のボタン）。
 * タイムラインの「フォロー中」が空のとき・フォロー中が0人の一覧・いないユーザーの画面で出す
 */
export function SearchUsersLink() {
  return (
    <Link to={SEARCH_PATH} className={`${BUTTON_OUTLINE} no-underline`}>
      ユーザーを探す
    </Link>
  )
}

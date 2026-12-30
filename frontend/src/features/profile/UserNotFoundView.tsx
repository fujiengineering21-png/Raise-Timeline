import { Link } from 'react-router'
import { BUTTON_DARK } from '../../components/buttonStyles'
import { SearchUsersLink } from '../../components/SearchUsersLink'

/** いないユーザーの文（06 の6章・AC-609） */
export const USER_NOT_FOUND = 'このユーザーは見つかりません'

/** いないユーザーを開いたとき。「ユーザーを探す」と「ホームへ戻る」を出す（モックの notFoundView） */
export function UserNotFoundView() {
  return (
    <div className="px-4 py-12 text-center">
      <p className="mt-0 mb-5 text-[17px] font-bold">{USER_NOT_FOUND}</p>
      <div className="flex flex-wrap justify-center gap-2.5">
        <SearchUsersLink />
        <Link to="/" className={`${BUTTON_DARK} no-underline`}>
          ホームへ戻る
        </Link>
      </div>
    </div>
  )
}

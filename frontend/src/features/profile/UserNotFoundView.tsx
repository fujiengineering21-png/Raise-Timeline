import { Link } from 'react-router'
import { BUTTON_DARK } from '../../components/buttonStyles'
import { SearchUsersPlaceholder } from '../../components/SearchUsersPlaceholder'

/** いないユーザーの文（06 の6章・AC-609） */
export const USER_NOT_FOUND = 'このユーザーは見つかりません'

/** いないユーザーを開いたとき。「ユーザーを探す」（押せない）と「ホームへ戻る」を出す（モックの notFoundView） */
export function UserNotFoundView() {
  return (
    <div className="px-4 py-12 text-center">
      <p className="mt-0 mb-5 text-[17px] font-bold">{USER_NOT_FOUND}</p>
      <div className="flex flex-wrap justify-center gap-2.5">
        <SearchUsersPlaceholder />
        <Link to="/" className={`${BUTTON_DARK} no-underline`}>
          ホームへ戻る
        </Link>
      </div>
    </div>
  )
}

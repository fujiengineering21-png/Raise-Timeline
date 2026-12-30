import { infiniteQueryOptions } from '@tanstack/react-query'
import { FRESH_ON_OPEN, userSearchKey } from '../profile/profileQuery'
import { searchUsers } from './searchApi'

/**
 * ユーザー検索の結果。20人ずつ、「何件目から」で続きを読む（R-807）。
 * 画面を離れたら覚えておかない。戻ったときは、同じ言葉でもう一度探す（R-808）
 */
export function userSearchQueryOptions(q: string) {
  return infiniteQueryOptions({
    queryKey: userSearchKey(q),
    queryFn: ({ pageParam }) => searchUsers(q, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    ...FRESH_ON_OPEN,
  })
}

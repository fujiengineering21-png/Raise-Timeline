import { z } from 'zod'
import { request } from '../../api/client'
import { followRowSchema } from '../profile/profileApi'

/** 検索の結果の1ページ（R-806・R-807）。行の形は、フォローの一覧と同じ */
const searchPageSchema = z.object({
  items: z.array(followRowSchema),
  /** 続きを読むときに送る「何件目から」。もう続きがなければ null */
  nextOffset: z.number().nullable(),
})

export type SearchPage = z.infer<typeof searchPageSchema>

/**
 * ユーザーIDか表示名に q をふくむ人を、20人読む（GET /api/search/users）。
 * q は整えずに送る。前後の空白と先頭の @ は、サーバーが同じ決まりで取る
 */
export function searchUsers(q: string, offset: number): Promise<SearchPage> {
  const query = new URLSearchParams({ q, offset: String(offset) })
  return request(`/api/search/users?${query.toString()}`, searchPageSchema, { auth: true })
}

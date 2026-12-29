/** プロフィール（S-07）の住所 */
export function userPath(handle: string): string {
  return `/users/${encodeURIComponent(handle)}`
}

/** フォロー中・フォロワーの一覧（S-09）の住所 */
export function followListPath(handle: string, kind: 'following' | 'followers'): string {
  return `${userPath(handle)}/${kind}`
}

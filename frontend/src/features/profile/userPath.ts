/** プロフィール（S-07）の住所 */
export function userPath(handle: string): string {
  return `/users/${encodeURIComponent(handle)}`
}

/** フォロー中・フォロワーの一覧（S-09）の住所 */
export function followListPath(handle: string, kind: 'following' | 'followers'): string {
  return `${userPath(handle)}/${kind}`
}

/** プロフィールの編集（S-08）の住所 */
export const EDIT_PROFILE_PATH = '/settings/profile'

/**
 * 自分のプロフィールから編集へ移るときに、住所に添える印。
 * 保存したら、新しく積まずに1つ前（そのプロフィール）へ戻るのに使う（点検の M2）
 */
export const FROM_PROFILE = { fromProfile: true } as const

/** 編集へ、自分のプロフィールから来たか */
export function cameFromProfile(state: unknown): boolean {
  return (
    state !== null &&
    typeof state === 'object' &&
    'fromProfile' in state &&
    state.fromProfile === true
  )
}

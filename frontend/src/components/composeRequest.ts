/** 「投稿する」を押したときに、住所の state に入れる印。タイムラインが見て、入力欄へ移る（R-301） */
export interface ComposeRequestState {
  compose: number
}

export function isComposeRequest(state: unknown): state is ComposeRequestState {
  return typeof state === 'object' && state !== null && 'compose' in state
}

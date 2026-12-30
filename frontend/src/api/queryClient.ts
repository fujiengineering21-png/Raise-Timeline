import { QueryClient } from '@tanstack/react-query'

interface QueryClientOptions {
  /** 読み込みに失敗したとき、やり直すか（テストではやり直さない） */
  retry?: boolean
}

/**
 * サーバーのデータを覚えておく入れ物を作る。
 *
 * networkMode は、読む・送るのどちらも 'always' にする（#12 の Q26・Q31。2026-12-30 に決めた）。
 * TanStack Query の初めの決まり（'online'）では、ブラウザがオフラインだと、読み込みも送信も
 * 「つながるまで待つ」になり、失敗の文が出ないまま、画面が止まって見えるため。
 * 'always' なら、すぐ送って失敗し、それぞれの画面の「読めなかった」「送れなかった」の文を出す。
 * つながっても、自動では読み直さない（それぞれの画面の「もう一度読み込む」を押す）
 */
export function createQueryClient({ retry = true }: QueryClientOptions = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: retry ? 1 : false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  })
}

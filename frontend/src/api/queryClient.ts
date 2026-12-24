import { QueryClient } from '@tanstack/react-query'

interface QueryClientOptions {
  /** 読み込みに失敗したとき、やり直すか（テストではやり直さない） */
  retry?: boolean
}

/** サーバーのデータを覚えておく入れ物を作る */
export function createQueryClient({ retry = true }: QueryClientOptions = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: retry ? 1 : false },
      mutations: { retry: false },
    },
  })
}

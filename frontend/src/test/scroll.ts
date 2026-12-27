import { vi } from 'vitest'

/** window.scrollTo の作り物（jsdom にはスクロールがない）。どこへ戻したかを確かめる */
export const scrollToMock = vi.fn()

import { act, renderHook } from '@testing-library/react'
import type { ChangeEvent, ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { checkImageFile, IMAGE_LOAD_FAILED } from '../lib/imageFile'
import { ToastContext } from './toastContext'
import { usePickedImage } from './usePickedImage'

vi.mock('../lib/imageFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/imageFile')>()),
  checkImageFile: vi.fn(),
}))

/** ファイルの欄で、1つ選んだときの知らせ */
function chosen(file: File): ChangeEvent<HTMLInputElement> {
  return { target: { files: [file], value: file.name } } as unknown as ChangeEvent<HTMLInputElement>
}

describe('usePickedImage', () => {
  it('確かめが思わぬ失敗をしても、「確認中」のまま止めず、「画像を読み込めませんでした」と知らせる（点検 L1・再点検の低）', async () => {
    vi.mocked(checkImageFile).mockRejectedValue(new Error('試しの故障'))
    const showToast = vi.fn()
    const { result } = renderHook(() => usePickedImage('post'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ToastContext.Provider value={showToast}>{children}</ToastContext.Provider>
      ),
    })

    let accepted = true
    await act(async () => {
      accepted = await result.current.choose(
        chosen(new File(['x'], 'a.png', { type: 'image/png' })),
      )
    })

    expect(accepted).toBe(false)
    expect(result.current.checking).toBe(false)
    expect(result.current.picked).toBeNull()
    expect(showToast).toHaveBeenCalledWith(IMAGE_LOAD_FAILED)
  })
})

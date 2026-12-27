interface NewPostsNoticeProps {
  visible: boolean
  onClick: () => void
}

/**
 * 「新しい投稿があります」のお知らせ（R-212）。
 * タブの下（上の帯の中）に出すので、下までスクロールしていても見える。
 * 出たことは読み上げでも知らせる（aria-live）
 */
export function NewPostsNotice({ visible, onClick }: NewPostsNoticeProps) {
  return (
    <div aria-live="polite" className="flex basis-full justify-center">
      {visible && (
        <button
          type="button"
          className="my-2 cursor-pointer rounded-full border-none bg-primary px-4 py-2 font-bold text-white shadow-md hover:bg-primary-dark"
          onClick={onClick}
        >
          新しい投稿があります
        </button>
      )}
    </div>
  )
}

import { useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { ICON_BUTTON } from '../../components/buttonStyles'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/icons'
import { Modal } from '../../components/Modal'
import type { ImageChange } from '../../lib/imageFile'
import { Composer, type ComposerHandle } from './Composer'
import { updatePost, type Post } from './postApi'

interface EditPostModalProps {
  post: Post
  /** 保存できた */
  onSaved: (post: Post) => void
  /** 投稿がもうなかった（404）。message はサーバーの文 */
  onGone: (message: string) => void
  /** 保存せずに閉じた */
  onClose: () => void
}

/**
 * 投稿編集モーダル（S-05。画面設計 3.6）。
 * - 画像を付ける・外す・差し替える（R-307。差し替えは「×」で外してから選ぶ）
 * - 何も変えていないときは「保存」を押せない
 * - 変えたあとに閉じると「変更を捨てますか？」と聞く
 * - Esc・「×」・「キャンセル」・外側で閉じる。保存している間は閉じない
 */
export function EditPostModal({ post, onSaved, onGone, onClose }: EditPostModalProps) {
  const composerRef = useRef<ComposerHandle>(null)
  const [askDiscard, setAskDiscard] = useState(false)
  // 保存している間は閉じられなくする。閉じても保存は止まらないので、
  // 「捨てた」つもりの変更が保存されてしまうため（2026-12-27 の点検 E）
  const [saving, setSaving] = useState(false)

  const requestClose = () => {
    if (saving) {
      return
    }
    if (composerRef.current?.isDirty()) {
      setAskDiscard(true)
      return
    }
    onClose()
  }

  const save = async (body: string, image: ImageChange) => {
    setSaving(true)
    try {
      onSaved(await updatePost(post.id, body, image))
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        onGone(error.message)
        return
      }
      throw error
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      label="投稿を編集"
      onRequestClose={requestClose}
      initialFocusSelector="textarea"
      className="min-h-screen max-w-[600px] sm:min-h-0 sm:rounded-2xl"
    >
      <div className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          aria-label="閉じる"
          disabled={saving}
          className={`${ICON_BUTTON} text-ink`}
          onClick={requestClose}
        >
          <Icon name="close" />
        </button>
        <h2 className="m-0 text-lg">投稿を編集</h2>
      </div>
      <Composer
        ref={composerRef}
        placeholder="本文"
        submitLabel="保存"
        failText="保存できませんでした。もう一度お試しください"
        initialBody={post.body}
        withImage
        initialImageUrl={post.imageUrl}
        requireChange
        onSubmit={save}
        onCancel={requestClose}
      />
      {askDiscard && (
        <ConfirmDialog
          message="変更を捨てますか？"
          okLabel="捨てる"
          danger
          onConfirm={onClose}
          onCancel={() => setAskDiscard(false)}
        />
      )}
    </Modal>
  )
}

import { ICON_BUTTON_ON_IMAGE } from './buttonStyles'
import { Icon } from './icons'
import { Modal } from './Modal'

interface ImageViewerProps {
  src: string
  alt: string
  onClose: () => void
}

/**
 * 投稿の画像を大きく出す（見本の showImage。2026-12-30 に「見本どおり」と決めた）。
 * うしろは暗くし、「×」・Esc・外側を押すと閉じる。開いたら「×」に選択を置く
 */
export function ImageViewer({ src, alt, onClose }: ImageViewerProps) {
  return (
    <Modal
      label="画像を大きく表示"
      onRequestClose={onClose}
      bare
      className="relative mt-[2vh] w-auto max-w-[90vw]"
    >
      <button
        type="button"
        aria-label="閉じる"
        className={`${ICON_BUTTON_ON_IMAGE} absolute top-2 left-2`}
        onClick={onClose}
      >
        <Icon name="close" />
      </button>
      <img src={src} alt={alt} className="block max-h-[88vh] max-w-[90vw] rounded-lg" />
    </Modal>
  )
}

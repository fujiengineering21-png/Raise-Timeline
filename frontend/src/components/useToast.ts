import { useContext } from 'react'
import { ToastContext, type ShowToast } from './toastContext'

/** お知らせを出す関数を受け取る。ToastProvider の中でだけ使える */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) {
    throw new Error('useToast は ToastProvider の中で使ってください')
  }
  return show
}

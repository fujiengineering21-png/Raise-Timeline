import { createContext } from 'react'

/** 画面の下に出して、数秒で消すお知らせ */
export type ShowToast = (message: string) => void

export const ToastContext = createContext<ShowToast | null>(null)

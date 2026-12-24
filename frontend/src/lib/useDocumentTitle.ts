import { useEffect } from 'react'

/** ブラウザのタブの名前を「画面の名前 / Raise Timeline」にする（画面設計 3.1） */
export function useDocumentTitle(name: string): void {
  useEffect(() => {
    document.title = `${name} / Raise Timeline`
  }, [name])
}

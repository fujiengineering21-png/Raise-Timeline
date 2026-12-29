import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makePost, myPost } from '../../test/fixtures'
import { serveComments, servePost } from '../../test/postDetail'
import { openHome, serveTimeline } from '../../test/timeline'

// 投稿のカードを押したとき（R-210・R-502）

const location = () => screen.getByTestId('location')

describe('投稿のカードを押す（R-210）', () => {
  it('枠の中（本文）を押すと、投稿詳細へ移る', async () => {
    serveTimeline([makePost(1)])
    servePost(makePost(1))
    serveComments([])
    const user = await openHome()

    await user.click(await screen.findByText('投稿1'))
    expect(location()).toHaveTextContent('/posts/1')
    expect(await screen.findByRole('heading', { name: '投稿' })).toBeInTheDocument()
  })

  it('時間はリンクで、キーボードでも詳細へ移れる', async () => {
    serveTimeline([makePost(1)])
    servePost(makePost(1))
    serveComments([])
    const user = await openHome()
    await screen.findByText('投稿1')

    const time = within(screen.getByRole('article')).getByRole('link', {
      name: /投稿の詳細を開く/,
    })
    time.focus()
    await user.keyboard('{Enter}')
    expect(location()).toHaveTextContent('/posts/1')
  })

  it('吹き出しを押すと、コメントの入力欄に移る住所へ行く（枠の押す動きは重ならない）', async () => {
    serveTimeline([makePost(1, { commentCount: 2 })])
    servePost(makePost(1, { commentCount: 2 }))
    serveComments([])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(screen.getByRole('link', { name: 'コメント 2件' }))
    expect(location()).toHaveTextContent('/posts/1?focus=comment')
  })

  it('「…」メニューを押しても、詳細へ移らない', async () => {
    serveTimeline([myPost(1)])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(screen.getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    expect(location()).toHaveTextContent(/^\/$/)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('文字を選んでいるときは、詳細へ移らない（本文をコピーできるように）', async () => {
    serveTimeline([makePost(1)])
    await openHome()
    const body = await screen.findByText('投稿1')

    // userEvent の click は、押したときに選択を外すので、押す動きだけを送る
    const range = document.createRange()
    range.selectNodeContents(body)
    // 前の操作の選択が残っていると、addRange は何もしないので、先に外す
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.click(body)
    window.getSelection()?.removeAllRanges()
    expect(location()).toHaveTextContent(/^\/$/)
  })
})

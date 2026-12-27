import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, makePost, myPost, ok } from '../../test/fixtures'
import { openHome, postInput, postsDesc, serveTimeline, submitButton } from '../../test/timeline'
import { server } from '../../test/server'
import type { Post } from './postApi'

function counter(): HTMLElement {
  const text = screen.getByText('残りの字数')
  if (!text.parentElement) {
    throw new Error('字数の表示が見つかりません')
  }
  return text.parentElement
}

/** 返事を止めておく。open() を呼ぶまで、await gate.wait が終わらない（通信が遅いときを試す） */
function makeGate() {
  let open: () => void = () => undefined
  const wait = new Promise<void>((resolve) => {
    open = resolve
  })
  return { wait, open: () => open() }
}

/** POST /api/posts の作り物。届いた本文を覚えて、太郎の投稿として返す */
function serveCreate(id = 100): unknown[] {
  const sent: unknown[] = []
  server.use(
    http.post('/api/posts', async ({ request }) => {
      const json = (await request.json()) as { body: string }
      sent.push(json)
      return HttpResponse.json(ok(myPost(id, { body: json.body })), { status: 201 })
    }),
  )
  return sent
}

describe('投稿する（F-09・R-301〜R-306）', () => {
  it('投稿すると入力欄を空にし、いちばん上に出して「投稿しました」と知らせる', async () => {
    serveTimeline(postsDesc(2))
    const sent = serveCreate()
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.type(postInput(), '  こんにちは  ')
    await user.click(submitButton())

    expect(await screen.findByText('投稿しました')).toBeInTheDocument()
    expect(sent).toEqual([{ body: 'こんにちは' }])
    expect(postInput()).toHaveValue('')
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('こんにちは')
  })

  it('Cmd / Ctrl ＋ Enter でも送れる', async () => {
    serveTimeline([])
    const sent = serveCreate()
    const user = await openHome()

    await user.type(postInput(), 'キーで送る')
    await user.keyboard('{Meta>}{Enter}{/Meta}')
    await screen.findByText('投稿しました')
    await user.type(postInput(), 'もう1件')
    await user.keyboard('{Control>}{Enter}{/Control}')

    await waitFor(() => expect(sent).toHaveLength(2))
  })

  it('空・空白だけ・見えない文字だけのときは、押せない', async () => {
    serveTimeline([])
    const user = await openHome()

    expect(submitButton()).toBeDisabled()
    await user.type(postInput(), '   ')
    expect(submitButton()).toBeDisabled()
    await user.clear(postInput())
    await user.type(postInput(), '\u200B')
    expect(submitButton()).toBeDisabled()
  })

  it('残りの字数：20字から黄色、0字を超えたら赤にして押せない（R-302）', async () => {
    serveTimeline([])
    const user = await openHome()
    const input = postInput()

    await user.click(input)
    await user.paste('あ'.repeat(259))
    expect(counter()).toHaveTextContent('21')
    expect(counter()).toHaveClass('text-muted')

    await user.type(input, 'あ')
    expect(counter()).toHaveTextContent('20')
    expect(counter()).toHaveClass('text-[#c98a00]')
    expect(submitButton()).toBeEnabled()

    await user.paste('あ'.repeat(21))
    expect(counter()).toHaveTextContent('-1')
    expect(counter()).toHaveClass('text-danger')
    expect(submitButton()).toBeDisabled()
  })

  it('改行とタブのほかの制御文字があれば、文を出して押せない', async () => {
    serveTimeline([])
    const user = await openHome()

    await user.click(postInput())
    await user.paste('こん\u0007にちは')

    expect(screen.getByRole('alert')).toHaveTextContent('本文に使えない文字が入っています')
    expect(submitButton()).toBeDisabled()
  })

  it('送っている間は押せない（二重の投稿を防ぐ）', async () => {
    serveTimeline([])
    server.use(
      http.post('/api/posts', async () => {
        await delay(50)
        return HttpResponse.json(ok(myPost(1)), { status: 201 })
      }),
    )
    const user = await openHome()

    await user.type(postInput(), 'こんにちは')
    await user.click(submitButton())

    expect(submitButton()).toBeDisabled()
    await screen.findByText('投稿しました')
  })

  // 2026-12-27 の点検（F）：送っている間に打った次の文が、送れたときに消えていた
  it('送っている間は入力欄を変えられない。送れたら空にする', async () => {
    serveTimeline([])
    const gate = makeGate()
    server.use(
      http.post('/api/posts', async () => {
        await gate.wait
        return HttpResponse.json(ok(myPost(1, { body: 'こんにちは' })), { status: 201 })
      }),
    )
    const user = await openHome()

    await user.type(postInput(), 'こんにちは')
    await user.click(submitButton())
    expect(postInput()).toHaveAttribute('readonly')
    await user.type(postInput(), '次の投稿')
    expect(postInput()).toHaveValue('こんにちは')

    gate.open()
    await screen.findByText('投稿しました')
    expect(postInput()).toHaveValue('')
    expect(postInput()).not.toHaveAttribute('readonly')
  })

  it('サーバーで断られたら、入力欄の下にその文を出し、本文は残す', async () => {
    serveTimeline([])
    server.use(
      http.post('/api/posts', () =>
        HttpResponse.json(
          fail('VALIDATION_ERROR', '入力に誤りがあります', {
            body: '本文は1〜280字で入力してください',
          }),
          { status: 400 },
        ),
      ),
    )
    const user = await openHome()

    await user.type(postInput(), 'こんにちは')
    await user.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('本文は1〜280字で入力してください')
    expect(postInput()).toHaveValue('こんにちは')
  })

  it('つながらない・サーバーの不具合なら「投稿できませんでした…」を出し、本文は残す', async () => {
    serveTimeline([])
    server.use(http.post('/api/posts', () => HttpResponse.json({}, { status: 500 })))
    const user = await openHome()

    await user.type(postInput(), 'こんにちは')
    await user.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '投稿できませんでした。もう一度お試しください',
    )
    expect(postInput()).toHaveValue('こんにちは')
    // 入力を直すと、文は消える
    await user.type(postInput(), '！')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

/** 自分の投稿の「…」から、編集か削除を選ぶ */
async function chooseMenu(user: Awaited<ReturnType<typeof openHome>>, item: '編集' | '削除') {
  const card = await screen.findByRole('article', { name: '太郎さんの投稿' })
  await user.click(within(card).getByRole('button', { name: 'メニュー' }))
  await user.click(screen.getByRole('menuitem', { name: item }))
  return card
}

describe('編集する（F-10・S-05）', () => {
  it('今の本文が入っていて、変えるまで「保存」を押せない。保存すると「編集済み」になる', async () => {
    serveTimeline([myPost(2, { body: '前の本文' }), makePost(1)])
    let sent: unknown
    server.use(
      http.put('/api/posts/2', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(
          ok(myPost(2, { body: '新しい本文', editedAt: '2026-12-24T01:00:00Z' })),
        )
      }),
    )
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    const input = within(dialog).getByRole('textbox', { name: '本文' })
    expect(input).toHaveValue('前の本文')
    expect(input).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeDisabled()

    await user.clear(input)
    await user.type(input, '新しい本文')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByText('投稿を編集しました')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent).toEqual({ body: '新しい本文' })
    const card = screen.getByRole('article', { name: '太郎さんの投稿' })
    expect(card).toHaveTextContent('新しい本文')
    expect(card).toHaveTextContent('編集済み')
    // 並び順は変えない（R-308）
    expect(screen.getAllByRole('article')[0]).toBe(card)
  })

  it('何も変えていなければ、Esc ですぐ閉じて「…」に選択を戻す', async () => {
    serveTimeline([myPost(1)])
    const user = await openHome()

    const card = await chooseMenu(user, '編集')
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(card).getByRole('button', { name: 'メニュー' })).toHaveFocus()
  })

  it('変えたあとに閉じると「変更を捨てますか？」と聞き、捨てると閉じる', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    await user.type(within(dialog).getByRole('textbox', { name: '本文' }), '！')

    // キャンセルを選ぶと、編集を続けられる
    await user.click(within(dialog).getByRole('button', { name: '閉じる' }))
    const confirm = screen.getByRole('alertdialog', { name: '変更を捨てますか？' })
    expect(within(confirm).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog', { name: '投稿を編集' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    await user.click(screen.getByRole('button', { name: '捨てる' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('article', { name: '太郎さんの投稿' })).toHaveTextContent('前の本文')
  })

  // 2026-12-27 の点検（K）：前後の空白や改行を足しただけで保存でき、「編集済み」になっていた
  it('前後に空白や改行を足しただけなら、変えたことにしない（「保存」は押せず、すぐ閉じる）', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    const input = within(dialog).getByRole('textbox', { name: '本文' })
    await user.type(input, '   ')
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeDisabled()
    await user.type(input, '{Enter}{Enter}')
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // 2026-12-27 の点検（D）：日本語の変換を取り消す Esc で、モーダルが閉じようとしていた
  it('日本語を変換している間の Esc では、閉じない・聞かない', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    const input = within(dialog).getByRole('textbox', { name: '本文' })
    // 何も変えていなくても、変換中の Esc では閉じない
    fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
    expect(screen.getByRole('dialog', { name: '投稿を編集' })).toBeInTheDocument()

    await user.type(input, '！')
    fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
    // 古いブラウザ（Safari など）は、変換中のキーを keyCode 229 で知らせる
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(input).toHaveValue('前の本文！')

    // 変換を終えたあとの Esc では、いつもどおり聞く
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.getByRole('alertdialog', { name: '変更を捨てますか？' })).toBeInTheDocument()
  })

  // 2026-12-27 の点検（E）：保存の途中で閉じても保存され、あとで開いたモーダルまで閉じていた
  it('保存している間は閉じられない。保存できたら閉じて知らせる', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const gate = makeGate()
    server.use(
      http.put('/api/posts/1', async () => {
        await gate.wait
        return HttpResponse.json(
          ok(myPost(1, { body: '前の本文！', editedAt: '2026-12-24T01:00:00Z' })),
        )
      }),
    )
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    await user.type(within(dialog).getByRole('textbox', { name: '本文' }), '！')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(within(dialog).getByRole('button', { name: '閉じる' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await user.keyboard('{Escape}')
    const overlay = dialog.parentElement
    if (overlay) {
      fireEvent.mouseDown(overlay)
    }
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog', { name: '投稿を編集' })).toBeInTheDocument()

    gate.open()
    expect(await screen.findByText('投稿を編集しました')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('article', { name: '太郎さんの投稿' })).toHaveTextContent('編集済み')
  })

  it('Tab の選択は、モーダルの外に出ない（N-24）', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const user = await openHome()

    await chooseMenu(user, '編集')
    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    // 選べるのは「閉じる」・本文・キャンセル（保存は押せない）
    await user.tab()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await user.tab()
    expect(within(dialog).getByRole('button', { name: '閉じる' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
  })

  it('投稿がもうなければ（404）、閉じてサーバーの文を出し、一覧から外す', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    const message = 'この投稿は見つかりません。削除された可能性があります'
    server.use(
      http.put('/api/posts/1', () =>
        HttpResponse.json(fail('NOT_FOUND', message), { status: 404 }),
      ),
    )
    const user = await openHome()

    await chooseMenu(user, '編集')
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('保存できなければ、モーダルの中に文を出し、入力は残す', async () => {
    serveTimeline([myPost(1, { body: '前の本文' })])
    server.use(http.put('/api/posts/1', () => HttpResponse.error()))
    const user = await openHome()

    await chooseMenu(user, '編集')
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))

    const dialog = screen.getByRole('dialog', { name: '投稿を編集' })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '保存できませんでした。もう一度お試しください',
    )
    expect(within(dialog).getByRole('textbox', { name: '本文' })).toHaveValue('前の本文！')
  })
})

describe('削除する（F-11・S-06）', () => {
  function serveDelete(response: () => Response | Promise<Response>) {
    server.use(http.delete('/api/posts/1', response))
  }

  it('確かめてから消し、一覧から外して「投稿を削除しました」と知らせる', async () => {
    const posts: Post[] = [myPost(1)]
    serveTimeline(posts)
    let deleted = false
    serveDelete(() => {
      deleted = true
      return new HttpResponse(null, { status: 204 })
    })
    const user = await openHome()

    await chooseMenu(user, '削除')
    const confirm = screen.getByRole('alertdialog', {
      name: 'この投稿を削除しますか？元に戻せません',
    })
    // 最初は「キャンセル」に選択を置く（うっかり削除を防ぐ）
    expect(within(confirm).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await user.click(within(confirm).getByRole('button', { name: '削除する' }))

    expect(await screen.findByText('投稿を削除しました')).toBeInTheDocument()
    expect(deleted).toBe(true)
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('「キャンセル」なら消さない', async () => {
    serveTimeline([myPost(1)])
    let deleted = false
    serveDelete(() => {
      deleted = true
      return new HttpResponse(null, { status: 204 })
    })
    const user = await openHome()

    await chooseMenu(user, '削除')
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('article', { name: '太郎さんの投稿' })).toBeInTheDocument()
    expect(deleted).toBe(false)
  })

  it('投稿がもうなければ（404）、サーバーの文を出して一覧から外す', async () => {
    serveTimeline([myPost(1)])
    const message = 'この投稿は見つかりません。削除された可能性があります'
    serveDelete(() => HttpResponse.json(fail('NOT_FOUND', message), { status: 404 }))
    const user = await openHome()

    await chooseMenu(user, '削除')
    await user.click(screen.getByRole('button', { name: '削除する' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('他の人の投稿だった（403）なら、サーバーの文を出し、一覧には残す', async () => {
    serveTimeline([myPost(1)])
    serveDelete(() => HttpResponse.json(fail('FORBIDDEN', 'この操作はできません'), { status: 403 }))
    const user = await openHome()

    await chooseMenu(user, '削除')
    await user.click(screen.getByRole('button', { name: '削除する' }))

    expect(await screen.findByText('この操作はできません')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: '太郎さんの投稿' })).toBeInTheDocument()
  })

  it('つながらなければ「削除できませんでした…」と知らせ、一覧には残す', async () => {
    serveTimeline([myPost(1)])
    serveDelete(() => HttpResponse.error())
    const user = await openHome()

    await chooseMenu(user, '削除')
    await user.click(screen.getByRole('button', { name: '削除する' }))

    expect(
      await screen.findByText('削除できませんでした。もう一度お試しください'),
    ).toBeInTheDocument()
    expect(screen.getByRole('article', { name: '太郎さんの投稿' })).toBeInTheDocument()
  })
})

describe('「…」メニュー', () => {
  it('外を押す・Esc で閉じる', async () => {
    serveTimeline([myPost(1)])
    const user = await openHome()
    const card = await screen.findByRole('article', { name: '太郎さんの投稿' })
    const more = within(card).getByRole('button', { name: 'メニュー' })

    await user.click(more)
    expect(screen.getByRole('menuitem', { name: '編集' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(more).toHaveFocus()

    await user.click(more)
    await user.click(screen.getByRole('heading', { name: 'ホーム' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

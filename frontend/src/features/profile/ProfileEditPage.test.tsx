import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, ok, taro } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { refreshSucceeds } from '../../test/handlers'
import { myProfile, openPage, serveProfiles, serveUserPosts } from '../../test/profile'
import { renderApp, renderBrowserApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { SAVE_FAILED } from './ProfileEditPage'

// S-08 プロフィール編集画面（06 の R-604〜R-607。画面設計 3.9）

const saveButton = () => screen.getByRole('button', { name: '保存' })
const nameInput = () => screen.getByRole('textbox', { name: '表示名' })
const bioInput = () => screen.getByRole('textbox', { name: '自己紹介' })
const location = () => screen.getByTestId('location')

/** PUT /api/users/me の作り物。届いた中身を覚える。wait を渡すと、その間は返事を止める */
function serveUpdate(
  answer: (body: { displayName: string; bio: string }) => Response,
  wait?: Promise<void>,
) {
  const bodies: { displayName: string; bio: string }[] = []
  server.use(
    http.put('/api/users/me', async ({ request }) => {
      const body = (await request.json()) as { displayName: string; bio: string }
      bodies.push(body)
      await wait
      return answer(body)
    }),
  )
  return bodies
}

const saveOk = (body: { displayName: string; bio: string }) =>
  HttpResponse.json(ok({ ...taro, ...body }))

/** 欄が入力できるようになる（サーバーから今の値を読み終わる）まで待つ */
async function waitForForm() {
  await waitFor(() => expect(nameInput()).toBeEnabled(), { timeout: 5000 })
}

/** 編集の画面を開き、今の値を読み終わるまで待つ。サーバーの値は、ログインした人と同じ */
async function openEdit() {
  serveProfiles({ taro: myProfile() })
  serveUserPosts([])
  const user = await openPage('/settings/profile', 'プロフィールを編集')
  await waitForForm()
  return user
}

describe('S-08 編集：最初の見た目', () => {
  it('今の表示名と自己紹介が入り、ユーザーIDは変えられない。保存はまだ押せない', async () => {
    await openEdit()

    expect(nameInput()).toHaveValue('太郎')
    expect(bioInput()).toHaveValue('')
    expect(screen.getByLabelText('ユーザーID（変えられません）')).toHaveValue('taro')
    expect(screen.getByLabelText('ユーザーID（変えられません）')).toBeDisabled()
    expect(saveButton()).toBeDisabled()
    expect(document.title).toBe('プロフィールを編集 / Raise Timeline')
  })

  it('アイコンの欄は、人型のアイコンと押せない2つのボタン（これから作ります）', async () => {
    await openEdit()

    expect(screen.getByRole('button', { name: '画像を変える' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '外す' })).toBeDisabled()
    expect(screen.getByText('これから作ります')).toBeInTheDocument()
    expect(screen.queryByText(/5MB/)).toBeNull()
  })

  it('残りの字数を出す（表示名50字・自己紹介160字）', async () => {
    const user = await openEdit()

    expect(screen.getByText('48')).toBeInTheDocument()
    await user.type(bioInput(), 'あいう')
    expect(screen.getByText('157')).toBeInTheDocument()
  })
})

describe('S-08 編集：決まりに合わないとき（AC-607）', () => {
  it.each([
    ['空', '', '表示名は1〜50字で入力してください'],
    ['空白だけ', '\u3000 ', '表示名は1〜50字で入力してください'],
    ['51字', 'あ'.repeat(51), '表示名は1〜50字で入力してください'],
  ])('表示名が%sなら、文を出し、保存を押せない', async (_name, value, message) => {
    const user = await openEdit()

    await user.clear(nameInput())
    if (value) {
      await user.type(nameInput(), value)
    }

    expect(screen.getByText(message)).toBeInTheDocument()
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true')
    expect(saveButton()).toBeDisabled()
  })

  it('自己紹介が161字なら、文を出し、保存を押せない。160字なら押せる', async () => {
    const user = await openEdit()

    await user.click(bioInput())
    await user.paste('あ'.repeat(161))
    expect(screen.getByText('自己紹介は160字以内で入力してください')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()

    await user.keyboard('{Backspace}')
    expect(screen.queryByText('自己紹介は160字以内で入力してください')).toBeNull()
    expect(saveButton()).toBeEnabled()
  })

  it('50字の表示名は保存できる', async () => {
    const user = await openEdit()

    await user.clear(nameInput())
    await user.paste('あ'.repeat(50))

    expect(saveButton()).toBeEnabled()
    expect(screen.getByText('0')).toBeInTheDocument()
  })
})

describe('S-08 編集：保存する（AC-604・AC-605）', () => {
  it('保存すると知らせて自分のプロフィールへ移り、左のメニューの名前も変わる', async () => {
    const bodies = serveUpdate((body) => HttpResponse.json(ok({ ...taro, ...body })))
    serveProfiles({
      taro: myProfile({
        user: { ...myProfile().user, displayName: '新太郎', bio: 'はじめまして' },
      }),
    })
    serveUserPosts([])
    const user = await openEdit()

    await user.clear(nameInput())
    await user.type(nameInput(), ' 新太郎 ')
    await user.type(bioInput(), 'はじめまして\n')
    await user.click(saveButton())

    expect(await screen.findByText('プロフィールを保存しました')).toBeInTheDocument()
    await waitFor(() => expect(location()).toHaveTextContent('/users/taro'))
    // 前後の空白と改行を取って送る（サーバーと同じ整え方）
    expect(bodies).toEqual([{ displayName: '新太郎', bio: 'はじめまして' }])
    const nav = screen.getByRole('navigation', { name: 'メニュー' })
    expect(within(nav).getByText('新太郎')).toBeInTheDocument()
    // 保存したあとに移るときは、「変更を捨てますか？」と聞かない
    expect(screen.queryByText('変更を捨てますか？')).toBeNull()
  })

  it('サーバーが項目の理由を返したら、その欄の下に出す。入力は消さない', async () => {
    serveUpdate(() =>
      HttpResponse.json(
        fail('VALIDATION_ERROR', '入力に誤りがあります', {
          bio: '自己紹介に使えない文字が入っています',
        }),
        { status: 400 },
      ),
    )
    const user = await openEdit()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())

    expect(await screen.findByText('自己紹介に使えない文字が入っています')).toBeInTheDocument()
    expect(bioInput()).toHaveValue('こんにちは')
    expect(location()).toHaveTextContent('/settings/profile')
  })

  it.each([
    [
      'サーバーの不具合',
      () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
    ],
    ['通信の失敗', () => HttpResponse.error()],
  ])('%sなら「保存できませんでした」。入力は消さず、押し直せる', async (_name, answer) => {
    serveUpdate(answer)
    const user = await openEdit()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())

    expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument()
    expect(bioInput()).toHaveValue('こんにちは')
    expect(saveButton()).toBeEnabled()
  })
})

describe('S-08 編集：直したまま離れるとき（画面設計 3.9）', () => {
  it('「変更を捨てますか？」と聞く。キャンセルなら残り、捨てるなら移る', async () => {
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    const user = await openEdit()

    await user.type(bioInput(), 'こんにちは')
    await user.click(screen.getByRole('link', { name: '戻る' }))
    expect(await screen.findByText('変更を捨てますか？')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByText('変更を捨てますか？')).toBeNull()
    expect(location()).toHaveTextContent('/settings/profile')
    expect(bioInput()).toHaveValue('こんにちは')

    await user.click(screen.getByRole('link', { name: 'ホーム' }))
    await user.click(await screen.findByRole('button', { name: '捨てる' }))
    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
  })

  it('何も直していなければ、聞かずに移る', async () => {
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    const user = await openEdit()

    await user.click(screen.getByRole('link', { name: '戻る' }))

    await waitFor(() => expect(location()).toHaveTextContent('/users/taro'))
    expect(screen.queryByText('変更を捨てますか？')).toBeNull()
  })

  it('直したまま、ページを閉じる・読み直すときは、ブラウザの確認を出す', async () => {
    const user = await openEdit()
    const before = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(before)
    expect(before.defaultPrevented).toBe(false)

    await user.type(bioInput(), 'こんにちは')
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(true)
  })
})

describe('S-08 編集：保存を送っている間（H1）', () => {
  it('送っている間は、入力できない。返事が来たら移る', async () => {
    const gate = makeGate()
    serveUpdate(saveOk, gate.wait)
    const user = await openEdit()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())

    await waitFor(() => expect(bioInput()).toBeDisabled())
    expect(nameInput()).toBeDisabled()
    expect(saveButton()).toBeDisabled()

    gate.open()
    await waitFor(() => expect(location()).toHaveTextContent('/users/taro'))
  })

  it('送っている間に別の画面へ移ったら、聞かずに移り、保存が終わっても画面を動かさない', async () => {
    const gate = makeGate()
    const bodies = serveUpdate(saveOk, gate.wait)
    const user = await openEdit()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())
    await waitFor(() => expect(bioInput()).toBeDisabled())

    await user.click(screen.getByRole('link', { name: 'ホーム' }))
    // 保存はもう送っているので、「変更を捨てますか？」は出さない
    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
    expect(screen.queryByText('変更を捨てますか？')).toBeNull()

    gate.open()
    // 保存は終わる（知らせと左の名前）。でも、移った先の画面はそのまま
    expect(await screen.findByText('プロフィールを保存しました')).toBeInTheDocument()
    expect(bodies).toEqual([{ displayName: '太郎', bio: 'こんにちは' }])
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(location()).toHaveTextContent(/^\/$/)
  })
})

describe('S-08 編集：開いたときに今の値を読む（M1）', () => {
  it('ログインしたときの値ではなく、サーバーの今の値を入れる', async () => {
    serveProfiles({
      taro: myProfile({
        user: { ...myProfile().user, displayName: '別のタブの名前', bio: '別のタブで直した' },
      }),
    })
    serveUserPosts([])
    await openPage('/settings/profile', 'プロフィールを編集')
    await waitForForm()

    expect(nameInput()).toHaveValue('別のタブの名前')
    expect(bioInput()).toHaveValue('別のタブで直した')
    expect(saveButton()).toBeDisabled()
  })

  it('読み終わるまでは、入力できない', async () => {
    const gate = makeGate()
    server.use(
      http.get('/api/users/taro', async () => {
        await gate.wait
        return HttpResponse.json(ok(myProfile()))
      }),
    )
    await openPage('/settings/profile', 'プロフィールを編集')

    expect(nameInput()).toBeDisabled()
    expect(bioInput()).toBeDisabled()
    expect(saveButton()).toBeDisabled()

    gate.open()
    await waitForForm()
    expect(bioInput()).toBeEnabled()
  })

  it('読めなかったら知らせ、もう一度読み込める', async () => {
    let fails = true
    server.use(
      http.get('/api/users/taro', () =>
        fails
          ? HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 })
          : HttpResponse.json(ok(myProfile())),
      ),
    )
    const user = await openPage('/settings/profile', 'プロフィールを編集')

    expect(await screen.findByText('プロフィールを読み込めませんでした')).toBeInTheDocument()
    fails = false
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    await waitForForm()
    expect(nameInput()).toHaveValue('太郎')
  })

  it('入力を始めたあとは、読み直しが来ても入力を上書きしない', async () => {
    const served = myProfile()
    const { calls } = serveProfiles({ taro: served })
    server.use(refreshSucceeds)
    const user = userEvent.setup()
    const { client } = renderApp('/settings/profile')
    await waitForForm()

    await user.type(bioInput(), 'こんにちは')
    served.user = { ...served.user, displayName: '読み直しの名前', bio: '読み直しの自己紹介' }
    const before = calls.length
    await act(() => client.invalidateQueries({ queryKey: ['profile'] }))
    await waitFor(() => expect(calls.length).toBeGreaterThan(before))

    expect(nameInput()).toHaveValue('太郎')
    expect(bioInput()).toHaveValue('こんにちは')
  })
})

describe('S-08 編集：保存したあとの「戻る」（M2）', () => {
  it('プロフィールから来たら、保存のあと元のプロフィールへ戻り、「戻る」で編集へ戻らない', async () => {
    serveUpdate(saveOk)
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    server.use(refreshSucceeds)
    const user = userEvent.setup()
    renderApp(['/', '/users/taro'])
    await user.click(
      await screen.findByRole('link', { name: 'プロフィールを編集' }, { timeout: 5000 }),
    )
    await waitForForm()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())
    await waitFor(() => expect(location()).toHaveTextContent('/users/taro'))

    await user.click(await screen.findByRole('button', { name: '戻る' }))
    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
  })

  it('住所を直接開いて保存しても、プロフィールの「戻る」で編集へ戻らず、アプリの外へも出ない', async () => {
    serveUpdate(saveOk)
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    server.use(refreshSucceeds)
    const user = userEvent.setup()
    renderBrowserApp('/settings/profile')
    await waitForForm()

    await user.type(bioInput(), 'こんにちは')
    await user.click(saveButton())
    await waitFor(() => expect(location()).toHaveTextContent('/users/taro'))

    await user.click(await screen.findByRole('button', { name: '戻る' }))
    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
  })
})

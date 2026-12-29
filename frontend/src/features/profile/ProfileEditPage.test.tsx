import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, ok, taro } from '../../test/fixtures'
import { myProfile, openPage, serveProfiles, serveUserPosts } from '../../test/profile'
import { server } from '../../test/server'
import { SAVE_FAILED } from './ProfileEditPage'

// S-08 プロフィール編集画面（06 の R-604〜R-607。画面設計 3.9）

const saveButton = () => screen.getByRole('button', { name: '保存' })
const nameInput = () => screen.getByRole('textbox', { name: '表示名' })
const bioInput = () => screen.getByRole('textbox', { name: '自己紹介' })
const location = () => screen.getByTestId('location')

/** PUT /api/users/me の作り物。届いた中身を覚える */
function serveUpdate(answer: (body: { displayName: string; bio: string }) => Response) {
  const bodies: { displayName: string; bio: string }[] = []
  server.use(
    http.put('/api/users/me', async ({ request }) => {
      const body = (await request.json()) as { displayName: string; bio: string }
      bodies.push(body)
      return answer(body)
    }),
  )
  return bodies
}

async function openEdit() {
  return openPage('/settings/profile', 'プロフィールを編集')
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

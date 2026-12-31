import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../../api/schemas'
import { DEFAULT_ICON } from '../../components/Avatar'
import { readImageSize } from '../../lib/imageSize'
import { authResponse, fail, makePost, ok, taro } from '../../test/fixtures'
import { chooseFile, imageFile, stubObjectUrls } from '../../test/images'
import { myProfile, serveProfiles, serveUserPosts } from '../../test/profile'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { serveTimeline } from '../../test/timeline'

// アイコン画像（06 の R-604・R-606・R-607、AC-604・605・608）

// jsdom は画像を開けないので、縦横を読む所だけ作り物にする
vi.mock('../../lib/imageSize', () => ({ readImageSize: vi.fn() }))

const readSize = vi.mocked(readImageSize)
const OLD_ICON = 'https://images.test/icons/old.jpg?X-Amz-Expires=900'
const NEW_ICON = 'https://images.test/icons/new.jpg?X-Amz-Expires=900'
const ICON_MESSAGE = '画像は JPEG・PNG・WebP、5MBまでです'

beforeEach(() => {
  readSize.mockReset()
  readSize.mockResolvedValue({ width: 800, height: 600 })
})

const saveButton = () => screen.getByRole('button', { name: '保存' })
const removeButton = () => screen.getByRole('button', { name: '外す' })
const nameInput = () => screen.getByRole('textbox', { name: '表示名' })

/** 編集の画面のアイコン（本文の中の画像は、アイコンだけ） */
function editIcon(): HTMLImageElement {
  const icon = screen.getByRole('main').querySelector('img')
  if (!icon) {
    throw new Error('編集の画面のアイコンが見つかりません')
  }
  return icon
}

/** 左のメニューの、自分のアイコン */
function menuIcon(): HTMLImageElement {
  const icon = screen.getByRole('navigation', { name: 'メニュー' }).querySelector('img')
  if (!icon) {
    throw new Error('メニューのアイコンが見つかりません')
  }
  return icon
}

/** アイコンつきの太郎としてログインした状態で開く */
function signInWithIcon(iconUrl: string | null): User {
  const me: User = { ...taro, iconUrl }
  server.use(
    http.post('/api/auth/refresh', () => HttpResponse.json(ok(authResponse('access-1', me)))),
  )
  return me
}

/** 編集の画面を開き、今の値を読み終わるまで待つ */
async function openEdit(iconUrl: string | null = OLD_ICON) {
  signInWithIcon(iconUrl)
  serveProfiles({ taro: myProfile({ user: { ...myProfile().user, iconUrl } }) })
  serveUserPosts([])
  const user = userEvent.setup()
  renderApp('/settings/profile')
  await screen.findByRole('heading', { name: 'プロフィールを編集' })
  await waitFor(() => expect(nameInput()).toBeEnabled(), { timeout: 5000 })
  return user
}

interface SentProfile {
  contentType: string
  displayName: string | null
  hasIcon: boolean
  removeIcon: string | null
}

/** PUT /api/users/me の作り物。届いた形を覚える */
function serveUpdate(answer?: (sent: SentProfile) => Response): SentProfile[] {
  const sent: SentProfile[] = []
  server.use(
    http.put('/api/users/me', async ({ request }) => {
      const contentType = request.headers.get('content-type') ?? ''
      let entry: SentProfile
      if (contentType.startsWith('multipart/form-data')) {
        const form = await request.formData()
        entry = {
          contentType,
          displayName: form.get('displayName') as string | null,
          hasIcon: form.has('icon'),
          removeIcon: form.get('removeIcon') as string | null,
        }
      } else {
        const json = (await request.json()) as { displayName: string }
        entry = { contentType, displayName: json.displayName, hasIcon: false, removeIcon: null }
      }
      sent.push(entry)
      if (answer) {
        return answer(entry)
      }
      const iconUrl = entry.hasIcon ? NEW_ICON : entry.removeIcon ? null : OLD_ICON
      return HttpResponse.json(ok({ ...taro, displayName: entry.displayName ?? '', iconUrl }))
    }),
  )
  return sent
}

describe('アイコンを変える（R-604・R-606・AC-604）', () => {
  it('今のアイコンが出る。選ぶと丸い見本に替わり、保存すると左のメニューも新しくなる', async () => {
    const sent = serveUpdate()
    const urls = stubObjectUrls()
    const user = await openEdit()
    expect(editIcon()).toHaveAttribute('src', OLD_ICON)
    expect(menuIcon()).toHaveAttribute('src', OLD_ICON)
    expect(saveButton()).toBeDisabled()

    chooseFile(screen.getByRole('main'), imageFile('png'))

    await waitFor(() => expect(editIcon()).toHaveAttribute('src', 'blob:test/1'))
    expect(editIcon()).toHaveClass('rounded-full')
    expect(saveButton()).toBeEnabled()
    await user.click(saveButton())

    expect(await screen.findByText('プロフィールを保存しました')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ displayName: '太郎', hasIcon: true, removeIcon: null })
    expect(sent[0]?.contentType).toMatch(/^multipart\/form-data/)
    await waitFor(() => expect(menuIcon()).toHaveAttribute('src', NEW_ICON))
    // 編集の画面を離れたら、見本の仮の住所を片付ける
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'プロフィールを編集' })).toBeNull(),
    )
    expect(urls.revoked).toContain('blob:test/1')
  })

  it('「外す」と人型のアイコンに戻り、外す印を送る（AC-608）', async () => {
    const sent = serveUpdate()
    const user = await openEdit()

    await user.click(removeButton())

    expect(editIcon()).toHaveAttribute('src', DEFAULT_ICON)
    expect(removeButton()).toBeDisabled()
    await user.click(saveButton())

    await screen.findByText('プロフィールを保存しました')
    expect(sent[0]).toMatchObject({ hasIcon: false, removeIcon: 'true' })
    await waitFor(() => expect(menuIcon()).toHaveAttribute('src', DEFAULT_ICON))
  })

  it('「画像を変える」を押すと、ファイルを選ぶ画面を開く', async () => {
    const open = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    const user = await openEdit()

    await user.click(screen.getByRole('button', { name: '画像を変える' }))

    expect(open).toHaveBeenCalledTimes(1)
  })

  it('画像を確かめている間は、保存も「画像を変える」も押せない', async () => {
    stubObjectUrls()
    let finish: (size: { width: number; height: number }) => void = () => undefined
    readSize.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const user = await openEdit()
    await user.type(nameInput(), '！')

    chooseFile(screen.getByRole('main'), imageFile('png'))

    await waitFor(() => expect(screen.getByRole('button', { name: '画像を変える' })).toBeDisabled())
    expect(saveButton()).toBeDisabled()
    finish({ width: 10, height: 10 })
    await waitFor(() => expect(editIcon()).toHaveAttribute('src', 'blob:test/1'))
    expect(saveButton()).toBeEnabled()
  })

  it('アイコンがないときは「外す」を押せない', async () => {
    await openEdit(null)

    expect(editIcon()).toHaveAttribute('src', DEFAULT_ICON)
    expect(removeButton()).toBeDisabled()
  })

  it('名前だけ直したときは、アイコンに触れない（JSON で送る）', async () => {
    const sent = serveUpdate()
    const user = await openEdit()

    await user.type(nameInput(), '！')
    await user.click(saveButton())

    await screen.findByText('プロフィールを保存しました')
    expect(sent).toEqual([
      { contentType: 'application/json', displayName: '太郎！', hasIcon: false, removeIcon: null },
    ])
  })

  it.each([
    ['GIF', () => imageFile('gif', 'icon.png'), ICON_MESSAGE],
    ['5MB を超える', () => imageFile('png', 'big.png', 5 * 1024 * 1024 + 1), ICON_MESSAGE],
  ])('%s は、選んだ時点で断ってお知らせを出す', async (_label, make, message) => {
    const sent = serveUpdate()
    stubObjectUrls()
    await openEdit()

    chooseFile(screen.getByRole('main'), make())

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(editIcon()).toHaveAttribute('src', OLD_ICON)
    expect(saveButton()).toBeDisabled()
    expect(sent).toHaveLength(0)
  })

  it('縦か横が4096を超える画像は断る', async () => {
    stubObjectUrls()
    readSize.mockResolvedValue({ width: 100, height: 5000 })
    await openEdit()

    chooseFile(screen.getByRole('main'), imageFile('jpeg'))

    expect(await screen.findByText('画像は縦横4096ピクセルまでです')).toBeInTheDocument()
    expect(editIcon()).toHaveAttribute('src', OLD_ICON)
  })

  it('画像を保存できなかった（503）ときは、その文を出し、画面と入力を残す', async () => {
    const message = '画像を保存できませんでした。もう一度お試しください'
    serveUpdate(() => HttpResponse.json(fail('IMAGE_SAVE_FAILED', message), { status: 503 }))
    stubObjectUrls()
    const user = await openEdit()

    chooseFile(screen.getByRole('main'), imageFile('png'))
    await waitFor(() => expect(editIcon()).toHaveAttribute('src', 'blob:test/1'))
    await user.click(saveButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('heading', { name: 'プロフィールを編集' })).toBeInTheDocument()
    expect(editIcon()).toHaveAttribute('src', 'blob:test/1')
    expect(saveButton()).toBeEnabled()
  })

  it('サーバーが画像を断った（400）ときは、サーバーの文を出す', async () => {
    serveUpdate(() => HttpResponse.json(fail('INVALID_IMAGE', ICON_MESSAGE), { status: 400 }))
    stubObjectUrls()
    const user = await openEdit()

    chooseFile(screen.getByRole('main'), imageFile('png'))
    await waitFor(() => expect(editIcon()).toHaveAttribute('src', 'blob:test/1'))
    await user.click(saveButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(ICON_MESSAGE)
  })

  it('アイコンだけ変えて離れようとしても「変更を捨てますか？」と聞く', async () => {
    const user = await openEdit()

    await user.click(removeButton())
    await user.click(screen.getByRole('link', { name: 'ホーム' }))

    expect(screen.getByRole('alertdialog', { name: '変更を捨てますか？' })).toBeInTheDocument()
  })
})

describe('自分のアイコンを出す所', () => {
  it('投稿の入力欄の左にも、自分のアイコンを出す', async () => {
    signInWithIcon(OLD_ICON)
    serveTimeline([])
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム' })

    const composer = screen.getByRole('textbox', { name: 'いまどうしてる？' }).closest('.flex')
    expect(composer?.querySelector('img')).toHaveAttribute('src', OLD_ICON)
  })

  it('自分のアイコンが読めなければ、自分の情報を読み直して新しい住所にする', async () => {
    signInWithIcon(OLD_ICON)
    serveTimeline([makePost(1)])
    let meCalls = 0
    server.use(
      http.get('/api/auth/me', () => {
        meCalls += 1
        return HttpResponse.json(ok({ ...taro, iconUrl: NEW_ICON }))
      }),
    )
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム' })
    expect(menuIcon()).toHaveAttribute('src', OLD_ICON)

    fireEvent.error(menuIcon())

    await waitFor(() => expect(menuIcon()).toHaveAttribute('src', NEW_ICON))
    expect(meCalls).toBe(1)
    const composer = screen.getByRole('textbox', { name: 'いまどうしてる？' }).closest('.flex')
    expect(within(composer as HTMLElement).getByRole('presentation')).toHaveAttribute(
      'src',
      NEW_ICON,
    )
  })
})

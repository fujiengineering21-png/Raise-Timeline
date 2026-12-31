import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_ICON } from '../../components/Avatar'
import { readImageSize } from '../../lib/imageSize'
import { fail, makePost, myPost, ok } from '../../test/fixtures'
import { chooseFile, imageFile, stubObjectUrls, unreadableFile } from '../../test/images'
import { server } from '../../test/server'
import { intersectAll } from '../../test/intersection'
import { openHome, postInput, postsDesc, serveTimeline, submitButton } from '../../test/timeline'
import { NEW_POSTS_CHECK_MS } from '../timeline/useNewPostsCheck'

// jsdom は画像を開けないので、縦横を読む所だけ作り物にする
vi.mock('../../lib/imageSize', () => ({ readImageSize: vi.fn() }))

const readSize = vi.mocked(readImageSize)
const NEW_IMAGE = 'https://images.test/posts/new.jpg?X-Amz-Expires=900'
const OLD_IMAGE = 'https://images.test/posts/old.jpg?X-Amz-Expires=900'

beforeEach(() => {
  readSize.mockReset()
  readSize.mockResolvedValue({ width: 800, height: 600 })
})

interface SentForm {
  contentType: string
  body: string | null
  hasImage: boolean
  removeImage: string | null
}

/** 届いた依頼の形を覚える。jsdom の FormData は、ファイルが文字になって届くので、あるかだけ見る */
async function readSent(request: Request): Promise<SentForm> {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.startsWith('multipart/form-data')) {
    const json = (await request.json()) as { body: string }
    return { contentType, body: json.body, hasImage: false, removeImage: null }
  }
  const form = await request.formData()
  return {
    contentType,
    body: form.get('body') as string | null,
    hasImage: form.has('image'),
    removeImage: form.get('removeImage') as string | null,
  }
}

/** POST /api/posts の作り物。画像が届いたら、画像つきの投稿として返す */
function serveCreate(reply?: () => Response): SentForm[] {
  const sent: SentForm[] = []
  server.use(
    http.post('/api/posts', async ({ request }) => {
      const form = await readSent(request)
      sent.push(form)
      if (reply) {
        return reply()
      }
      return HttpResponse.json(
        ok(myPost(100, { body: form.body ?? '', imageUrl: form.hasImage ? NEW_IMAGE : null })),
        { status: 201 },
      )
    }),
  )
  return sent
}

function imageButton(container: HTMLElement = document.body): HTMLElement {
  return within(container).getByRole('button', { name: '画像を選ぶ' })
}

describe('投稿に画像を付ける（R-304・R-305・AC-302）', () => {
  it('選ぶと見本が出て、もう1枚は選べない。投稿すると画像も送り、欄を空にする', async () => {
    serveTimeline([])
    const sent = serveCreate()
    const urls = stubObjectUrls()
    const user = await openHome()

    chooseFile(document.body, imageFile('png'))

    const preview = await screen.findByRole('img', { name: '選んだ画像' })
    expect(preview).toHaveAttribute('src', 'blob:test/1')
    expect(imageButton()).toBeDisabled()

    await user.type(postInput(), '画像つき')
    await user.click(submitButton())

    expect(await screen.findByText('投稿しました')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ body: '画像つき', hasImage: true })
    expect(sent[0]?.contentType).toMatch(/^multipart\/form-data/)
    expect(screen.queryByRole('img', { name: '選んだ画像' })).toBeNull()
    expect(imageButton()).toBeEnabled()
    expect(urls.revoked).toContain('blob:test/1')
    const card = screen.getByRole('article', { name: '太郎さんの投稿' })
    expect(within(card).getByRole('img', { name: '太郎さんの投稿画像' })).toHaveAttribute(
      'src',
      NEW_IMAGE,
    )
  })

  it.each([
    ['5MB を超える', () => imageFile('png', 'big.png', 5 * 1024 * 1024 + 1), '画像は5MBまでです'],
    ['GIF', () => imageFile('gif', 'anime.gif'), '画像は JPEG・PNG・WebP を選んでください'],
    [
      '名前だけ .png の GIF',
      () => imageFile('gif', 'fake.png'),
      '画像は JPEG・PNG・WebP を選んでください',
    ],
  ])('%s は、選んだ時点で断ってお知らせを出す（送らない）', async (_label, make, message) => {
    serveTimeline([])
    const sent = serveCreate()
    stubObjectUrls()
    await openHome()

    chooseFile(document.body, make())

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '選んだ画像' })).toBeNull()
    expect(imageButton()).toBeEnabled()
    expect(sent).toHaveLength(0)
  })

  it('縦か横が4096を超える画像は断る', async () => {
    serveTimeline([])
    stubObjectUrls()
    readSize.mockResolvedValue({ width: 4097, height: 100 })
    await openHome()

    chooseFile(document.body, imageFile('jpeg'))

    expect(await screen.findByText('画像は縦横4096ピクセルまでです')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '選んだ画像' })).toBeNull()
  })

  it('開けない画像は「画像を読み込めませんでした」', async () => {
    serveTimeline([])
    stubObjectUrls()
    readSize.mockRejectedValue(new Error('broken'))
    await openHome()

    chooseFile(document.body, imageFile('jpeg'))

    expect(await screen.findByText('画像を読み込めませんでした')).toBeInTheDocument()
  })

  it('選んだファイルが途中で読めなくなっても、「確認中」のまま止まらない（点検 L1）', async () => {
    serveTimeline([])
    stubObjectUrls()
    await openHome()

    chooseFile(document.body, unreadableFile())

    expect(await screen.findByText('画像を読み込めませんでした')).toBeInTheDocument()
    await waitFor(() => expect(imageButton()).toBeEnabled())
    expect(screen.queryByRole('img', { name: '選んだ画像' })).toBeNull()
  })

  it('「×」で外すと、見本を消して仮の住所を片付け、画像なしで送る', async () => {
    serveTimeline([])
    const sent = serveCreate()
    const urls = stubObjectUrls()
    const user = await openHome()

    chooseFile(document.body, imageFile('png'))
    await user.click(await screen.findByRole('button', { name: '画像を外す' }))

    expect(screen.queryByRole('img', { name: '選んだ画像' })).toBeNull()
    expect(urls.revoked).toEqual(['blob:test/1'])
    expect(imageButton()).toBeEnabled()

    await user.type(postInput(), '本文だけ')
    await user.click(submitButton())
    await screen.findByText('投稿しました')
    expect(sent).toEqual([
      { contentType: 'application/json', body: '本文だけ', hasImage: false, removeImage: null },
    ])
  })

  it('画像を保存できなかった（503）ときは、その文を出し、本文と画像を残す', async () => {
    serveTimeline([])
    const message = '画像を保存できませんでした。もう一度お試しください'
    serveCreate(() => HttpResponse.json(fail('IMAGE_SAVE_FAILED', message), { status: 503 }))
    stubObjectUrls()
    const user = await openHome()

    chooseFile(document.body, imageFile('png'))
    await screen.findByRole('img', { name: '選んだ画像' })
    await user.type(postInput(), '残る本文')
    await user.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(postInput()).toHaveValue('残る本文')
    expect(screen.getByRole('img', { name: '選んだ画像' })).toBeInTheDocument()
  })

  it('サーバーの不具合（500）のときは、投稿の失敗の文を出し、画像を残す', async () => {
    serveTimeline([])
    serveCreate(() => HttpResponse.json(fail('INTERNAL_ERROR', 'internal'), { status: 500 }))
    stubObjectUrls()
    const user = await openHome()

    chooseFile(document.body, imageFile('png'))
    await screen.findByRole('img', { name: '選んだ画像' })
    await user.type(postInput(), '本文')
    await user.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '投稿できませんでした。もう一度お試しください',
    )
    expect(screen.getByRole('img', { name: '選んだ画像' })).toBeInTheDocument()
  })

  it('サーバーが画像を断った（400）ときは、サーバーの文を出す', async () => {
    serveTimeline([])
    const message = '画像は JPEG・PNG・WebP を選んでください'
    serveCreate(() => HttpResponse.json(fail('INVALID_IMAGE', message), { status: 400 }))
    stubObjectUrls()
    const user = await openHome()

    chooseFile(document.body, imageFile('png'))
    await screen.findByRole('img', { name: '選んだ画像' })
    await user.type(postInput(), '本文')
    await user.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('「画像を選ぶ」を押すと、ファイルを選ぶ画面を開く。選ばずに閉じたら何もしない', async () => {
    serveTimeline([])
    const urls = stubObjectUrls()
    const open = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    const user = await openHome()

    await user.click(imageButton())
    expect(open).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByTestId('image-input'), { target: { files: [] } })
    expect(readSize).not.toHaveBeenCalled()
    expect(urls.created).toEqual([])
  })

  it('画像を確かめている間は、送れない・もう1枚選べない', async () => {
    serveTimeline([])
    stubObjectUrls()
    let finish: (size: { width: number; height: number }) => void = () => undefined
    readSize.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const user = await openHome()
    await user.type(postInput(), '本文')

    chooseFile(document.body, imageFile('png'))

    await waitFor(() => expect(imageButton()).toBeDisabled())
    expect(submitButton()).toBeDisabled()
    finish({ width: 10, height: 10 })
    expect(await screen.findByRole('img', { name: '選んだ画像' })).toBeInTheDocument()
    expect(submitButton()).toBeEnabled()
  })
})

/** 自分の投稿の「…」から編集を開く */
async function openEdit(user: Awaited<ReturnType<typeof openHome>>): Promise<HTMLElement> {
  const card = await screen.findByRole('article', { name: '太郎さんの投稿' })
  await user.click(within(card).getByRole('button', { name: 'メニュー' }))
  await user.click(screen.getByRole('menuitem', { name: '編集' }))
  return screen.getByRole('dialog', { name: '投稿を編集' })
}

/** PUT /api/posts/1 の作り物 */
function serveUpdate(): SentForm[] {
  const sent: SentForm[] = []
  server.use(
    http.put('/api/posts/1', async ({ request }) => {
      const form = await readSent(request)
      sent.push(form)
      return HttpResponse.json(
        ok(
          myPost(1, {
            body: form.body ?? '',
            imageUrl: form.hasImage ? NEW_IMAGE : form.removeImage ? null : OLD_IMAGE,
            editedAt: '2026-12-24T01:00:00Z',
          }),
        ),
      )
    }),
  )
  return sent
}

describe('編集で画像を変える（R-307・S-05）', () => {
  it('今の画像が見本に出て、画像のボタンは押せない。外すだけでも保存できる', async () => {
    serveTimeline([myPost(1, { body: '本文', imageUrl: OLD_IMAGE })])
    const sent = serveUpdate()
    const user = await openHome()

    const dialog = await openEdit(user)
    expect(within(dialog).getByRole('img', { name: '選んだ画像' })).toHaveAttribute(
      'src',
      OLD_IMAGE,
    )
    expect(imageButton(dialog)).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeDisabled()

    await user.click(within(dialog).getByRole('button', { name: '画像を外す' }))
    expect(imageButton(dialog)).toBeEnabled()
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByText('投稿を編集しました')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ body: '本文', hasImage: false, removeImage: 'true' })
    const card = screen.getByRole('article', { name: '太郎さんの投稿' })
    expect(within(card).queryByRole('img', { name: '太郎さんの投稿画像' })).toBeNull()
  })

  it('外してから選び直すと、新しい画像に差し替える', async () => {
    serveTimeline([myPost(1, { body: '本文', imageUrl: OLD_IMAGE })])
    const sent = serveUpdate()
    stubObjectUrls()
    const user = await openHome()

    const dialog = await openEdit(user)
    await user.click(within(dialog).getByRole('button', { name: '画像を外す' }))
    chooseFile(dialog, imageFile('webp'))
    expect(await within(dialog).findByRole('img', { name: '選んだ画像' })).toHaveAttribute(
      'src',
      'blob:test/1',
    )
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    await screen.findByText('投稿を編集しました')
    expect(sent[0]).toMatchObject({ hasImage: true, removeImage: null })
    const card = screen.getByRole('article', { name: '太郎さんの投稿' })
    expect(within(card).getByRole('img', { name: '太郎さんの投稿画像' })).toHaveAttribute(
      'src',
      NEW_IMAGE,
    )
  })

  it('本文だけ直したときは、画像に触れない（JSON で送る）', async () => {
    serveTimeline([myPost(1, { body: '本文', imageUrl: OLD_IMAGE })])
    const sent = serveUpdate()
    const user = await openHome()

    const dialog = await openEdit(user)
    await user.type(within(dialog).getByRole('textbox', { name: '本文' }), '！')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    await screen.findByText('投稿を編集しました')
    expect(sent).toEqual([
      { contentType: 'application/json', body: '本文！', hasImage: false, removeImage: null },
    ])
  })

  it('画像を確かめている間に閉じたら、仮の住所を作らない', async () => {
    serveTimeline([myPost(1, { body: '本文', imageUrl: OLD_IMAGE })])
    const urls = stubObjectUrls()
    let finish: (size: { width: number; height: number }) => void = () => undefined
    readSize.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const user = await openHome()

    const dialog = await openEdit(user)
    await user.click(within(dialog).getByRole('button', { name: '画像を外す' }))
    chooseFile(dialog, imageFile('png'))
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    await user.click(screen.getByRole('button', { name: '捨てる' }))
    expect(screen.queryByRole('dialog', { name: '投稿を編集' })).toBeNull()

    finish({ width: 10, height: 10 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(urls.created).toEqual([])
  })

  it('画像だけ変えて閉じようとしても「変更を捨てますか？」と聞く', async () => {
    serveTimeline([myPost(1, { body: '本文', imageUrl: OLD_IMAGE })])
    const user = await openHome()

    const dialog = await openEdit(user)
    await user.click(within(dialog).getByRole('button', { name: '画像を外す' }))
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    expect(screen.getByRole('alertdialog', { name: '変更を捨てますか？' })).toBeInTheDocument()
  })
})

describe('投稿の画像を大きく出す（見本の showImage）', () => {
  it('押すと大きく出し、詳細へは移らない。「×」と Esc で閉じる', async () => {
    serveTimeline([makePost(1, { imageUrl: OLD_IMAGE })])
    const user = await openHome()

    const card = await screen.findByRole('article', { name: '次郎さんの投稿' })
    await user.click(within(card).getByRole('button', { name: '次郎さんの投稿画像を大きく表示' }))

    const viewer = screen.getByRole('dialog', { name: '画像を大きく表示' })
    expect(within(viewer).getByRole('img', { name: '次郎さんの投稿画像' })).toHaveAttribute(
      'src',
      OLD_IMAGE,
    )
    expect(within(viewer).getByRole('button', { name: '閉じる' })).toHaveFocus()

    // 大きく出した画像を押しても、うしろの投稿の詳細へは移らない
    await user.click(within(viewer).getByRole('img'))
    expect(screen.getByRole('heading', { name: 'ホーム' })).toBeInTheDocument()

    await user.click(within(viewer).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog', { name: '画像を大きく表示' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'ホーム' })).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: '次郎さんの投稿画像を大きく表示' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: '画像を大きく表示' })).toBeNull()
  })
})

describe('画像の住所が切れたとき（15分）', () => {
  it('投稿の画像が読めなければ、一覧を読み直す（1分に1回まで）', async () => {
    const calls = serveTimeline([makePost(1, { imageUrl: OLD_IMAGE })])
    await openHome()

    const card = await screen.findByRole('article', { name: '次郎さんの投稿' })
    const image = within(card).getByRole('img', { name: '次郎さんの投稿画像' })
    expect(calls).toHaveLength(1)

    fireEvent.error(image)
    await waitFor(() => expect(calls).toHaveLength(2))

    fireEvent.error(within(card).getByRole('img', { name: '次郎さんの投稿画像' }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(calls).toHaveLength(2)
  })

  it('アイコンが読めなければ、人型のアイコンに替える', async () => {
    serveTimeline([
      makePost(1, {
        author: {
          id: 2,
          handle: 'jiro',
          displayName: '次郎',
          iconUrl: 'https://images.test/icons/jiro.jpg',
        },
      }),
    ])
    await openHome()

    const card = await screen.findByRole('article', { name: '次郎さんの投稿' })
    const icon = card.querySelector('img')
    expect(icon).toHaveAttribute('src', 'https://images.test/icons/jiro.jpg')
    if (icon) {
      fireEvent.error(icon)
    }

    await waitFor(() => expect(card.querySelector('img')).toHaveAttribute('src', DEFAULT_ICON))
  })

  it('人型のアイコンが読めなくても、読み直さない', async () => {
    const calls = serveTimeline([makePost(1)])
    await openHome()

    const card = await screen.findByRole('article', { name: '次郎さんの投稿' })
    const icon = card.querySelector('img')
    expect(icon).toHaveAttribute('src', DEFAULT_ICON)
    if (icon) {
      fireEvent.error(icon)
    }

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(calls).toHaveLength(1)
  })
})

describe('画像の読み直しと、新しい投稿（点検 中1・R-207）', () => {
  const NOTICE = '新しい投稿があります'

  beforeEach(() => {
    // 30秒ごとの確かめだけを、作り物の時計にする（newPostsNotice.test.tsx と同じ）
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    server.use(http.get('/api/timeline/has-new', () => HttpResponse.json(ok({ hasNew: true }))))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function openWithNotice(posts: ReturnType<typeof makePost>[], last = '投稿2') {
    const calls = serveTimeline(posts)
    const user = await openHome()
    await screen.findByText(last)
    act(() => {
      vi.advanceTimersByTime(NEW_POSTS_CHECK_MS)
    })
    expect(await screen.findByRole('button', { name: NOTICE })).toBeInTheDocument()
    return { calls, user }
  }

  it('画像を読み直しても、他の人の新しい投稿は入れず、お知らせも消さない。画像の住所は新しくなる', async () => {
    const posts = [makePost(2, { imageUrl: OLD_IMAGE }), makePost(1)]
    const { calls } = await openWithNotice(posts)

    // 開いたあとに、他の人が新しく投稿した。画像の住所も、もう新しくなっている
    posts.splice(
      0,
      1,
      makePost(3, { body: '他の人の新しい投稿' }),
      makePost(2, { imageUrl: NEW_IMAGE }),
    )
    fireEvent.error(screen.getByRole('img', { name: '次郎さんの投稿画像' }))

    await vi.waitFor(() => expect(calls).toHaveLength(2))
    await vi.waitFor(() =>
      expect(screen.getByRole('img', { name: '次郎さんの投稿画像' })).toHaveAttribute(
        'src',
        NEW_IMAGE,
      ),
    )
    expect(screen.queryByText('他の人の新しい投稿')).toBeNull()
    expect(screen.getByRole('button', { name: NOTICE })).toBeInTheDocument()
    expect(screen.getByText('投稿1')).toBeInTheDocument()
  })

  it('自分で上に足した投稿は、画像を読み直したあとも残る', async () => {
    const posts = [makePost(2, { imageUrl: OLD_IMAGE }), makePost(1)]
    const { calls, user } = await openWithNotice(posts)
    posts.unshift(makePost(3, { body: '他の人の新しい投稿' }))
    server.use(
      http.post('/api/posts', () => {
        const mine = myPost(4, { body: '自分の投稿' })
        posts.unshift(mine)
        return HttpResponse.json(ok(mine), { status: 201 })
      }),
    )
    await user.type(postInput(), '自分の投稿')
    await user.click(submitButton())
    expect(await screen.findByText('自分の投稿')).toBeInTheDocument()

    const before = calls.length
    fireEvent.error(screen.getByRole('img', { name: '次郎さんの投稿画像' }))

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(before))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByText('自分の投稿')).toBeInTheDocument()
    expect(screen.queryByText('他の人の新しい投稿')).toBeNull()
    expect(screen.getByRole('button', { name: NOTICE })).toBeInTheDocument()
  })

  it('開いたあとの新しい投稿が20件を超えても、今の範囲のまま読み直す。続きも元の続きから読む（再点検の中）', async () => {
    // 開いたときは 22〜3 の20件（続きは 2・1）。22 に画像がある
    const posts = postsDesc(22, (id) => makePost(id, id === 22 ? { imageUrl: OLD_IMAGE } : {}))
    const { user } = await openWithNotice(posts, '投稿3')

    // 開いたあとに、他の人が25件投稿し、自分も1件投稿した
    const others = Array.from({ length: 25 }, (_, index) =>
      makePost(47 - index, { body: `他の人の新しい投稿${47 - index}` }),
    )
    posts.unshift(...others)
    server.use(
      http.post('/api/posts', () => {
        const mine = myPost(48, { body: '自分の投稿' })
        posts.unshift(mine)
        return HttpResponse.json(ok(mine), { status: 201 })
      }),
    )
    await user.type(postInput(), '自分の投稿')
    await user.click(submitButton())
    expect(await screen.findByText('自分の投稿')).toBeInTheDocument()

    posts[posts.findIndex((post) => post.id === 22)] = makePost(22, { imageUrl: NEW_IMAGE })
    fireEvent.error(screen.getByRole('img', { name: '次郎さんの投稿画像' }))

    await vi.waitFor(() =>
      expect(screen.getByRole('img', { name: '次郎さんの投稿画像' })).toHaveAttribute(
        'src',
        NEW_IMAGE,
      ),
    )
    expect(screen.getByText('自分の投稿')).toBeInTheDocument()
    expect(screen.getByText('投稿3')).toBeInTheDocument()
    expect(screen.queryByText(/他の人の新しい投稿/)).toBeNull()
    expect(screen.getByRole('button', { name: NOTICE })).toBeInTheDocument()

    // 続きは、元の続き（2・1）。他の人の新しい投稿は入らない
    act(() => {
      intersectAll()
    })
    expect(await screen.findByText('投稿1')).toBeInTheDocument()
    expect(screen.queryByText(/他の人の新しい投稿/)).toBeNull()
  })
})

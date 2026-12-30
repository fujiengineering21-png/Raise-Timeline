import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { intersectAll } from '../../test/intersection'
import { fail, makeComment, makePost, myPost, ok } from '../../test/fixtures'
import { serveComments, servePost } from '../../test/postDetail'
import { makeProfile, myProfile, openPage, serveProfiles, serveUserPosts } from '../../test/profile'
import { server } from '../../test/server'
import { openHome, serveTimeline } from '../../test/timeline'

// S-07 プロフィール画面（機能定義書 06。画面設計 3.8）

const location = () => screen.getByTestId('location')
const articles = () => screen.queryAllByRole('article', { name: /さんの投稿$/ })

describe('S-07 プロフィール：中身（R-601・AC-602）', () => {
  it('名前・@ID・自己紹介・利用開始・数を出し、ページの名前を「表示名（@ID）」にする', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([makePost(2), makePost(1)])
    await openPage('/users/jiro', '次郎')

    expect(screen.getByText('2件の投稿')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '次郎', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('@jiro')).toBeInTheDocument()
    expect(screen.getByText('よろしく')).toBeInTheDocument()
    expect(screen.getByText('2026年12月から利用')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '3 フォロー中' })).toHaveAttribute(
      'href',
      '/users/jiro/following',
    )
    expect(screen.getByRole('link', { name: '5 フォロワー' })).toHaveAttribute(
      'href',
      '/users/jiro/followers',
    )
    expect(document.title).toBe('次郎（@jiro） / Raise Timeline')
  })

  it('その人の投稿を新しい順に出す（AC-603）', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([makePost(2), makePost(1)])
    await openPage('/users/jiro', '次郎')

    await screen.findByText('投稿2')
    expect(articles().map((article) => within(article).getByText(/^投稿\d$/).textContent)).toEqual([
      '投稿2',
      '投稿1',
    ])
  })

  it('下まで来たら、続きの20件を読む', async () => {
    serveProfiles({ jiro: makeProfile() })
    const posts = Array.from({ length: 25 }, (_, index) => makePost(25 - index))
    const calls = serveUserPosts(posts)
    await openPage('/users/jiro', '次郎')
    await screen.findByText('投稿25')
    expect(screen.queryByText('これ以上の投稿はありません')).toBeNull()

    act(() => intersectAll())
    await screen.findByText('投稿1')
    expect(articles()).toHaveLength(25)
    expect(calls.map((params) => params.get('cursor'))).toEqual([null, '6'])
    expect(screen.getByText('これ以上の投稿はありません')).toBeInTheDocument()
  })

  it('自分のプロフィールなら「プロフィールを編集」を出し、フォローのボタンは出さない（AC-610・AC-705）', async () => {
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    await openPage('/users/taro', '太郎')

    expect(screen.getByRole('link', { name: 'プロフィールを編集' })).toHaveAttribute(
      'href',
      '/settings/profile',
    )
    expect(screen.queryByRole('button', { name: /フォロー/ })).toBeNull()
    expect(
      await screen.findByText('まだ投稿がありません。最初の投稿をしてみましょう'),
    ).toBeInTheDocument()
  })

  it('ほかの人なら、フォローのボタンを出す。投稿がなければ「まだ投稿がありません」', async () => {
    serveProfiles({ jiro: makeProfile({ isFollowing: true }) })
    serveUserPosts([])
    await openPage('/users/jiro', '次郎')

    expect(screen.getByRole('button', { name: 'フォロー中' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('link', { name: 'プロフィールを編集' })).toBeNull()
    expect(await screen.findByText('まだ投稿がありません')).toBeInTheDocument()
  })
})

describe('S-07 プロフィール：読めないとき', () => {
  it('いない ID は「このユーザーは見つかりません」。探す（押せない）とホームへ戻る（AC-609）', async () => {
    serveProfiles({})
    await openPage('/users/nobody', 'プロフィール')

    expect(await screen.findByText('このユーザーは見つかりません')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ユーザーを探す' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('link', { name: 'ホームへ戻る' })).toHaveAttribute('href', '/')
    expect(document.title).toBe('@nobody / Raise Timeline')
  })

  it('読めなければ、知らせて、もう一度読み込める', async () => {
    let fails = true
    server.use(
      http.get('/api/users/jiro', () =>
        fails
          ? HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 })
          : HttpResponse.json(ok(makeProfile())),
      ),
    )
    serveUserPosts([])
    const user = await openPage('/users/jiro', 'プロフィール')

    await screen.findByText('プロフィールを読み込めませんでした')
    fails = false
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(await screen.findByRole('heading', { name: '次郎', level: 1 })).toBeInTheDocument()
  })
})

describe('S-07 プロフィール：投稿を消したとき', () => {
  it('一覧から外し、「N件の投稿」を1減らす', async () => {
    serveProfiles({ taro: myProfile({ postCount: 2 }) })
    serveUserPosts([myPost(2), myPost(1)])
    server.use(http.delete('/api/posts/2', () => new HttpResponse(null, { status: 204 })))
    const user = await openPage('/users/taro', '太郎')
    await screen.findByText('投稿2')

    await user.click(within(articles()[0]).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(screen.queryByText('投稿2')).toBeNull())
    expect(screen.getByText('1件の投稿')).toBeInTheDocument()
  })
})

describe('名前・アイコンからプロフィールへ（R-603・AC-601）', () => {
  it('タイムラインの投稿の名前を押すと、その人のプロフィールへ移る', async () => {
    serveTimeline([makePost(1)])
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(screen.getByRole('link', { name: '次郎' }))

    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro'))
    expect(await screen.findByRole('heading', { name: '次郎', level: 1 })).toBeInTheDocument()
  })

  it('アイコンのリンクも同じ先。キーボードでは名前のリンクだけを通る', async () => {
    serveTimeline([makePost(1)])
    await openHome()
    const article = (await screen.findAllByRole('article'))[0]

    const links = article.querySelectorAll('a[href="/users/jiro"]')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('tabindex', '-1')
  })

  it('コメントの名前を押すと、その人のプロフィールへ移る', async () => {
    servePost(makePost(1))
    serveComments([makeComment(1)])
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([])
    const user = await openPage('/posts/1', '投稿')
    const comment = await screen.findByRole('article', { name: '次郎さんのコメント' })

    await user.click(within(comment).getByRole('link', { name: '次郎' }))

    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro'))
  })

  it('左のメニューの「プロフィール」で、自分のプロフィールへ移る', async () => {
    serveTimeline([])
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    const user = await openHome()

    const nav = screen.getByRole('navigation', { name: 'メニュー' })
    await user.click(within(nav).getByRole('link', { name: 'プロフィール' }))

    expect(await screen.findByRole('heading', { name: '太郎', level: 1 })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'プロフィール' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})

import { describe, expect, it } from 'vitest'
import { setAccessToken } from '../../api/client'
import { createQueryClient } from '../../api/queryClient'
import { makePost, myPost } from '../../test/fixtures'
import { makeProfile, makeRow } from '../../test/profile'
import { feedPosts, prependPost, type Feed } from '../timeline/timelineQuery'
import {
  knownFollowing,
  profileKey,
  setFollowResult,
  userFeedKey,
  followListKey,
  userSearchKey,
} from './profileQuery'
import type { FollowPage } from './profileApi'
import type { SearchPage } from '../search/searchApi'

function feedOf(...ids: number[]): Feed {
  return {
    pages: [{ items: ids.map((id) => makePost(id)), nextCursor: null, sinceId: null }],
    pageParams: [null],
  }
}

describe('prependPost：自分の投稿を足す一覧', () => {
  it('タイムラインと自分のプロフィールの一覧には足し、ほかの人のプロフィールの一覧には足さない', async () => {
    setAccessToken('access-taro', 1)
    const client = createQueryClient({ retry: false })
    client.setQueryData(['timeline', 'all'], feedOf(1))
    client.setQueryData(userFeedKey('taro'), feedOf(1))
    client.setQueryData(userFeedKey('jiro'), feedOf(1))

    await prependPost(client, myPost(9))

    const ids = (key: readonly unknown[]) =>
      feedPosts(client.getQueryData<Feed>(key)).map((post) => post.id)
    expect(ids(['timeline', 'all'])).toEqual([9, 1])
    expect(ids(userFeedKey('taro'))).toEqual([9, 1])
    expect(ids(userFeedKey('jiro'))).toEqual([1])
  })
})

describe('フォローの覚えている値', () => {
  it('プロフィールがなければ、一覧の行から「フォローしているか」を読む', () => {
    const client = createQueryClient({ retry: false })
    expect(knownFollowing(client, 'user7')).toBeUndefined()

    const page: FollowPage = { items: [makeRow(7, { isFollowing: true })], nextCursor: null }
    client.setQueryData(followListKey('jiro', 'followers'), { pages: [page], pageParams: [null] })
    expect(knownFollowing(client, 'user7')).toBe(true)

    client.setQueryData(profileKey('user7'), makeProfile({ isFollowing: false }))
    expect(knownFollowing(client, 'user7')).toBe(false)
  })

  it('返事を、プロフィールと、どの一覧の同じ人の行にも入れる', async () => {
    const client = createQueryClient({ retry: false })
    const jiro = makeProfile({ followerCount: 5 })
    const row = makeRow(2, { user: { ...makeRow(2).user, handle: 'jiro' } })
    const page: FollowPage = { items: [row, makeRow(3)], nextCursor: null }
    client.setQueryData(profileKey('jiro'), jiro)
    client.setQueryData(followListKey('taro', 'following'), { pages: [page], pageParams: [null] })

    await setFollowResult(client, 'jiro', { following: true, followerCount: 6 })

    expect(client.getQueryData(profileKey('jiro'))).toMatchObject({
      isFollowing: true,
      followerCount: 6,
    })
    const list = client.getQueryData<{ pages: FollowPage[] }>(followListKey('taro', 'following'))
    expect(list?.pages[0]?.items.map((item) => item.isFollowing)).toEqual([true, false])
  })

  it('検索の結果（S-10）の行からも読み、返事を入れる（AC-808）', async () => {
    const client = createQueryClient({ retry: false })
    const page: SearchPage = { items: [makeRow(7), makeRow(8)], nextOffset: null }
    client.setQueryData(userSearchKey('user'), { pages: [page], pageParams: [0] })
    expect(knownFollowing(client, 'user7')).toBe(false)

    await setFollowResult(client, 'user7', { following: true, followerCount: 1 })

    expect(knownFollowing(client, 'user7')).toBe(true)
    const found = client.getQueryData<{ pages: SearchPage[] }>(userSearchKey('user'))
    expect(found?.pages[0]?.items.map((item) => item.isFollowing)).toEqual([true, false])
    expect(found?.pages[0]?.nextOffset).toBeNull()
  })
})

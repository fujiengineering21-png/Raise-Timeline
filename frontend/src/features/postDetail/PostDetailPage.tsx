import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { BUTTON_DARK, ICON_BUTTON } from '../../components/buttonStyles'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/icons'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { useToast } from '../../components/useToast'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { Composer, type ComposerHandle } from '../posts/Composer'
import { EditPostModal } from '../posts/EditPostModal'
import { deletePost, type Post } from '../posts/postApi'
import { PostCard } from '../posts/PostCard'
import { removePost } from '../timeline/timelineQuery'
import { createComment } from './commentApi'
import { CommentList } from './CommentList'
import { appendComment, postQueryOptions, setCommentCount, setPost } from './postDetailQuery'

/** ない投稿を開いたときの文（03 の6章・モック） */
export const POST_NOT_FOUND = 'この投稿は見つかりません。削除された可能性があります'

const DELETE_FAILED = '削除できませんでした。もう一度お試しください'

/** 住所の番号を、投稿の ID にする。1以上の整数でなければ null（ない投稿として扱う） */
function parsePostId(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw)) {
    return null
  }
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : null
}

/** 上の帯：「←」と「投稿」（モックの backHeader） */
function BackHeader() {
  const navigate = useNavigate()
  const location = useLocation()
  // アプリの中から来たら戻る。住所を直接開いた（前の画面がない）ときは、タイムラインへ
  const goBack = () => void (location.key === 'default' ? navigate('/') : navigate(-1))
  return (
    <header className="sticky top-0 z-10 flex items-center gap-6 border-b border-line bg-white/90 px-4 py-1.5 backdrop-blur-md">
      <button
        type="button"
        aria-label="戻る"
        className={`${ICON_BUTTON} text-ink`}
        onClick={goBack}
      >
        <Icon name="back" />
      </button>
      <h1 className="m-0 text-xl font-extrabold">投稿</h1>
    </header>
  )
}

/** ない投稿（R-211・03 の6章）。タイムラインへのリンクを出す */
function NotFoundView() {
  return (
    <div className="px-4 py-12 text-center">
      <p className="mt-0 mb-5 text-[17px] font-bold">{POST_NOT_FOUND}</p>
      <Link to="/" className={`${BUTTON_DARK} no-underline`}>
        ホームへ戻る
      </Link>
    </div>
  )
}

interface DetailProps {
  post: Post
}

/** 投稿・コメントの入力欄・コメントの一覧（画面設計 3.5） */
function Detail({ post }: DetailProps) {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const composerRef = useRef<ComposerHandle>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // 吹き出しから来たら、コメントの入力欄に移る（R-502）
  const focusComment = searchParams.get('focus') === 'comment'
  useEffect(() => {
    if (focusComment) {
      composerRef.current?.focus()
    }
  }, [focusComment])

  // この画面を見ているか。消している途中に離れたら、あとから移さない（2026-12-29 のレビュー L3）
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  /**
   * 投稿が消えた（自分で消した・もうなかった）ら、タイムラインへ戻って知らせる（R-310）。
   * - 一覧からも外す。消している途中にタイムラインへ戻っていても、消した投稿を残さない
   * - 途中で別の人に替わっていたら、何もしない（次の人を移さない・知らせない）
   * - 途中でこの画面を離れていたら、移さない（今いる画面を勝手に替えない）
   * 「…」は自分の投稿にだけ出るので、書いた人が今の人かで、替わったかが分かる
   */
  const leave = (message: string) => {
    if (post.author.id !== getCurrentUserId()) {
      return
    }
    void removePost(queryClient, post.id)
    if (shown.current) {
      void navigate('/', { replace: true })
    }
    showToast(message)
  }

  const confirmDelete = () => {
    setDeleting(false)
    deletePost(post.id).then(
      () => leave('投稿を削除しました'),
      (error: unknown) => {
        // 途中で別の人に替わっていたら、次の人に知らせない（2026-12-29 の再レビュー L1）
        if (post.author.id !== getCurrentUserId()) {
          return
        }
        if (error instanceof ApiError && error.status === 404) {
          leave(error.message)
          return
        }
        showToast(
          error instanceof ApiError && !isConnectionOrServerFailure(error)
            ? error.message
            : DELETE_FAILED,
        )
      },
    )
  }

  const submitComment = async (body: string) => {
    const sentAs = getCurrentUserId()
    const { comment, commentCount } = await createComment(post.id, body)
    // 送っている途中に別の人に替わっていたら、次の人の画面に入れず、お知らせも出さない
    if (getCurrentUserId() !== sentAs) {
      return
    }
    setCommentCount(queryClient, post.id, commentCount)
    void appendComment(queryClient, post.id, comment)
    showToast('コメントしました')
  }

  return (
    <>
      <PostCard
        post={post}
        detail
        onCommentClick={() => composerRef.current?.focus()}
        onEdit={() => setEditing(true)}
        onDelete={() => setDeleting(true)}
      />
      <div className="border-b border-line">
        <Composer
          ref={composerRef}
          placeholder="返信を書く"
          submitLabel="返信する"
          failText="コメントできませんでした。もう一度お試しください"
          showAvatar
          onSubmit={submitComment}
        />
      </div>
      <h2 className="m-0 border-b border-line px-4 py-3 text-[17px]">コメント</h2>
      <CommentList postId={post.id} />

      {editing && (
        <EditPostModal
          post={post}
          onSaved={(saved) => {
            setEditing(false)
            if (saved.author.id === getCurrentUserId()) {
              setPost(queryClient, saved)
              showToast('投稿を編集しました')
            }
          }}
          onGone={leave}
          onClose={() => setEditing(false)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          message="この投稿を削除しますか？元に戻せません"
          okLabel="削除する"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(false)}
        />
      )}
    </>
  )
}

/** 投稿を読む。読み込み中・失敗・ない投稿の見せ方（画面設計 3.5） */
function PostLoader({ id }: { id: number }) {
  const query = useQuery(postQueryOptions(id))
  if (query.isPending) {
    return <Skeletons count={1} />
  }
  if (!query.data) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundView />
    }
    return <ListMessage text="投稿を読み込めませんでした" onRetry={() => void query.refetch()} />
  }
  return <Detail post={query.data} />
}

/** S-04 投稿詳細画面（機能定義書 03〜05、画面設計 3.5） */
export function PostDetailPage() {
  useDocumentTitle('投稿')
  const id = parsePostId(useParams().id)
  return (
    <>
      <BackHeader />
      {id === null ? <NotFoundView /> : <PostLoader key={id} id={id} />}
    </>
  )
}

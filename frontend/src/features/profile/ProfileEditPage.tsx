import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useBlocker, useLocation, useNavigate } from 'react-router'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import type { User } from '../../api/schemas'
import { Avatar } from '../../components/Avatar'
import { canGoBackInApp } from '../../components/backNavigation'
import { BackHeader } from '../../components/BackHeader'
import { BUTTON_DARK, BUTTON_OUTLINE } from '../../components/buttonStyles'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { counterClass } from '../../components/counterStyle'
import { ListMessage } from '../../components/ListStates'
import { useToast } from '../../components/useToast'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useAuth } from '../auth/useAuth'
import { updateProfile } from './profileApi'
import { profileKey, profileQueryOptions } from './profileQuery'
import { bioLeft, checkBio, checkName, nameLeft, normalizeBio, normalizeName } from './profileText'
import { cameFromProfile, userPath } from './userPath'

/** 保存の失敗（通信・サーバーの不具合。06 の6章） */
export const SAVE_FAILED = '保存できませんでした。もう一度お試しください'

/** 開いたときに、今の値を読めなかった（点検の M1） */
export const LOAD_FAILED = 'プロフィールを読み込めませんでした'

/** 編集に使う、その人の項目 */
type EditableUser = Pick<User, 'id' | 'handle' | 'displayName' | 'bio'>

/**
 * 保存の送信の名札（人ごと）。編集の画面を離れても、送っている間は useIsMutating で分かる。
 * 送っている間に編集へ戻ってきたら、保存が終わるまで待ってから読むのに使う（点検の低1）
 */
function saveProfileKey(userId: number) {
  return ['saveProfile', userId] as const
}

/**
 * 編集の画面を離れて、自分のプロフィールへ移る（「←」と、保存したあと。06 の R-607）。
 * プロフィールから来たら、1つ前（そのプロフィール）へ戻る。新しく積むと、「戻る」で編集へ戻ってしまう。
 * 住所を直接開いたときは、編集をプロフィールに置き換える（点検の M2・Q24）
 */
function useLeaveEdit(): (handle: string) => void {
  const navigate = useNavigate()
  const location = useLocation()
  return (handle) => {
    if (cameFromProfile(location.state) && canGoBackInApp(location)) {
      void navigate(-1)
      return
    }
    void navigate(userPath(handle), { replace: true })
  }
}

const FIELD_CLASS =
  'w-full rounded-md border bg-white px-3 py-3 outline-none focus:border-primary focus:ring-1 focus:ring-primary'

interface FieldProps {
  name: 'displayName' | 'bio'
  label: string
  value: string
  left: number
  error: string | null
  multiline?: boolean
  /** 今の値を読んでいる間と、保存を送っている間は、入力できない */
  disabled: boolean
  onChange: (value: string) => void
}

/** 入力欄1つ分（ラベル・残りの字数・欄・赤字のエラー） */
function Field({
  name,
  label,
  value,
  left,
  error,
  multiline = false,
  disabled,
  onChange,
}: FieldProps) {
  const id = `f-${name}`
  const errorId = `e-${name}`
  const props = {
    id,
    name,
    value,
    disabled,
    'aria-invalid': error ? ('true' as const) : ('false' as const),
    'aria-describedby': error ? errorId : undefined,
    className: `${FIELD_CLASS} ${error ? 'border-danger' : 'border-line-strong'}`,
  }
  return (
    <div className="mt-[18px]">
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-bold">
          {label}
        </label>
        <span className={`text-[13px] ${counterClass(left)}`}>
          <span className="sr-only">残りの字数 </span>
          {left}
        </span>
      </div>
      {multiline ? (
        <textarea {...props} rows={4} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input {...props} type="text" onChange={(event) => onChange(event.target.value)} />
      )}
      {error && (
        <p id={errorId} className="mt-1.5 mb-0 text-[13px] text-danger-ink" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * アイコンの欄。画像の変更は、画像の保存場所を作る回で作る。
 * それまでは人型のアイコンと、押せない2つのボタンを出す（2026-12-29 に決めた）
 */
function IconField() {
  const disabled = 'cursor-default opacity-50'
  return (
    <div className="flex items-center gap-4">
      <Avatar size="xl" />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled
          title="これから作ります"
          className={`${BUTTON_OUTLINE} ${disabled}`}
        >
          画像を変える
        </button>
        <button
          type="button"
          disabled
          title="これから作ります"
          className={`${BUTTON_OUTLINE} ${disabled}`}
        >
          外す
        </button>
      </div>
      <span className="text-[13px] text-muted">これから作ります</span>
    </div>
  )
}

interface FieldErrors {
  displayName: string | null
  bio: string | null
}

interface EditFormProps {
  /** 欄の最初の値 */
  user: EditableUser
  /** 今の値を読んでいる間。入力も保存もできない */
  loading?: boolean
}

/** 編集の中身。人ごとに作り直す（途中で別の人に替わったら、前の人の入力を残さない） */
function EditForm({ user, loading = false }: EditFormProps) {
  const queryClient = useQueryClient()
  const leaveEdit = useLeaveEdit()
  const showToast = useToast()
  const { updateUser } = useAuth()
  const { mutateAsync: sendProfile } = useMutation({
    mutationKey: saveProfileKey(user.id),
    mutationFn: updateProfile,
  })
  const [displayName, setDisplayName] = useState(user.displayName)
  const [bio, setBio] = useState(user.bio)
  // 入力したあとの欄のエラー。サーバーの 400 の文もここに入れる（次に入力すると、画面の確かめに戻る）
  const [errors, setErrors] = useState<FieldErrors>({ displayName: null, bio: null })
  const [formError, setFormError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // 保存できて、自分のプロフィールへ移るところ。このときは「変更を捨てますか？」と聞かない
  const saved = useRef(false)
  // この画面が出ているか。保存を送っている間に別の画面へ移ったら、返事が来ても画面を動かさない（H1）
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  const dirty = displayName !== user.displayName || bio !== user.bio
  const valid = checkName(displayName) === null && checkBio(bio) === null
  // 読んでいる間と、送っている間は、入力できない（H1・M1）
  const locked = loading || sending
  const canSave = dirty && valid && !locked

  // 直したまま、アプリの中の別の画面へ移るとき（R-604・画面設計 3.9）。
  // 保存を送っている間は聞かない（もう送っているので、捨てる変更がない。H1）
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !saved.current && !sending && currentLocation.pathname !== nextLocation.pathname,
  )

  // 直したまま、ページを閉じる・読み直すときは、ブラウザの確認を出す
  useEffect(() => {
    if (!dirty) {
      return
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const changeName = (value: string) => {
    setDisplayName(value)
    setErrors((current) => ({ ...current, displayName: checkName(value) }))
  }

  const changeBio = (value: string) => {
    setBio(value)
    setErrors((current) => ({ ...current, bio: checkBio(value) }))
  }

  const save = () => {
    if (!canSave) {
      return
    }
    const sentAs = getCurrentUserId()
    setSending(true)
    setFormError(null)
    sendProfile({ displayName: normalizeName(displayName), bio: normalizeBio(bio) }).then(
      (updated) => {
        // 送っている途中に別の人に替わっていたら、次の人の画面を変えない
        if (getCurrentUserId() !== sentAs) {
          return
        }
        saved.current = true
        updateUser(updated)
        // 投稿・コメントの名前は、どれも新しい名前になる（AC-605）。覚えている分は読み直す
        for (const queryKey of [['timeline'], ['post'], ['comments'], ['profile'], ['follows']]) {
          void queryClient.invalidateQueries({ queryKey })
        }
        showToast('プロフィールを保存しました')
        if (shown.current) {
          leaveEdit(updated.handle)
        }
      },
      (error: unknown) => {
        if (getCurrentUserId() !== sentAs) {
          return
        }
        if (!shown.current) {
          // 別の画面へ移ったあとに失敗した。欄はもうないので、知らせだけ出す（ログイン切れは除く）
          if (!(error instanceof ApiError && error.status === 401)) {
            showToast(SAVE_FAILED)
          }
          return
        }
        setSending(false)
        if (!(error instanceof ApiError) || isConnectionOrServerFailure(error)) {
          setFormError(SAVE_FAILED)
          return
        }
        if (error.status === 401) {
          return
        }
        const { fields } = error
        if (fields.displayName || fields.bio) {
          setErrors({ displayName: fields.displayName ?? null, bio: fields.bio ?? null })
          return
        }
        setFormError(error.message)
      },
    )
  }

  return (
    <>
      <BackHeader
        title="プロフィールを編集"
        onBack={() => leaveEdit(user.handle)}
        action={
          <button type="button" className={BUTTON_DARK} disabled={!canSave} onClick={save}>
            保存
          </button>
        }
      />
      <div className="px-4 py-4">
        <IconField />
        <Field
          name="displayName"
          label="表示名"
          value={displayName}
          left={nameLeft(displayName)}
          error={errors.displayName}
          disabled={locked}
          onChange={changeName}
        />
        <Field
          name="bio"
          label="自己紹介"
          value={bio}
          left={bioLeft(bio)}
          error={errors.bio}
          multiline
          disabled={locked}
          onChange={changeBio}
        />
        <div className="mt-[18px]">
          <label htmlFor="f-handle" className="mb-1.5 block text-sm font-bold">
            ユーザーID（変えられません）
          </label>
          <div className="flex items-center rounded-md border border-line bg-hover text-muted">
            <span className="pl-3">@</span>
            <input
              id="f-handle"
              value={user.handle}
              readOnly
              disabled
              className="min-w-0 flex-1 border-none bg-transparent py-3 pr-3 pl-0.5 outline-none"
            />
          </div>
        </div>
        {formError && (
          <p className="mt-4 mb-0 text-sm text-danger-ink" role="alert">
            {formError}
          </p>
        )}
      </div>
      {blocker.state === 'blocked' && (
        <ConfirmDialog
          message="変更を捨てますか？"
          okLabel="捨てる"
          danger
          onConfirm={() => blocker.proceed()}
          onCancel={() => blocker.reset()}
        />
      )}
    </>
  )
}

/**
 * 開いたときに、サーバーから今の値を読んで、欄に入れる（M1）。
 * ログインしたときの値は古いことがある（別のタブで直したなど）。古い値のまま保存すると、上書きしてしまう。
 *
 * 一度欄に入れたら、あとで読み直しが来ても入れ直さない（入力を消さない）
 */
function EditLoader({ me }: { me: User }) {
  const leaveEdit = useLeaveEdit()
  // 開く前から覚えていた値は使わず、開いてから読んだ値だけを使う
  const [openedAt] = useState(() => Date.now())
  const query = useQuery({ ...profileQueryOptions(me.handle), refetchOnMount: 'always' })
  const [loaded, setLoaded] = useState<EditableUser | null>(null)
  const fresh = query.data && query.dataUpdatedAt >= openedAt ? query.data.user : null
  if (loaded === null && fresh) {
    setLoaded(fresh)
  }

  if (loaded) {
    return <EditForm key="loaded" user={loaded} />
  }
  if (query.isError && !query.isFetching) {
    return (
      <>
        <BackHeader title="プロフィールを編集" onBack={() => leaveEdit(me.handle)} />
        <ListMessage text={LOAD_FAILED} onRetry={() => void query.refetch()} />
      </>
    )
  }
  // 読んでいる間は、ログインしたときの値を、入力できない形で見せる
  return <EditForm key="loading" user={me} loading />
}

/**
 * 保存を送っている間に編集へ戻ってきたら、保存が終わるまで待ってから、今の値を読む（点検の低1）。
 * 先に読むと、保存の前の値を欄に入れてしまう。そのまま保存すると、直前の変更が消える。
 *
 * 待っている間に始まった読み込み（プロフィールの画面の読み直しなど）も、保存の前の値かもしれない。
 * 読む前に取り消して、保存のあとに読み直す（取り消さないと、その読み込みの返事を待って使ってしまう）
 */
function EditPage({ me }: { me: User }) {
  const queryClient = useQueryClient()
  const saving = useIsMutating({ mutationKey: saveProfileKey(me.id) }) > 0
  // 開いたときに送っていたら、終わるまで待つ。開いたあとに自分で送った分は待たない（H1 の動きのまま）
  const [waiting, setWaiting] = useState(saving)
  useEffect(() => {
    if (!waiting || saving) {
      return
    }
    void queryClient
      .cancelQueries({ queryKey: profileKey(me.handle), exact: true })
      .then(() => setWaiting(false))
  }, [waiting, saving, queryClient, me.handle])

  if (waiting) {
    return <EditForm key="waiting" user={me} loading />
  }
  return <EditLoader me={me} />
}

/** S-08 プロフィール編集画面（機能定義書 06 の R-604〜R-607、画面設計 3.9） */
export function ProfileEditPage() {
  useDocumentTitle('プロフィールを編集')
  const { state } = useAuth()
  if (state.status !== 'authenticated') {
    return null
  }
  return <EditPage key={state.user.id} me={state.user} />
}

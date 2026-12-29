import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate } from 'react-router'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import type { User } from '../../api/schemas'
import { Avatar } from '../../components/Avatar'
import { BackHeader } from '../../components/BackHeader'
import { BUTTON_DARK, BUTTON_OUTLINE } from '../../components/buttonStyles'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useToast } from '../../components/useToast'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useAuth } from '../auth/useAuth'
import { updateProfile } from './profileApi'
import { bioLeft, checkBio, checkName, nameLeft, normalizeBio, normalizeName } from './profileText'
import { userPath } from './userPath'

/** 保存の失敗（通信・サーバーの不具合。06 の6章） */
export const SAVE_FAILED = '保存できませんでした。もう一度お試しください'

const FIELD_CLASS =
  'w-full rounded-md border bg-white px-3 py-3 outline-none focus:border-primary focus:ring-1 focus:ring-primary'

/** 残りの字数の色（投稿と同じ）：20字から黄色、0字を超えたら赤 */
function counterClass(left: number): string {
  if (left < 0) {
    return 'font-bold text-danger'
  }
  if (left <= 20) {
    return 'font-bold text-[#c98a00]'
  }
  return 'text-muted'
}

interface FieldProps {
  name: 'displayName' | 'bio'
  label: string
  value: string
  left: number
  error: string | null
  multiline?: boolean
  onChange: (value: string) => void
}

/** 入力欄1つ分（ラベル・残りの字数・欄・赤字のエラー） */
function Field({ name, label, value, left, error, multiline = false, onChange }: FieldProps) {
  const id = `f-${name}`
  const errorId = `e-${name}`
  const props = {
    id,
    name,
    value,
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
        <p id={errorId} className="mt-1.5 mb-0 text-[13px] text-danger" role="alert">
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

/** 編集の中身。人ごとに作り直す（途中で別の人に替わったら、前の人の入力を残さない） */
function EditForm({ user }: { user: User }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const showToast = useToast()
  const { updateUser } = useAuth()
  const [displayName, setDisplayName] = useState(user.displayName)
  const [bio, setBio] = useState(user.bio)
  // 入力したあとの欄のエラー。サーバーの 400 の文もここに入れる（次に入力すると、画面の確かめに戻る）
  const [errors, setErrors] = useState<FieldErrors>({ displayName: null, bio: null })
  const [formError, setFormError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // 保存できて、自分のプロフィールへ移るところ。このときは「変更を捨てますか？」と聞かない
  const saved = useRef(false)

  const dirty = displayName !== user.displayName || bio !== user.bio
  const valid = checkName(displayName) === null && checkBio(bio) === null
  const canSave = dirty && valid && !sending

  // 直したまま、アプリの中の別の画面へ移るとき（R-604・画面設計 3.9）
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname,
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
    updateProfile({ displayName: normalizeName(displayName), bio: normalizeBio(bio) }).then(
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
        void navigate(userPath(updated.handle))
      },
      (error: unknown) => {
        if (getCurrentUserId() !== sentAs) {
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
        backTo={userPath(user.handle)}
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
          onChange={changeName}
        />
        <Field
          name="bio"
          label="自己紹介"
          value={bio}
          left={bioLeft(bio)}
          error={errors.bio}
          multiline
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
          <p className="mt-4 mb-0 text-sm text-danger" role="alert">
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

/** S-08 プロフィール編集画面（機能定義書 06 の R-604〜R-607、画面設計 3.9） */
export function ProfileEditPage() {
  useDocumentTitle('プロフィールを編集')
  const { state } = useAuth()
  if (state.status !== 'authenticated') {
    return null
  }
  return <EditForm key={state.user.id} user={state.user} />
}

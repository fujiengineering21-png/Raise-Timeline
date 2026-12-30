import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ApiError, isConnectionOrServerFailure } from '../../api/client'
import { useToast } from '../../components/useToast'
import { CONNECTION_FAILED } from '../../lib/messages'
import { trimSpaces } from '../../lib/text'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { login } from './authApi'
import { AuthLayout, SUBMIT_BUTTON_CLASS } from './AuthLayout'
import { TextField } from './TextField'
import { useAuth } from './useAuth'
import { checkLoginEmail, checkLoginPassword } from './validation'

/** ボタンの上に出し、パスワードの欄を空にする失敗（パスワード違い・止めている） */
const CLEAR_PASSWORD_STATUSES: readonly number[] = [401, 429]

/** S-02 ログイン画面（機能定義書 01・画面設計 3.3） */
export function LoginPage() {
  useDocumentTitle('ログイン')
  const { signIn } = useAuth()
  const showToast = useToast()
  const [searchParams] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: signIn,
    onError: (error) => {
      if (!(error instanceof ApiError) || isConnectionOrServerFailure(error)) {
        showToast(CONNECTION_FAILED)
        return
      }
      if (CLEAR_PASSWORD_STATUSES.includes(error.status)) {
        setFormError(error.message)
        // パスワードの欄だけ空にする（機能定義書 01 の6章）
        setPassword('')
        passwordInput.current?.focus()
        return
      }
      // 入力ミス（400）は、入力を消さずに、その欄の下に出す（6章）
      const fieldEmail = error.fields.email ?? null
      const fieldPassword = error.fields.password ?? null
      if (fieldEmail || fieldPassword) {
        setEmailError(fieldEmail)
        setPasswordError(fieldPassword)
        ;(fieldEmail ? emailInput : passwordInput).current?.focus()
        return
      }
      // 欄の決まらない失敗（本文の形など）は、ボタンの上に出す。入力は消さない
      setFormError(error.message)
    },
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const emailMessage = checkLoginEmail(email)
    const passwordMessage = checkLoginPassword(password)
    setEmailError(emailMessage)
    setPasswordError(passwordMessage)
    if (emailMessage || passwordMessage) {
      ;(emailMessage ? emailInput : passwordInput).current?.focus()
      return
    }
    setFormError(null)
    // メールアドレスは前後の空白を取ってから送る。パスワードは取らない
    mutation.mutate({ email: trimSpaces(email), password })
  }

  const expired = searchParams.get('expired') === '1'
  const next = searchParams.get('next')
  const signupLink = next ? `/signup?${new URLSearchParams({ next }).toString()}` : '/signup'

  return (
    <AuthLayout>
      {expired && (
        <p className="mt-5 mb-0 rounded-lg bg-notice px-3.5 py-3 text-notice-ink" role="status">
          ログインの期限が切れました。もう一度ログインしてください
        </p>
      )}
      <h2 className="mt-6 mb-1 text-2xl font-bold">ログイン</h2>
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          ref={emailInput}
          name="email"
          label="メールアドレス"
          type="email"
          autoComplete="email"
          autoFocus
          value={email}
          error={emailError}
          onChange={(event) => {
            setEmail(event.target.value)
            setEmailError(null)
          }}
        />
        <TextField
          ref={passwordInput}
          name="password"
          label="パスワード"
          type="password"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          onChange={(event) => {
            setPassword(event.target.value)
            setPasswordError(null)
          }}
        />
        {formError && (
          <p className="mt-4 mb-0 text-sm text-danger-ink" role="alert">
            {formError}
          </p>
        )}
        <button type="submit" className={SUBMIT_BUTTON_CLASS} disabled={mutation.isPending}>
          {mutation.isPending ? 'ログインしています…' : 'ログイン'}
        </button>
      </form>
      <p className="mt-6 text-center text-muted">
        アカウントをお持ちでない方は{' '}
        <Link to={signupLink} className="text-primary no-underline hover:underline">
          新規登録
        </Link>
      </p>
    </AuthLayout>
  )
}

import { useMutation } from '@tanstack/react-query'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError, isConnectionOrServerFailure } from '../../api/client'
import { useToast } from '../../components/useToast'
import { CONNECTION_FAILED } from '../../lib/messages'
import { trimSpaces } from '../../lib/text'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { signup, type SignupInput } from './authApi'
import { AuthLayout, SUBMIT_BUTTON_CLASS } from './AuthLayout'
import { TextField } from './TextField'
import { useAuth } from './useAuth'
import { checkDisplayName, checkEmail, checkHandle, checkPassword } from './validation'

type Field = keyof SignupInput
type FieldErrors = Partial<Record<Field, string>>

/** 上から順の欄。最初に間違っている欄へカーソルを移すのに使う */
const FIELDS: readonly Field[] = ['email', 'password', 'handle', 'displayName']

const CHECKS: Readonly<Record<Field, (value: string) => string | null>> = {
  email: checkEmail,
  password: checkPassword,
  handle: checkHandle,
  displayName: checkDisplayName,
}

const EMPTY: SignupInput = { email: '', password: '', handle: '', displayName: '' }

/** S-01 新規登録画面（機能定義書 01・画面設計 3.2） */
export function SignupPage() {
  useDocumentTitle('新規登録')
  const { signIn } = useAuth()
  const showToast = useToast()
  const [values, setValues] = useState<SignupInput>(EMPTY)
  const [errors, setErrors] = useState<FieldErrors>({})
  // 最初に間違っている欄へカーソルを移す（欄の id は TextField が f-項目名 で付ける）
  const focusFirst = (found: FieldErrors) => {
    const first = FIELDS.find((field) => found[field])
    if (first) {
      document.getElementById(`f-${first}`)?.focus()
    }
  }

  const mutation = useMutation({
    mutationFn: signup,
    onSuccess: (response) => {
      showToast('登録しました。ようこそ！')
      signIn(response)
    },
    onError: (error) => {
      // 400・409 の項目ごとの理由は、その欄の下に出す
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        const fromServer: FieldErrors = {}
        for (const field of FIELDS) {
          if (error.fields[field]) {
            fromServer[field] = error.fields[field]
          }
        }
        setErrors(fromServer)
        focusFirst(fromServer)
        return
      }
      // 通信の失敗・サーバーの不具合（500 など）は、決まった文にする（6章）。サーバーの文は出さない
      showToast(
        !(error instanceof ApiError) || isConnectionOrServerFailure(error)
          ? CONNECTION_FAILED
          : error.message,
      )
    },
  })

  const setError = (field: Field, message: string | null) => {
    setErrors((current) => ({ ...current, [field]: message ?? undefined }))
  }

  const handleChange = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [field]: value }))
    // 赤字が出ている欄は、直したらすぐ消えるように打つたびに見直す
    if (errors[field]) {
      setError(field, CHECKS[field](value))
    }
  }

  // 欄から離れたときに、その欄をチェックする（画面設計 3.2）
  const handleBlur = (field: Field) => () => {
    if (values[field]) {
      setError(field, CHECKS[field](values[field]))
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const found: FieldErrors = {}
    for (const field of FIELDS) {
      const message = CHECKS[field](values[field])
      if (message) {
        found[field] = message
      }
    }
    setErrors(found)
    if (Object.keys(found).length > 0) {
      focusFirst(found)
      return
    }
    // 前後の空白は取ってから送る（チェックもサーバーも同じ取り方）
    mutation.mutate({
      ...values,
      email: trimSpaces(values.email),
      displayName: trimSpaces(values.displayName),
    })
  }

  const fieldProps = (field: Field) => ({
    name: field,
    value: values[field],
    error: errors[field] ?? null,
    onChange: handleChange(field),
    onBlur: handleBlur(field),
  })

  return (
    <AuthLayout tagline="いまの気持ちを、短い文で。">
      <h2 className="mt-6 mb-1 text-2xl font-bold">アカウントを作る</h2>
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          {...fieldProps('email')}
          label="メールアドレス"
          type="email"
          autoComplete="email"
          autoFocus
        />
        <TextField
          {...fieldProps('password')}
          label="パスワード（8〜64字、英字と数字をふくむ）"
          type="password"
          autoComplete="new-password"
        />
        <TextField
          {...fieldProps('handle')}
          label="ユーザーID（3〜15字、小文字の英字・数字・_）"
          prefix="@"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
        />
        <TextField
          {...fieldProps('displayName')}
          label="表示名（50字まで）"
          autoComplete="nickname"
        />
        <button type="submit" className={SUBMIT_BUTTON_CLASS} disabled={mutation.isPending}>
          {mutation.isPending ? '登録しています…' : '登録する'}
        </button>
      </form>
      <p className="mt-6 text-center text-muted">
        アカウントをお持ちの方は{' '}
        <Link to="/login" className="text-primary no-underline hover:underline">
          ログイン
        </Link>
      </p>
    </AuthLayout>
  )
}

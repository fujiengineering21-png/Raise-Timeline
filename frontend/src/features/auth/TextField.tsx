import { useState, type InputHTMLAttributes, type Ref } from 'react'

type InputProps = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'autoComplete' | 'autoCapitalize' | 'autoFocus' | 'spellCheck' | 'value' | 'onChange' | 'onBlur'
>

interface TextFieldProps extends InputProps {
  name: string
  label: string
  type?: 'text' | 'email' | 'password'
  /** 欄の前に出す文字（ユーザーIDの「@」） */
  prefix?: string
  /** 欄の下に赤字で出すエラー。null なら出さない */
  error: string | null
  ref?: Ref<HTMLInputElement>
}

/** 入力欄1つ分（ラベル・欄・赤字のエラー）。パスワードには目のボタンを付ける */
export function TextField({
  name,
  label,
  type = 'text',
  prefix,
  error,
  ref,
  ...inputProps
}: TextFieldProps) {
  const [visible, setVisible] = useState(false)
  const id = `f-${name}`
  const errorId = `e-${name}`
  const inputType = type === 'password' && visible ? 'text' : type

  return (
    <div className="mt-[18px]">
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      <div
        className={`flex items-center rounded-md border bg-white focus-within:border-primary focus-within:ring-1 focus-within:ring-primary ${
          error ? 'border-danger' : 'border-line-strong'
        }`}
      >
        {prefix && <span className="pl-3 text-muted">{prefix}</span>}
        <input
          {...inputProps}
          ref={ref}
          id={id}
          name={name}
          type={inputType}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : undefined}
          className={`min-w-0 flex-1 border-none bg-transparent py-3 outline-none ${prefix ? 'pr-3 pl-0.5' : 'px-3'}`}
        />
        {type === 'password' && (
          <button
            type="button"
            className="mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-notice hover:text-primary"
            aria-label={visible ? 'パスワードを隠す' : 'パスワードを表示する'}
            onClick={() => setVisible((current) => !current)}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
              <path d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z" />
            </svg>
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 mb-0 text-[13px] text-danger-ink" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

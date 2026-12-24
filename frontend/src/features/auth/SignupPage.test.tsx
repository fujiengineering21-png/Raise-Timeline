import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { authResponse, fail, ok } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

async function openSignup() {
  const user = userEvent.setup()
  renderApp('/signup')
  await screen.findByRole('heading', { name: 'アカウントを作る' })
  return user
}

async function fillAll(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
  await user.type(screen.getByLabelText(/^パスワード（/), 'password1')
  await user.type(screen.getByLabelText(/^ユーザーID/), 'taro')
  await user.type(screen.getByLabelText(/^表示名/), '太郎')
}

describe('S-01 新規登録画面', () => {
  it('登録すると、お知らせを出して「ログイン成功」の画面へ移る', async () => {
    let sent: unknown
    server.use(
      http.post('/api/auth/signup', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(ok(authResponse()), { status: 201 })
      }),
    )
    const user = await openSignup()
    expect(document.title).toBe('新規登録 / Raise Timeline')

    await fillAll(user)
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByRole('heading', { name: 'ログイン成功' })).toBeInTheDocument()
    expect(screen.getByText('登録しました。ようこそ！')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
    expect(sent).toEqual({
      email: 'taro@example.com',
      password: 'password1',
      handle: 'taro',
      displayName: '太郎',
    })
  })

  it('メールアドレスと表示名の前後の NBSP・全角の空白は、取ってから送る（パスワードはそのまま）', async () => {
    let sent: unknown
    server.use(
      http.post('/api/auth/signup', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(ok(authResponse()), { status: 201 })
      }),
    )
    const user = await openSignup()

    await user.type(screen.getByLabelText('メールアドレス'), '\u3000taro@example.com\u00a0')
    await user.type(screen.getByLabelText(/^パスワード（/), ' password1\u00a0')
    await user.type(screen.getByLabelText(/^ユーザーID/), 'taro')
    await user.type(screen.getByLabelText(/^表示名/), '\u00a0太郎\u3000')
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByRole('heading', { name: 'ログイン成功' })).toBeInTheDocument()
    expect(sent).toEqual({
      email: 'taro@example.com',
      password: ' password1\u00a0',
      handle: 'taro',
      displayName: '太郎',
    })
  })

  it('途中に NBSP の入ったメールアドレスは、欄の下に赤字を出して送らない', async () => {
    let called = false
    server.use(
      http.post('/api/auth/signup', () => {
        called = true
        return HttpResponse.json(ok(authResponse()), { status: 201 })
      }),
    )
    const user = await openSignup()
    await fillAll(user)
    await user.clear(screen.getByLabelText('メールアドレス'))
    await user.type(screen.getByLabelText('メールアドレス'), 'taro\u00a0@example.com')
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByText('メールアドレスの形が正しくありません')).toBeInTheDocument()
    expect(called).toBe(false)
  })

  it('欄から離れたときにチェックし、直すと赤字が消える', async () => {
    const user = await openSignup()
    const email = screen.getByLabelText('メールアドレス')

    await user.type(email, 'taro@')
    await user.tab()
    expect(screen.getByText('メールアドレスの形が正しくありません')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')

    await user.type(email, 'example.com')
    expect(screen.queryByText('メールアドレスの形が正しくありません')).not.toBeInTheDocument()
  })

  it('空のまま送ると、全部の欄に赤字を出して、送らない', async () => {
    const user = await openSignup()

    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(screen.getByText('メールアドレスを入れてください')).toBeInTheDocument()
    expect(screen.getByText('パスワードを入れてください')).toBeInTheDocument()
    expect(screen.getByText('ユーザーIDを入れてください')).toBeInTheDocument()
    expect(screen.getByText('表示名を入れてください')).toBeInTheDocument()
    expect(screen.getByLabelText('メールアドレス')).toHaveFocus()
  })

  it('サーバーの 409 の理由は、その欄の下に出す', async () => {
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json(
          fail('ALREADY_TAKEN', 'このユーザーIDはすでに使われています', {
            handle: 'このユーザーIDはすでに使われています',
          }),
          { status: 409 },
        ),
      ),
    )
    const user = await openSignup()
    await fillAll(user)

    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByText('このユーザーIDはすでに使われています')).toBeInTheDocument()
    expect(screen.getByLabelText(/^ユーザーID/)).toHaveFocus()
    expect(screen.getByRole('button', { name: '登録する' })).toBeEnabled()
  })

  it('送っている間は、ボタンを押せない', async () => {
    server.use(
      http.post('/api/auth/signup', async () => {
        await delay(100)
        return HttpResponse.json(ok(authResponse()), { status: 201 })
      }),
    )
    const user = await openSignup()
    await fillAll(user)

    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(screen.getByRole('button', { name: '登録しています…' })).toBeDisabled()
    await screen.findByRole('heading', { name: 'ログイン成功' })
  })

  it('サーバーの不具合（500）は、サーバーの文ではなく決まった文をお知らせに出す', async () => {
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json(fail('INTERNAL_ERROR', 'サーバーでエラーが起きました'), { status: 500 }),
      ),
    )
    const user = await openSignup()
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
    expect(screen.queryByText('サーバーでエラーが起きました')).toBeNull()
    // 入力は消さない
    expect(screen.getByLabelText('メールアドレス')).toHaveValue('taro@example.com')
  })

  it('つながらないときも、決まった文をお知らせに出す', async () => {
    server.use(http.post('/api/auth/signup', () => HttpResponse.error()))
    const user = await openSignup()
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
  })

  it('項目のない 400 は、サーバーの文をお知らせに出す', async () => {
    server.use(
      http.post('/api/auth/signup', () =>
        HttpResponse.json(fail('INVALID_BODY', '送られた内容の形が正しくありません'), {
          status: 400,
        }),
      ),
    )
    const user = await openSignup()
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByText('送られた内容の形が正しくありません')).toBeInTheDocument()
  })

  it('目のボタンで、パスワードを見せたり隠したりできる', async () => {
    const user = await openSignup()
    const password = screen.getByLabelText(/^パスワード（/)

    await user.click(screen.getByRole('button', { name: 'パスワードを表示する' }))
    expect(password).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'パスワードを隠す' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('「ログイン」のリンクでログイン画面へ移る', async () => {
    const user = await openSignup()

    await user.click(screen.getByRole('link', { name: 'ログイン' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
  })
})

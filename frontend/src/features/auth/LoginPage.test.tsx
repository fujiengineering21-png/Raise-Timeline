import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { authResponse, fail, ok } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

async function openLogin(path = '/login') {
  const user = userEvent.setup()
  renderApp(path)
  await screen.findByRole('heading', { name: 'ログイン' })
  return user
}

async function submit(user: ReturnType<typeof userEvent.setup>, password = 'password1') {
  await user.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
  await user.type(screen.getByLabelText('パスワード'), password)
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
}

describe('S-02 ログイン画面', () => {
  it('ログインすると、開こうとしていた画面（next）へ移る', async () => {
    const user = await openLogin('/login?next=%2F')
    expect(document.title).toBe('ログイン / Raise Timeline')

    await submit(user)

    expect(await screen.findByRole('heading', { name: 'ログイン成功' })).toBeInTheDocument()
    expect(screen.getByText('太郎')).toBeInTheDocument()
  })

  it('メールアドレスの前後の NBSP・全角の空白は、取ってから送る（パスワードはそのまま）', async () => {
    let sent: unknown
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(ok(authResponse()))
      }),
    )
    const user = await openLogin()
    await user.type(screen.getByLabelText('メールアドレス'), '\u3000taro@example.com\u00a0')
    await user.type(screen.getByLabelText('パスワード'), 'password1 ')
    await user.click(screen.getByRole('button', { name: 'ログイン' }))

    expect(await screen.findByRole('heading', { name: 'ログイン成功' })).toBeInTheDocument()
    expect(sent).toEqual({ email: 'taro@example.com', password: 'password1 ' })
  })

  it('ほかのサイトの next には移らず、トップへ移る', async () => {
    const user = await openLogin('/login?next=%2F%2Fevil.example')

    await submit(user)

    await screen.findByRole('heading', { name: 'ログイン成功' })
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('401 の文はボタンの上に出し、パスワードの欄だけ空にする', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(fail('INVALID_CREDENTIALS', 'メールアドレスかパスワードが違います'), {
          status: 401,
        }),
      ),
    )
    const user = await openLogin()

    await submit(user, 'wrong1')

    expect(await screen.findByText('メールアドレスかパスワードが違います')).toBeInTheDocument()
    expect(screen.getByLabelText('パスワード')).toHaveValue('')
    expect(screen.getByLabelText('パスワード')).toHaveFocus()
    expect(screen.getByLabelText('メールアドレス')).toHaveValue('taro@example.com')
  })

  it('止められている（429）ときも、ボタンの上に文を出す', async () => {
    const message = 'ログインの失敗が続いたため、15分ほど待ってからもう一度お試しください'
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(fail('TOO_MANY_FAILURES', message), { status: 429 }),
      ),
    )
    const user = await openLogin()

    await submit(user)

    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('タブの入った next でも、画面が止まらずにトップへ移る（M1）', async () => {
    const user = await openLogin('/login?next=%2F%09%2Fevil.example')

    await submit(user)

    await screen.findByRole('heading', { name: 'ログイン成功' })
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('入力ミス（400）は、入力を消さずに、その欄の下に出す', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(
          fail('VALIDATION_ERROR', 'メールアドレスに使えない文字が入っています', {
            email: 'メールアドレスに使えない文字が入っています',
          }),
          { status: 400 },
        ),
      ),
    )
    const user = await openLogin()

    await submit(user)

    const email = screen.getByLabelText('メールアドレス')
    expect(
      await screen.findByText('メールアドレスに使えない文字が入っています'),
    ).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveFocus()
    expect(email).toHaveValue('taro@example.com')
    expect(screen.getByLabelText('パスワード')).toHaveValue('password1')
    // ボタンの上には出さない（赤字は、メールアドレスの欄の下の1つだけ）
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('欄の決まらない 400 は、ボタンの上に出して、入力は消さない', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(fail('INVALID_BODY', '送られた内容の形が正しくありません'), {
          status: 400,
        }),
      ),
    )
    const user = await openLogin()

    await submit(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('送られた内容の形が正しくありません')
    expect(screen.getByLabelText('パスワード')).toHaveValue('password1')
  })

  it('サーバーの不具合（500）は、サーバーの文ではなく決まった文をお知らせに出す', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(fail('INTERNAL_ERROR', 'サーバーでエラーが起きました'), { status: 500 }),
      ),
    )
    const user = await openLogin()

    await submit(user)

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
    expect(screen.queryByText('サーバーでエラーが起きました')).toBeNull()
    expect(screen.getByLabelText('パスワード')).toHaveValue('password1')
  })

  it('つながらないときは、お知らせを出す', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.error()))
    const user = await openLogin()

    await submit(user)

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
  })

  it('空のまま送ると、欄の下に赤字を出して送らない', async () => {
    const user = await openLogin()

    await user.click(screen.getByRole('button', { name: 'ログイン' }))

    expect(screen.getByText('メールアドレスを入れてください')).toBeInTheDocument()
    expect(screen.getByText('パスワードを入れてください')).toBeInTheDocument()
    expect(screen.getByLabelText('メールアドレス')).toHaveFocus()
  })

  it('期限切れで移ってきたときは、上に案内を出す', async () => {
    await openLogin('/login?expired=1')

    expect(
      screen.getByText('ログインの期限が切れました。もう一度ログインしてください'),
    ).toBeInTheDocument()
  })

  it('新規登録のリンクにも、開こうとしていた画面（next）を引き継ぐ', async () => {
    await openLogin('/login?next=%2F')

    expect(screen.getByRole('link', { name: '新規登録' })).toHaveAttribute(
      'href',
      '/signup?next=%2F',
    )
  })
})

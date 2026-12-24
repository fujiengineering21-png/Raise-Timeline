import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail } from '../../test/fixtures'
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

/*
 * auth.js：S-01 新規登録画面・S-02 ログイン画面（機能定義書 01）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;

  /** 入力欄1つ分（ラベル・欄・赤字のエラー） */
  function field(opts) {
    const input = el('input', { id: 'f-' + opts.name, name: opts.name, type: opts.type || 'text',
      autocomplete: opts.autocomplete, inputmode: opts.inputmode, maxlength: opts.maxlength,
      'aria-describedby': 'e-' + opts.name });
    const error = el('p', { class: 'field-error', id: 'e-' + opts.name, role: 'alert' });
    const control = [opts.prefix ? el('span', { class: 'prefix', text: opts.prefix }) : null, input];
    if (opts.type === 'password') {
      control.push(el('button', { class: 'icon-btn eye', type: 'button', 'aria-label': 'パスワードを表示する',
        on: { click: function (e) {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          e.currentTarget.setAttribute('aria-label', show ? 'パスワードを隠す' : 'パスワードを表示する');
        } } }, [ui.icon('eye')]));
    }
    const node = el('div', { class: 'field' }, [
      el('label', { for: 'f-' + opts.name, text: opts.label }),
      el('div', { class: 'control' }, control),
      error
    ]);
    function setError(msg) {
      error.textContent = msg || '';
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }
    if (opts.check) {
      // 欄から離れたときに、その欄をチェックする（画面設計 3.2）
      input.addEventListener('blur', function () { if (input.value) setError(opts.check(input.value)); });
      input.addEventListener('input', function () { if (error.textContent) setError(opts.check(input.value)); });
    }
    return { el: node, input: input, setError: setError, check: opts.check };
  }

  function brand(sub) {
    return el('div', { class: 'auth-brand' }, [
      el('div', { class: 'logo', 'aria-hidden': 'true', text: 'R' }),
      el('h1', { text: 'Raise Timeline' }),
      sub ? el('p', { class: 'muted', text: sub }) : null
    ]);
  }

  // ---- S-01 新規登録画面 ----
  RT.screens.signup = function (main) {
    ui.setTitle('新規登録');
    const fields = {
      email: field({ name: 'email', label: 'メールアドレス', type: 'email', autocomplete: 'email',
        check: RT.valid.email }),
      password: field({ name: 'password', label: 'パスワード（8〜64字、英字と数字をふくむ）',
        type: 'password', autocomplete: 'new-password', check: RT.valid.password }),
      handle: field({ name: 'handle', label: 'ユーザーID（3〜15字、小文字の英字・数字・_）', prefix: '@',
        autocomplete: 'username', inputmode: 'latin', check: RT.valid.handle }),
      displayName: field({ name: 'displayName', label: '表示名（50字まで）', autocomplete: 'nickname',
        check: RT.valid.displayName })
    };
    const submit = el('button', { class: 'btn btn-dark btn-block', type: 'submit', text: '登録する' });
    const form = el('form', { class: 'auth-form', novalidate: true }, [
      fields.email.el, fields.password.el, fields.handle.el, fields.displayName.el, submit
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      let bad = null;
      Object.keys(fields).forEach(function (k) {
        const f = fields[k];
        const msg = f.check(f.input.value);
        f.setError(msg);
        if (msg && !bad) bad = f;
      });
      if (bad) { bad.input.focus(); return; }
      submit.disabled = true; // 二重登録を防ぐ
      submit.textContent = '登録しています…';
      RT.store.signup({
        email: fields.email.input.value, password: fields.password.input.value,
        handle: fields.handle.input.value, displayName: fields.displayName.input.value
      }).then(function () {
        ui.toast('登録しました。ようこそ！');
        location.hash = '#/';
      }, function (err) {
        submit.disabled = false;
        submit.textContent = '登録する';
        if (err.fields) {
          Object.keys(err.fields).forEach(function (k) { fields[k].setError(err.fields[k]); });
          return;
        }
        ui.toast('通信に失敗しました。時間をおいてもう一度お試しください');
      });
    });
    main.appendChild(el('section', { class: 'auth' }, [
      brand('いまの気持ちを、短い文で。'),
      el('h2', { text: 'アカウントを作る' }),
      form,
      el('p', { class: 'auth-switch' }, ['アカウントをお持ちの方は ',
        el('a', { href: '#/login', text: 'ログイン' })])
    ]));
    fields.email.input.focus();
  };

  // ---- S-02 ログイン画面 ----
  RT.screens.login = function (main, query) {
    ui.setTitle('ログイン');
    const email = field({ name: 'email', label: 'メールアドレス', type: 'email', autocomplete: 'email' });
    const password = field({ name: 'password', label: 'パスワード', type: 'password',
      autocomplete: 'current-password' });
    const formError = el('p', { class: 'form-error', role: 'alert' });
    const submit = el('button', { class: 'btn btn-dark btn-block', type: 'submit', text: 'ログイン' });
    const form = el('form', { class: 'auth-form', novalidate: true },
      [email.el, password.el, formError, submit]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      email.setError(email.input.value.trim() ? '' : 'メールアドレスを入力してください');
      password.setError(password.input.value ? '' : 'パスワードを入力してください');
      if (!email.input.value.trim() || !password.input.value) return;
      formError.textContent = '';
      submit.disabled = true;
      submit.textContent = 'ログインしています…';
      RT.store.login({ email: email.input.value, password: password.input.value }).then(function () {
        RT.router.goNext(query);
      }, function (err) {
        submit.disabled = false;
        submit.textContent = 'ログイン';
        if (err.status === 401 || err.status === 429 || err.status === 400) {
          formError.textContent = err.message;
          password.input.value = ''; // パスワードの欄だけ空にする
          password.input.focus();
          return;
        }
        ui.toast('通信に失敗しました。時間をおいてもう一度お試しください');
      });
    });
    const notice = query.get('expired') === '1'
      ? el('p', { class: 'notice', role: 'status',
        text: 'ログインの期限が切れました。もう一度ログインしてください' }) : null;
    main.appendChild(el('section', { class: 'auth' }, [
      brand(),
      notice,
      el('h2', { text: 'ログイン' }),
      form,
      el('p', { class: 'auth-switch' }, ['アカウントをお持ちでない方は ',
        el('a', { href: '#/signup', text: '新規登録' })]),
      el('p', { class: 'mock-hint' }, ['モックの見本：', el('code', { text: 'taro@example.com' }),
        ' ／ ', el('code', { text: RT.CONST.SEED_PASSWORD })])
    ]));
    email.input.focus();
  };
})();

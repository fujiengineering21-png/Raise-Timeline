/*
 * app.js：左と下のメニュー、S-11 見つからない画面、モック用パネル、起動
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

RT.app = (function () {
  const ui = RT.ui;
  const el = ui.el;
  let composeHandler = null;   // タイムラインの入力欄へ移る関数（タイムラインを出している間だけ）
  let composeWanted = false;   // 別の画面で「投稿する」を押したとき、タイムラインを開いたら入力欄へ

  function requestCompose() {
    if (composeHandler) { window.scrollTo(0, 0); composeHandler(); return; }
    composeWanted = true;
    location.hash = '#/';
  }

  function navItem(href, iconName, label, on) {
    return el('a', { class: 'nav-item' + (on ? ' on' : ''), href: href, 'aria-current': on ? 'page' : null,
      'aria-label': label }, [ui.icon(iconName), el('span', { class: 'nav-label', text: label })]);
  }

  /** 左のメニュー（PC）と下のメニュー（スマホ幅）。同じ部品を CSS で並べ替える */
  function renderNav(path) {
    composeHandler = null;
    const nav = document.getElementById('nav');
    const fab = document.getElementById('fab');
    const me = RT.store.me();
    if (!me) { nav.replaceChildren(); fab.hidden = true; return; }
    const myPage = '#/users/' + me.handle;
    const onProfile = path === '/users/' + me.handle || path === '/settings/profile';
    nav.replaceChildren(
      el('a', { class: 'brand', href: '#/', 'aria-label': 'Raise Timeline（ホーム）' }, [
        el('span', { class: 'logo', 'aria-hidden': 'true', text: 'R' }),
        el('span', { class: 'nav-label', text: 'Raise Timeline' })
      ]),
      navItem('#/', 'home', 'ホーム', path === '/'),
      navItem('#/search', 'search', '検索', path === '/search'),
      navItem(myPage, 'user', 'プロフィール', onProfile),
      el('button', { class: 'btn btn-primary nav-compose', type: 'button', 'aria-label': '投稿する',
        on: { click: requestCompose } }, [ui.icon('pen'), el('span', { class: 'nav-label', text: '投稿する' })]),
      el('div', { class: 'nav-me' }, [
        el('a', { class: 'nav-me-link', href: myPage }, [
          ui.avatar(me, 'sm'),
          el('span', { class: 'nav-me-text nav-label' }, [
            el('span', { class: 'name', text: me.displayName }),
            el('span', { class: 'handle', text: '@' + me.handle })
          ])
        ]),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'ログアウト', title: 'ログアウト',
          on: { click: logout } }, [ui.icon('logout')])
      ])
    );
    fab.hidden = false;
  }

  function logout() {
    ui.confirm({ message: 'ログアウトしますか？', okLabel: 'ログアウト' }).then(function (ok) {
      if (!ok) return;
      RT.store.logout();
      RT.router.setLeaveGuard(null);
      location.hash = '#/login';
    });
  }

  /** 見つからないときの中身（S-11 と、いない人・消えた投稿で共通） */
  function notFoundView(message, withSearch) {
    return el('div', { class: 'not-found' }, [
      el('p', { class: 'not-found-title', text: message }),
      el('div', { class: 'not-found-links' }, [
        withSearch ? el('a', { class: 'btn btn-outline', href: '#/search', text: 'ユーザーを探す' }) : null,
        el('a', { class: 'btn btn-dark', href: '#/', text: 'ホームへ戻る' })
      ])
    ]);
  }

  RT.screens.notFound = function (main) {
    ui.setTitle('見つかりません');
    main.appendChild(notFoundView('このページは見つかりません'));
  };

  // ---- モック用パネル（本物のアプリにはない、確かめるための道具） ----
  function buildPanel() {
    const root = document.getElementById('mock-panel');
    const toggle = el('button', { class: 'mock-toggle', type: 'button', 'aria-expanded': 'false',
      'aria-controls': 'mock-body', title: 'モック用パネル', text: '🛠' });
    const body = el('div', { class: 'mock-body', id: 'mock-body', hidden: true });
    toggle.addEventListener('click', function () {
      body.hidden = !body.hidden;
      toggle.setAttribute('aria-expanded', String(!body.hidden));
      if (!body.hidden) paint();
    });
    root.replaceChildren(toggle, body);

    function section(title, children) {
      return el('div', { class: 'mock-section' }, [el('div', { class: 'mock-title', text: title })].concat(children));
    }

    function paint() {
      const state = RT.store.mock.get();
      const me = RT.store.me();
      const select = el('select', { 'aria-label': 'ログインするユーザー' });
      select.appendChild(el('option', { value: '', text: '（ログアウトした状態）' }));
      RT.store.mock.users().forEach(function (u) {
        const opt = el('option', { value: String(u.id), text: u.displayName + '（@' + u.handle + '）' });
        if (me && me.id === u.id) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener('change', function () {
        RT.store.mock.switchUser(select.value ? Number(select.value) : null);
        RT.router.setLeaveGuard(null);
        ui.toast(select.value ? 'ユーザーを切り替えました' : 'ログアウトしました');
        if (location.hash.indexOf('#/login') === 0 || location.hash.indexOf('#/signup') === 0) location.hash = '#/';
        else RT.router.render();
        paint();
      });

      const views = [['normal', '通常'], ['loading', '読み込み中'], ['error', '読み込みに失敗']];
      const viewBox = el('div', { class: 'mock-radios', role: 'radiogroup', 'aria-label': '画面の状態' });
      views.forEach(function (v) {
        const input = el('input', { type: 'radio', name: 'mock-view', value: v[0] });
        input.checked = state.viewState === v[0];
        input.addEventListener('change', function () {
          RT.store.mock.set('viewState', v[0]);
          RT.router.render();
        });
        viewBox.appendChild(el('label', {}, [input, ' ' + v[1]]));
      });

      const fail = el('input', { type: 'checkbox' });
      fail.checked = !!state.failSave;
      fail.addEventListener('change', function () { RT.store.mock.set('failSave', fail.checked); });

      body.replaceChildren(
        el('div', { class: 'mock-head' }, [
          el('strong', { text: 'モック用パネル' }),
          el('span', { class: 'muted small', text: '本物のアプリにはない道具です' })
        ]),
        section('ユーザーの切り替え', [select]),
        section('画面の状態（読み込み）', [viewBox]),
        section('保存', [el('label', {}, [fail, ' 保存を失敗させる（いいね・投稿など）'])]),
        section('ほかの操作', [
          el('button', { class: 'btn btn-outline small', type: 'button', text: '他の人の新しい投稿を1件足す',
            on: { click: function () {
              if (!RT.store.me()) { ui.toast('先にログインしてください'); return; }
              const u = RT.store.mock.addOthersPost();
              ui.toast('@' + u.handle + ' さんの投稿を足しました。開き直すと出ます');
            } } }),
          el('button', { class: 'btn btn-outline small', type: 'button', text: 'ログインの期限を切らす',
            on: { click: function () {
              RT.store.mock.expireSession();
              ui.toast('期限を切らしました。次の操作でログイン画面へ移ります');
              paint();
            } } }),
          el('button', { class: 'btn btn-danger small', type: 'button', text: '見本データに戻す',
            on: { click: function () {
              ui.confirm({ message: '登録・投稿・いいねなどを、最初の見本データに戻しますか？', okLabel: '戻す', danger: true })
                .then(function (ok) {
                  if (!ok) return;
                  RT.store.mock.reset();
                  localStorage.removeItem(RT.CONST.TAB_KEY);
                  RT.router.setLeaveGuard(null);
                  ui.toast('見本データに戻しました');
                  const target = RT.store.me() ? '#/' : '#/login';
                  if (location.hash === target) RT.router.render(); else location.hash = target;
                  paint();
                });
            } } })
        ]),
        el('p', { class: 'muted small', text: '見本のログイン：taro@example.com / password1（全員 password1）' })
      );
    }
  }

  function boot() {
    try {
      RT.store.init();
    } catch (e) {
      document.getElementById('main').textContent = 'データを読み込めませんでした。' + (e.message || '');
      return;
    }
    document.getElementById('fab').addEventListener('click', requestCompose);
    buildPanel();
    RT.router.start();
  }

  document.addEventListener('DOMContentLoaded', boot);

  return {
    renderNav: renderNav,
    notFoundView: notFoundView,
    onComposeRequest: function (fn) { composeHandler = fn; },
    consumeComposeFocus: function () { const w = composeWanted; composeWanted = false; return w; }
  };
})();

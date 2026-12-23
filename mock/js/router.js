/*
 * router.js：住所（#/...）と画面の対応
 * - ファイルのまま開いても画面を切り替えられるように、# のあとで住所を表す
 * - ログインしていないときはログイン画面へ。ログイン後は元の画面へ戻す（R-107）
 * - ログイン中に新規登録・ログイン画面を開いたら、タイムラインへ（R-108）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

RT.router = (function () {
  const PUBLIC = ['/signup', '/login'];
  let leaveGuard = null; // 編集中の画面が「離れてよいか」を答える関数
  let current = location.hash;
  let ignoreNext = false;

  function parse(hash) {
    const raw = (hash || '').replace(/^#/, '') || '/';
    const q = raw.indexOf('?');
    const path = (q >= 0 ? raw.slice(0, q) : raw).replace(/\/+$/, '') || '/';
    const query = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : '');
    return { path: path, parts: path.split('/').filter(Boolean), query: query };
  }

  /** 住所から、出す画面と引数を決める */
  function match(r) {
    const p = r.parts;
    if (r.path === '/') return ['timeline'];
    if (r.path === '/signup') return ['signup'];
    if (r.path === '/login') return ['login'];
    if (r.path === '/settings/profile') return ['profileEdit'];
    if (r.path === '/search') return ['search', r.query.get('q') || ''];
    if (p[0] === 'posts' && p.length === 2 && /^\d+$/.test(p[1])) {
      return ['postDetail', Number(p[1]), r.query.get('focus') === 'comment'];
    }
    if (p[0] === 'users' && p.length === 2) return ['profile', p[1]];
    if (p[0] === 'users' && p.length === 3 && (p[2] === 'following' || p[2] === 'followers')) {
      return ['followList', p[1], p[2]];
    }
    return ['notFound'];
  }

  function render() {
    const r = parse(location.hash);
    const me = RT.store.me();
    const isPublic = PUBLIC.indexOf(r.path) >= 0;
    if (!me && !isPublic) {
      const next = encodeURIComponent(location.hash || '#/');
      location.replace('#/login?next=' + next);
      return;
    }
    if (me && isPublic) {
      location.replace('#/');
      return;
    }
    leaveGuard = null;
    current = location.hash;
    document.body.classList.toggle('auth-page', isPublic);
    RT.app.renderNav(r.path);
    const m = match(r);
    const main = document.getElementById('main');
    main.replaceChildren();
    window.scrollTo(0, 0);
    RT.screens[m[0]].apply(null, [main, r.query].concat(m.slice(1)));
  }

  function onHashChange() {
    if (ignoreNext) { ignoreNext = false; return; }
    if (leaveGuard && leaveGuard()) {
      const target = location.hash;
      ignoreNext = true;
      location.hash = current; // いったん元の住所に戻してから聞く
      RT.ui.confirm({ message: '変更を捨てますか？', okLabel: '捨てる', danger: true }).then(function (ok) {
        if (!ok) return;
        leaveGuard = null;
        location.hash = target;
      });
      return;
    }
    render();
  }

  /** ログイン画面へ。expired：ログインの期限が切れたことを知らせる */
  function toLogin(expired) {
    const here = location.hash && !/^#\/(login|signup)/.test(location.hash) ? location.hash : '#/';
    RT.store.logout();
    leaveGuard = null;
    location.hash = '#/login?next=' + encodeURIComponent(here) + (expired ? '&expired=1' : '');
  }

  /** ログイン後などに、next の住所（なければタイムライン）へ */
  function goNext(query) {
    const next = query.get('next');
    location.hash = next && next.indexOf('#/') === 0 ? next : '#/';
  }

  return {
    start: function () {
      window.addEventListener('hashchange', onHashChange);
      render();
    },
    render: render,
    toLogin: toLogin,
    goNext: goNext,
    setLeaveGuard: function (fn) { leaveGuard = fn; }
  };
})();

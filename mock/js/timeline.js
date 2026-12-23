/*
 * timeline.js：S-03 タイムライン画面（機能定義書 02・03）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;
  const parts = RT.parts;

  /** 最後に見ていたタブ（R-203）。初めてのときは「すべて」 */
  function savedTab() {
    return localStorage.getItem(RT.CONST.TAB_KEY) === 'following' ? 'following' : 'all';
  }

  RT.screens.timeline = function (main) {
    ui.setTitle('ホーム');
    const me = RT.store.me();
    let tab = savedTab();
    let list = null;

    const tabs = el('div', { class: 'tabs', role: 'tablist' });
    const listBox = el('div');

    function tabButton(key, label) {
      return el('button', { class: 'tab', type: 'button', role: 'tab', dataset: { key: key }, text: label,
        on: { click: function () {
          // 同じタブを押し直しても、最新を読む（R-207）
          tab = key;
          localStorage.setItem(RT.CONST.TAB_KEY, key);
          paintTabs();
          loadList();
          window.scrollTo(0, 0);
        } } });
    }
    tabs.appendChild(tabButton('all', 'すべて'));
    tabs.appendChild(tabButton('following', 'フォロー中'));

    function paintTabs() {
      tabs.querySelectorAll('.tab').forEach(function (b) {
        const on = b.dataset.key === tab;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
    }

    function emptyMessage() {
      if (tab === 'all') return el('p', { text: 'まだ投稿がありません。最初の投稿をしてみましょう' });
      return el('div', {}, [
        el('p', { text: 'フォローした人の投稿がここに出ます' }),
        el('a', { class: 'btn btn-outline', href: '#/search', text: 'ユーザーを探す' })
      ]);
    }

    function loadList() {
      const current = tab;
      list = parts.infiniteList({
        load: function (cursor) { return RT.store.timeline(current, cursor); },
        render: function (p) { return parts.postCard(p).el; },
        keyOf: function (p) { return p.id; },
        empty: emptyMessage,
        endText: 'これ以上の投稿はありません',
        errorFirst: '投稿を読み込めませんでした',
        errorNext: '続きを読み込めませんでした'
      });
      listBox.replaceChildren(list.el);
    }

    // 投稿の入力欄（R-301）。投稿したら、いちばん上に出す（R-306）
    const composer = parts.composer({
      kind: 'post', user: me, withImage: true, placeholder: 'いまどうしてる？', buttonLabel: '投稿する',
      failText: '投稿できませんでした。もう一度お試しください',
      onSubmit: function (body, image) {
        return RT.store.createPost({ body: body, image: image }).then(function (post) {
          list.prepend(post);
          ui.toast('投稿しました');
        });
      }
    });

    main.appendChild(el('header', { class: 'page-head sticky' }, [
      el('h1', { class: 'page-title', text: 'ホーム' }), tabs
    ]));
    main.appendChild(el('div', { id: 'compose' }, [composer.el]));
    main.appendChild(listBox);
    paintTabs();
    loadList();

    // 左のメニューの「投稿する」から来たとき
    if (RT.app.consumeComposeFocus()) composer.focus();
    RT.app.onComposeRequest(function () { composer.focus(); });
  };
})();

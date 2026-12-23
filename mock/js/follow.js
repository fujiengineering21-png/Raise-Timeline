/*
 * follow.js：S-09 フォロー・フォロワー一覧画面（機能定義書 07 の R-709）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;
  const parts = RT.parts;

  /** kind：'following'（その人がフォロー中の人）か 'followers'（その人のフォロワー） */
  RT.screens.followList = function (main, query, handle, kind) {
    ui.setTitle(kind === 'following' ? 'フォロー中' : 'フォロワー');
    const head = parts.backHeader('@' + handle);
    const base = '#/users/' + handle;
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, [
      el('a', { class: 'tab' + (kind === 'following' ? ' on' : ''), role: 'tab', href: base + '/following',
        'aria-selected': String(kind === 'following'), text: 'フォロー中' }),
      el('a', { class: 'tab' + (kind === 'followers' ? ' on' : ''), role: 'tab', href: base + '/followers',
        'aria-selected': String(kind === 'followers'), text: 'フォロワー' })
    ]);
    head.appendChild(tabs);
    main.appendChild(head);
    const box = el('div');
    main.appendChild(box);

    // 名前を上に出すため、その人の情報を先に読む（いない人なら S-11 の形で知らせる）
    RT.store.getUser(handle).then(function (info) {
      head.querySelector('.page-title').textContent = info.user.displayName;
      head.querySelector('.page-title').parentNode.appendChild(
        el('div', { class: 'page-sub', text: '@' + info.user.handle }));
      const list = parts.infiniteList({
        load: function (cursor) { return RT.store.followList(handle, kind, cursor); },
        render: function (row) { return parts.userRow(row); },
        keyOf: function (row) { return row.user.id; },
        empty: function () {
          if (kind === 'followers') return el('p', { text: 'まだフォロワーはいません' });
          return el('div', {}, [
            el('p', { text: 'まだだれもフォローしていません' }),
            el('a', { class: 'btn btn-outline', href: '#/search', text: 'ユーザーを探す' })
          ]);
        },
        endText: '',
        errorFirst: '一覧を読み込めませんでした',
        errorNext: '続きを読み込めませんでした'
      });
      box.appendChild(list.el);
    }, function (err) {
      if (err.status === 401) { ui.handleError(err); return; }
      if (err.status === 404) {
        tabs.remove();
        box.appendChild(RT.app.notFoundView('このユーザーは見つかりません', true));
        return;
      }
      box.appendChild(el('div', { class: 'list-error' }, [
        el('p', { text: '一覧を読み込めませんでした' }),
        el('button', { class: 'btn btn-outline', type: 'button', text: 'もう一度読み込む',
          on: { click: function () { RT.router.render(); } } })
      ]));
    });
  };
})();

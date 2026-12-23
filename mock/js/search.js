/*
 * search.js：S-10 ユーザー検索画面（機能定義書 08）
 * - Enter か虫めがねのボタンで探す。入力しながら自動では探さない（R-803）
 * - 言葉は住所（#/search?q=）に入れる（R-808）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;
  const parts = RT.parts;

  RT.screens.search = function (main, query, q) {
    ui.setTitle(q ? '「' + q + '」の検索結果' : '検索');
    const input = el('input', { class: 'search-input', type: 'search', placeholder: 'ユーザーを検索',
      'aria-label': 'ユーザーを検索', enterkeyhint: 'search', 'aria-describedby': 'e-search' });
    input.value = q;
    const error = el('p', { class: 'field-error', id: 'e-search', role: 'alert' });
    const result = el('div');

    function go() {
      const err = RT.valid.search(input.value);
      error.textContent = err || '';
      if (err) return;
      const word = input.value.trim();
      const target = word ? '#/search?q=' + encodeURIComponent(word) : '#/search';
      // 同じ言葉でもう一度押したときも、探し直す
      if (location.hash === target) RT.router.render(); else location.hash = target;
    }

    const form = el('form', { class: 'search-form', role: 'search',
      on: { submit: function (e) { e.preventDefault(); go(); } } }, [
      el('span', { class: 'search-box' }, [
        el('button', { class: 'icon-btn', type: 'submit', 'aria-label': '検索する' }, [ui.icon('search')]),
        input
      ])
    ]);
    main.appendChild(el('header', { class: 'page-head sticky' }, [form, error]));
    main.appendChild(result);

    const word = RT.text.normalizeSearch(q);
    if (!word) {
      result.appendChild(el('div', { class: 'empty' }, [el('p', { text: 'ユーザーIDか名前を入れて検索してください' })]));
      if (!q) input.focus();
      return;
    }
    const tooLong = RT.valid.search(q);
    if (tooLong) { error.textContent = tooLong; return; }

    const list = parts.infiniteList({
      load: function (offset) { return RT.store.searchUsers(q, offset); },
      render: function (row) { return parts.userRow(row); },
      keyOf: function (row) { return row.user.id; },
      empty: function () { return el('p', { text: '『' + word + '』に一致するユーザーは見つかりませんでした' }); },
      endText: '',
      errorFirst: '検索できませんでした。もう一度お試しください',
      errorNext: '続きを読み込めませんでした',
      retryLabel: 'もう一度検索する'
    });
    result.appendChild(list.el);
  };
})();

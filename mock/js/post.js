/*
 * post.js：S-04 投稿詳細画面、S-05 投稿編集モーダル、コメント（機能定義書 03・05）
 * - S-06 削除確認ダイアログは ui.confirm を使う
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;
  const parts = RT.parts;

  /** 上の帯：「←」戻るボタンと画面の名前 */
  function backHeader(title, sub) {
    return el('header', { class: 'page-head sticky back-head' }, [
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る',
        on: { click: function () {
          if (history.length > 1) history.back(); else location.hash = '#/';
        } } }, [ui.icon('back')]),
      el('div', {}, [
        el('h1', { class: 'page-title', text: title }),
        sub ? el('div', { class: 'page-sub', text: sub }) : null
      ])
    ]);
  }
  RT.parts.backHeader = backHeader;

  // ---- S-05 投稿編集モーダル（R-307〜R-309） ----
  RT.postEdit = {
    /** 保存したら新しい投稿を、やめたら null を返す */
    open: function (post) {
      return new Promise(function (resolve) {
        let comp = null;
        const m = ui.modal({ label: '投稿を編集', className: 'edit-modal',
          onRequestClose: function (close) {
            if (!comp || !comp.isDirty()) { close(); resolve(null); return; }
            ui.confirm({ message: '変更を捨てますか？', okLabel: '捨てる', danger: true }).then(function (ok) {
              if (ok) { close(); resolve(null); }
            });
          } });
        comp = parts.composer({
          kind: 'edit', withImage: true, placeholder: '本文', buttonLabel: '保存',
          initialBody: post.body, initialImage: post.image, requireChange: true,
          failText: '保存できませんでした。もう一度お試しください',
          onSubmit: function (body, image) {
            return RT.store.updatePost(post.id, { body: body, image: image }).then(function (updated) {
              m.close();
              ui.toast('投稿を編集しました');
              resolve(updated);
            }, function (err) {
              if (err.status === 404) { m.close(); ui.toast(err.message); resolve(null); return; }
              throw err;
            });
          }
        });
        const cancel = el('button', { class: 'btn btn-outline', type: 'button', text: 'キャンセル',
          on: { click: function () { m.requestClose(); } } });
        const bar = comp.el.querySelector('.composer-bar');
        bar.insertBefore(cancel, bar.lastChild);
        m.box.appendChild(el('div', { class: 'modal-head' }, [
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '閉じる',
            on: { click: function () { m.requestClose(); } } }, [ui.icon('close')]),
          el('h2', { class: 'modal-title', text: '投稿を編集' })
        ]));
        m.box.appendChild(comp.el);
        comp.focus();
      });
    }
  };

  // ---- コメント1件（R-505） ----
  function commentItem(c, onDeleted) {
    const a = c.author;
    const node = el('article', { class: 'comment', dataset: { id: String(c.id) } }, [
      parts.profileLink(a, 'avatar-link', [ui.avatar(a, 'md')]),
      el('div', { class: 'post-main' }, [
        el('div', { class: 'post-head' }, [
          parts.profileLink(a, 'name', [document.createTextNode(a.displayName)]),
          el('span', { class: 'handle', text: '@' + a.handle }),
          el('span', { class: 'dot', text: '·' }),
          ui.timeEl(c.createdAt),
          c.mine ? commentMenu() : null
        ]),
        el('div', { class: 'post-body' }, [ui.richText(c.body)])
      ])
    ]);

    function commentMenu() {
      const menu = el('div', { class: 'menu', role: 'menu', hidden: true });
      menu.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'danger', text: '削除',
        on: { click: function (e) { e.stopPropagation(); menu.hidden = true; remove(); } } }));
      const btn = el('button', { class: 'icon-btn more', type: 'button', 'aria-label': 'メニュー',
        'aria-haspopup': 'true', on: { click: function (e) {
          e.stopPropagation();
          menu.hidden = !menu.hidden;
          if (!menu.hidden) {
            menu.querySelector('button').focus();
            setTimeout(function () {
              document.addEventListener('click', function () { menu.hidden = true; }, { once: true });
            });
          }
        } } }, [ui.icon('more')]);
      return el('div', { class: 'more-wrap' }, [btn, menu]);
    }

    function remove() {
      ui.confirm({ message: 'このコメントを削除しますか？元に戻せません', okLabel: '削除する', danger: true })
        .then(function (ok) {
          if (!ok) return;
          RT.store.deleteComment(c.id).then(function (res) {
            node.remove();
            ui.toast('コメントを削除しました');
            onDeleted(res.commentCount);
          }, function (err) {
            if (err.status === 404) { node.remove(); ui.toast(err.message); return; }
            ui.handleError(err, '削除できませんでした。もう一度お試しください');
          });
        });
    }
    return node;
  }

  // ---- S-04 投稿詳細画面 ----
  RT.screens.postDetail = function (main, query, id, focusComment) {
    ui.setTitle('投稿');
    main.appendChild(backHeader('投稿'));
    const body = el('div', {}, [el('div', { class: 'skeletons', 'aria-label': '読み込み中' },
      [el('div', { class: 'skeleton tall' })])]);
    main.appendChild(body);

    RT.store.getPost(id).then(function (post) {
      body.replaceChildren();
      buildDetail(body, post, focusComment);
    }, function (err) {
      if (err.status === 401) { ui.handleError(err); return; }
      if (err.status === 404) {
        body.replaceChildren(RT.app.notFoundView(err.message));
        return;
      }
      body.replaceChildren(el('div', { class: 'list-error' }, [
        el('p', { text: '投稿を読み込めませんでした' }),
        el('button', { class: 'btn btn-outline', type: 'button', text: 'もう一度読み込む',
          on: { click: function () { RT.router.render(); } } })
      ]));
    });
  };

  function buildDetail(box, post, focusComment) {
    const card = parts.postCard(post, { detail: true,
      onRemoved: function () { location.hash = '#/'; } });

    function setCount(n) {
      const num = card.el.querySelector('.action.comment .action-count');
      if (num) num.textContent = ui.count(n);
    }

    const list = parts.infiniteList({
      load: function (cursor) { return RT.store.comments(post.id, cursor); },
      render: function (c) { return commentItem(c, setCount); },
      keyOf: function (c) { return c.id; },
      empty: function () { return el('p', { text: 'まだコメントはありません。最初のコメントを書いてみましょう' }); },
      errorFirst: 'コメントを読み込めませんでした',
      errorNext: '続きを読み込めませんでした'
    });

    const comp = parts.composer({
      kind: 'comment', user: RT.store.me(), placeholder: '返信を書く', buttonLabel: '返信する',
      failText: 'コメントできませんでした。もう一度お試しください',
      onSubmit: function (text) {
        return RT.store.addComment(post.id, text).then(function (res) {
          setCount(res.commentCount);
          // 一覧を最後まで読んでいれば、いちばん下に足す（R-506）。途中なら、下まで読むと出る
          if (list.isDone()) list.append(res.comment);
          ui.toast('コメントしました');
        });
      }
    });

    box.appendChild(card.el);
    box.appendChild(el('div', { class: 'comment-compose' }, [comp.el]));
    box.appendChild(el('h2', { class: 'section-title', text: 'コメント' }));
    box.appendChild(list.el);
    if (focusComment) comp.focus();
  }
})();

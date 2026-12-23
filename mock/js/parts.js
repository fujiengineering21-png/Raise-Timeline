/*
 * parts.js：いくつもの画面で使う部品
 * - 投稿（3.1 の投稿の部品）、いいね、フォローのボタン、ユーザーの行
 * - 無限スクロールの一覧、投稿・コメントの入力欄
 */
window.RT = window.RT || {};

RT.parts = (function () {
  const ui = RT.ui;
  const el = ui.el;
  const C = RT.CONST;

  function profileLink(user, className, children) {
    return el('a', { class: className, href: '#/users/' + user.handle,
      on: { click: function (e) { e.stopPropagation(); } } }, children);
  }

  // ---- いいね（04）：押したらすぐ見た目を変え、失敗したら戻す（R-405） ----
  function likeButton(post) {
    let confirmed = { liked: post.liked, count: post.likeCount };
    let local = Object.assign({}, confirmed);
    let ticket = 0;
    const iconBox = el('span');
    const num = el('span', { class: 'action-count' });
    const btn = el('button', { class: 'action like', type: 'button' }, [iconBox, num]);
    function paint() {
      iconBox.replaceChildren(ui.icon(local.liked ? 'heart' : 'heartLine'));
      num.textContent = ui.count(local.count);
      btn.classList.toggle('on', local.liked);
      btn.setAttribute('aria-pressed', String(local.liked));
      btn.setAttribute('aria-label', 'いいね ' + local.count + '件');
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      local = { liked: !local.liked, count: local.count + (local.liked ? -1 : 1) };
      paint();
      ticket += 1;
      const mine = ticket;
      (local.liked ? RT.store.like(post.id) : RT.store.unlike(post.id)).then(function (res) {
        confirmed = { liked: res.liked, count: res.likeCount };
        if (mine === ticket) { local = Object.assign({}, confirmed); paint(); }
      }, function (err) {
        if (mine !== ticket) return;
        local = Object.assign({}, confirmed);
        paint();
        ui.handleError(err, 'いいねできませんでした。もう一度お試しください');
      });
    });
    paint();
    return btn;
  }

  // ---- フォローのボタン（07）：R-701・R-706 ----
  function followButton(handle, following, onCount) {
    let confirmed = following;
    let local = following;
    let ticket = 0;
    const btn = el('button', { class: 'btn follow-btn', type: 'button' });
    function paint(hover) {
      btn.classList.toggle('btn-dark', !local);
      btn.classList.toggle('btn-outline', local);
      btn.classList.toggle('danger-hover', local && !!hover);
      btn.textContent = !local ? 'フォローする' : (hover ? 'フォローをやめる' : 'フォロー中');
      btn.setAttribute('aria-pressed', String(local));
    }
    btn.addEventListener('mouseenter', function () { paint(true); });
    btn.addEventListener('mouseleave', function () { paint(false); });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      local = !local;
      paint(false);
      if (onCount) onCount(local ? 1 : -1);
      ticket += 1;
      const mine = ticket;
      (local ? RT.store.follow(handle) : RT.store.unfollow(handle)).then(function (res) {
        confirmed = res.following;
      }, function (err) {
        if (mine !== ticket) return;
        if (onCount && local !== confirmed) onCount(confirmed ? 1 : -1);
        local = confirmed;
        paint(false);
        ui.handleError(err, 'フォローできませんでした。もう一度お試しください');
      });
    });
    paint(false);
    return btn;
  }

  // ---- ユーザーの行（S-09・S-10） ----
  function userRow(row) {
    const u = row.user;
    const firstLine = (u.bio || '').split('\n')[0];
    const node = el('div', { class: 'user-row', role: 'link', tabindex: '0',
      on: {
        click: function () { location.hash = '#/users/' + u.handle; },
        keydown: function (e) { if (e.key === 'Enter') location.hash = '#/users/' + u.handle; }
      } }, [
      profileLink(u, 'avatar-link', [ui.avatar(u, 'md')]),
      el('div', { class: 'user-row-main' }, [
        el('div', { class: 'name-line' }, [
          profileLink(u, 'name', [document.createTextNode(u.displayName)]),
          el('span', { class: 'handle', text: '@' + u.handle })
        ]),
        firstLine ? el('div', { class: 'bio-line', text: firstLine }) : null
      ]),
      row.isMe ? null : followButton(u.handle, row.isFollowing)
    ]);
    return node;
  }

  // ---- 投稿（3.1 の投稿の部品） ----
  /** opts.detail：詳細画面で大きく出す。opts.onRemoved(id)：削除されたとき */
  function postCard(post, opts) {
    const o = opts || {};
    let node = build(post);

    function build(p) {
      const a = p.author;
      const head = el('div', { class: 'post-head' }, [
        profileLink(a, 'name', [document.createTextNode(a.displayName)]),
        el('span', { class: 'handle', text: '@' + a.handle }),
        o.detail ? null : el('span', { class: 'dot', text: '·' }),
        o.detail ? null : ui.timeEl(p.createdAt),
        p.editedAt ? el('span', { class: 'edited', text: '編集済み' }) : null,
        p.mine ? moreMenu(p) : null
      ]);
      const body = el('div', { class: 'post-body' }, [ui.richText(p.body)]);
      const image = p.image ? el('img', { class: 'post-image', src: p.image,
        alt: a.displayName + 'さんの投稿画像', loading: 'lazy',
        on: { click: function (e) { e.stopPropagation(); ui.showImage(p.image); } } }) : null;
      const actions = el('div', { class: 'post-actions' }, [
        el('a', { class: 'action comment', href: '#/posts/' + p.id + '?focus=comment',
          'aria-label': 'コメント ' + p.commentCount + '件',
          on: { click: function (e) { e.stopPropagation(); } } },
          [ui.icon('comment'), el('span', { class: 'action-count', text: ui.count(p.commentCount) })]),
        likeButton(p)
      ]);
      return el('article', { class: 'post' + (o.detail ? ' post-detail' : ''), dataset: { id: String(p.id) },
        on: { click: function (e) {
          if (o.detail || e.target.closest('button, a, .menu')) return;
          location.hash = '#/posts/' + p.id;
        } } }, [
        profileLink(a, 'avatar-link', [ui.avatar(a, 'md')]),
        el('div', { class: 'post-main' }, [head, body, image,
          o.detail ? el('div', { class: 'post-time-full' }, [ui.timeEl(p.createdAt, true)]) : null,
          actions])
      ]);
    }

    function replace(p) {
      const fresh = build(p);
      node.replaceWith(fresh);
      node = fresh;
      if (o.onChanged) o.onChanged(p);
    }

    function moreMenu(p) {
      const menu = el('div', { class: 'menu', role: 'menu', hidden: true });
      const btn = el('button', { class: 'icon-btn more', type: 'button', 'aria-label': 'メニュー',
        'aria-haspopup': 'true', on: { click: function (e) {
          e.stopPropagation();
          menu.hidden = !menu.hidden;
          if (!menu.hidden) {
            menu.querySelector('button').focus();
            setTimeout(function () {
              document.addEventListener('click', function off() { menu.hidden = true; }, { once: true });
            });
          }
        } } }, [ui.icon('more')]);
      menu.appendChild(el('button', { type: 'button', role: 'menuitem', text: '編集',
        on: { click: function (e) {
          e.stopPropagation(); menu.hidden = true;
          RT.postEdit.open(p).then(function (updated) { if (updated) replace(updated); });
        } } }));
      menu.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'danger', text: '削除',
        on: { click: function (e) {
          e.stopPropagation(); menu.hidden = true;
          removePost(p);
        } } }));
      return el('div', { class: 'more-wrap' }, [btn, menu]);
    }

    function removePost(p) {
      ui.confirm({ message: 'この投稿を削除しますか？元に戻せません', okLabel: '削除する', danger: true })
        .then(function (ok) {
          if (!ok) return;
          RT.store.deletePost(p.id).then(function () {
            node.remove();
            ui.toast('投稿を削除しました');
            if (o.onRemoved) o.onRemoved(p.id);
          }, function (err) {
            if (err.status === 404) { node.remove(); ui.toast(err.message); return; }
            ui.handleError(err, '削除できませんでした。もう一度お試しください');
          });
        });
    }

    return { get el() { return node; }, replace: replace };
  }

  // ---- 無限スクロールの一覧（R-205・R-206） ----
  /**
   * opts.load(cursor) → Promise<{items, nextCursor}>
   * opts.render(item) → 要素、opts.keyOf(item) → 同じものを2回出さないための ID
   * opts.empty() → 空のときの要素、opts.endText：最後まで読んだときの文
   */
  function infiniteList(opts) {
    const list = el('div', { class: 'list' });
    const foot = el('div', { class: 'list-foot' });
    const wrap = el('div', { class: 'list-wrap' }, [list, foot]);
    let cursor = null;
    let done = false;
    let busy = false;
    let generation = 0;
    const seen = new Set();

    const observer = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) loadMore();
    }, { rootMargin: '300px' });

    function skeleton() {
      const box = el('div', { class: 'skeletons', 'aria-label': '読み込み中' });
      for (let i = 0; i < 3; i += 1) box.appendChild(el('div', { class: 'skeleton' }));
      return box;
    }

    function add(item, atTop) {
      const key = opts.keyOf(item);
      if (seen.has(key)) return;
      seen.add(key);
      const node = opts.render(item);
      if (atTop) list.prepend(node); else list.appendChild(node);
      const empty = list.querySelector('.empty');
      if (empty) empty.remove();
    }

    function loadMore() {
      if (busy || done) return;
      busy = true;
      const first = seen.size === 0 && !list.querySelector('.empty');
      const gen = generation;
      foot.replaceChildren(first ? skeleton() : el('div', { class: 'spinner', 'aria-label': '読み込み中' }));
      opts.load(cursor).then(function (res) {
        if (gen !== generation) return;
        busy = false;
        res.items.forEach(function (item) { add(item, false); });
        cursor = res.nextCursor;
        done = cursor === null;
        foot.replaceChildren();
        if (done && seen.size === 0 && opts.empty) list.appendChild(el('div', { class: 'empty' }, [opts.empty()]));
        if (done && seen.size > 0 && opts.endText) foot.appendChild(el('p', { class: 'end', text: opts.endText }));
        if (!done) { observer.unobserve(foot); observer.observe(foot); }
      }, function (err) {
        if (gen !== generation) return;
        busy = false;
        if (err.status === 401) { ui.handleError(err); return; }
        const text = first ? opts.errorFirst : opts.errorNext;
        foot.replaceChildren(el('div', { class: 'list-error' }, [
          el('p', { text: (err.status === 404 && err.message) || text }),
          err.status === 404 ? null : el('button', { class: 'btn btn-outline', type: 'button',
            text: (first && opts.retryLabel) || 'もう一度読み込む', on: { click: loadMore } })
        ]));
      });
    }

    function reload() {
      generation += 1;
      cursor = null; done = false; busy = false;
      seen.clear();
      list.replaceChildren();
      loadMore();
    }

    observer.observe(foot);
    loadMore();
    return {
      el: wrap,
      prepend: function (item) { add(item, true); },
      append: function (item) { add(item, false); },
      forget: function (key) { seen.delete(key); },
      reload: reload,
      isDone: function () { return done; }
    };
  }

  // ---- 投稿・コメントの入力欄（S-03・S-04・S-05） ----
  /**
   * opts：placeholder, buttonLabel, kind（'post'|'comment'）, withImage, user,
   *       initialBody, initialImage, requireChange（編集のとき）, onSubmit(body, image) → Promise
   */
  function composer(opts) {
    let image = opts.initialImage || null;
    let sending = false;
    const initialBody = opts.initialBody || '';
    const textarea = el('textarea', { class: 'composer-input', placeholder: opts.placeholder,
      'aria-label': opts.placeholder, rows: opts.kind === 'comment' ? '2' : '3' });
    textarea.value = initialBody;
    const counter = ui.counter(C.BODY_MAX);
    const preview = el('div', { class: 'composer-preview' });
    const error = el('p', { class: 'form-error', role: 'alert' });
    const submit = el('button', { class: 'btn btn-primary', type: 'button', text: opts.buttonLabel });
    const imageBtn = opts.withImage ? el('button', { class: 'icon-btn', type: 'button',
      'aria-label': '画像を選ぶ', on: { click: chooseImage } }, [ui.icon('image')]) : null;

    function paintPreview() {
      preview.replaceChildren();
      if (!image) return;
      preview.appendChild(el('div', { class: 'preview-item' }, [
        el('img', { src: image, alt: '選んだ画像' }),
        el('button', { class: 'icon-btn preview-remove', type: 'button', 'aria-label': '画像を外す',
          on: { click: function () { image = null; refresh(); } } }, [ui.icon('close')])
      ]));
    }
    function isDirty() {
      return textarea.value !== initialBody || image !== (opts.initialImage || null);
    }
    function refresh() {
      const left = counter.update(textarea.value);
      const n = RT.text.count(RT.text.normalizeBody(textarea.value));
      const ok = n >= 1 && left >= 0 && (!opts.requireChange || isDirty());
      submit.disabled = sending || !ok;
      if (imageBtn) imageBtn.disabled = sending || !!image; // 1枚まで（AC-305）
      paintPreview();
    }
    function chooseImage() {
      ui.pickImage('post').then(function (dataUrl) {
        if (dataUrl) { image = dataUrl; refresh(); }
      });
    }
    function send() {
      if (submit.disabled) return;
      sending = true;
      error.textContent = '';
      refresh();
      opts.onSubmit(textarea.value, image).then(function () {
        sending = false;
        if (!opts.requireChange) { textarea.value = ''; image = null; }
        refresh();
      }, function (err) {
        sending = false;
        refresh();
        if (err.status === 401) { ui.handleError(err); return; }
        error.textContent = err.status === 500 ? opts.failText : err.message;
      });
    }
    textarea.addEventListener('input', refresh);
    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); send(); }
    });
    submit.addEventListener('click', send);
    refresh();

    const node = el('div', { class: 'composer composer-' + opts.kind }, [
      opts.user ? ui.avatar(opts.user, 'md') : null,
      el('div', { class: 'composer-main' }, [textarea, preview, error,
        el('div', { class: 'composer-bar' }, [imageBtn, el('span', { class: 'spacer' }), counter.el, submit])])
    ]);
    return { el: node, focus: function () { textarea.focus(); }, isDirty: isDirty };
  }

  return { likeButton: likeButton, followButton: followButton, userRow: userRow,
    postCard: postCard, infiniteList: infiniteList, composer: composer, profileLink: profileLink };
})();

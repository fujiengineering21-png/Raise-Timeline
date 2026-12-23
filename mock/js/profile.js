/*
 * profile.js：S-07 プロフィール画面、S-08 プロフィール編集画面（機能定義書 06）
 */
window.RT = window.RT || {};
RT.screens = RT.screens || {};

(function () {
  const ui = RT.ui;
  const el = ui.el;
  const parts = RT.parts;
  const C = RT.CONST;

  /** 「2026年12月から利用」 */
  function joined(iso) {
    const d = new Date(iso);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月から利用';
  }

  function countLink(href, n, label) {
    const num = el('strong', { text: String(n) });
    const node = el('a', { class: 'count-link', href: href }, [num, ' ' + label]);
    return { el: node, set: function (v) { num.textContent = String(v); } };
  }

  // ---- S-07 プロフィール画面（R-601・R-602） ----
  RT.screens.profile = function (main, query, handle) {
    ui.setTitle('@' + handle);
    const head = parts.backHeader('プロフィール');
    main.appendChild(head);
    const box = el('div', {}, [el('div', { class: 'skeletons', 'aria-label': '読み込み中' },
      [el('div', { class: 'skeleton tall' })])]);
    main.appendChild(box);

    RT.store.getUser(handle).then(function (info) {
      box.replaceChildren();
      build(info);
    }, function (err) {
      if (err.status === 401) { ui.handleError(err); return; }
      if (err.status === 404) {
        box.replaceChildren(RT.app.notFoundView('このユーザーは見つかりません', true));
        return;
      }
      box.replaceChildren(el('div', { class: 'list-error' }, [
        el('p', { text: 'プロフィールを読み込めませんでした' }),
        el('button', { class: 'btn btn-outline', type: 'button', text: 'もう一度読み込む',
          on: { click: function () { RT.router.render(); } } })
      ]));
    });

    function build(info) {
      const u = info.user;
      let postCount = info.postCount;
      let followerCount = info.followerCount;
      ui.setTitle(u.displayName + '（@' + u.handle + '）');
      const sub = el('div', { class: 'page-sub', text: postCount + '件の投稿' });
      head.querySelector('.page-title').textContent = u.displayName;
      head.querySelector('.page-title').parentNode.appendChild(sub);

      const following = countLink('#/users/' + u.handle + '/following', info.followingCount, 'フォロー中');
      const followers = countLink('#/users/' + u.handle + '/followers', followerCount, 'フォロワー');
      const action = info.isMe
        ? el('a', { class: 'btn btn-outline', href: '#/settings/profile', text: 'プロフィールを編集' })
        : parts.followButton(u.handle, info.isFollowing, function (diff) {
          followerCount += diff;
          followers.set(followerCount);
        });

      box.appendChild(el('section', { class: 'profile' }, [
        el('div', { class: 'profile-top' }, [ui.avatar(u, 'xl'), action]),
        el('h2', { class: 'profile-name', text: u.displayName }),
        el('div', { class: 'handle', text: '@' + u.handle }),
        u.bio ? el('div', { class: 'profile-bio' }, [ui.richText(u.bio)]) : null,
        el('div', { class: 'muted profile-joined', text: joined(u.createdAt) }),
        el('div', { class: 'profile-counts' }, [following.el, followers.el])
      ]));

      const list = parts.infiniteList({
        load: function (cursor) { return RT.store.userPosts(u.handle, cursor); },
        render: function (p) {
          return parts.postCard(p, { onRemoved: function () {
            postCount -= 1;
            sub.textContent = postCount + '件の投稿';
          } }).el;
        },
        keyOf: function (p) { return p.id; },
        empty: function () {
          return el('p', { text: info.isMe ? 'まだ投稿がありません。最初の投稿をしてみましょう' : 'まだ投稿がありません' });
        },
        endText: 'これ以上の投稿はありません',
        errorFirst: '投稿を読み込めませんでした',
        errorNext: '続きを読み込めませんでした'
      });
      box.appendChild(el('h2', { class: 'section-title', text: '投稿' }));
      box.appendChild(list.el);
    }
  };

  // ---- S-08 プロフィール編集画面（R-604〜R-607） ----
  RT.screens.profileEdit = function (main) {
    ui.setTitle('プロフィールを編集');
    const me = RT.store.me();
    const start = { displayName: me.displayName, bio: me.bio || '', icon: me.icon || null };
    let icon = start.icon;
    let sending = false;

    const save = el('button', { class: 'btn btn-dark', type: 'button', text: '保存' });
    const formError = el('p', { class: 'form-error', role: 'alert' });

    // アイコン（丸く切り取った見た目で確かめる。R-606）
    const iconImg = ui.avatar({ icon: icon }, 'xl');
    const removeIcon = el('button', { class: 'btn btn-outline', type: 'button', text: '外す',
      on: { click: function () { icon = null; refresh(); } } });
    const changeIcon = el('button', { class: 'btn btn-outline', type: 'button', text: '画像を変える',
      on: { click: function () {
        ui.pickImage('icon').then(function (url) { if (url) { icon = url; refresh(); } });
      } } });

    function textField(name, label, max, multiline, value, check) {
      const input = el(multiline ? 'textarea' : 'input', { id: 'f-' + name, class: multiline ? 'textarea' : null,
        rows: multiline ? '4' : null, 'aria-describedby': 'e-' + name });
      input.value = value;
      const counter = ui.counter(max);
      const error = el('p', { class: 'field-error', id: 'e-' + name, role: 'alert' });
      const node = el('div', { class: 'field' }, [
        el('div', { class: 'field-label-row' }, [el('label', { for: 'f-' + name, text: label }), counter.el]),
        el('div', { class: 'control' }, [input]), error
      ]);
      function setError(msg) {
        error.textContent = msg || '';
        input.setAttribute('aria-invalid', msg ? 'true' : 'false');
      }
      input.addEventListener('input', function () { setError(check(input.value)); refresh(); });
      counter.update(value);
      return { el: node, input: input, counter: counter, setError: setError, check: check };
    }
    const nameF = textField('displayName', '表示名', C.NAME_MAX, false, start.displayName, RT.valid.displayName);
    const bioF = textField('bio', '自己紹介', C.BIO_MAX, true, start.bio, RT.valid.bio);

    function isDirty() {
      return nameF.input.value !== start.displayName || bioF.input.value !== start.bio || icon !== start.icon;
    }
    function refresh() {
      iconImg.src = icon || ui.DEFAULT_ICON;
      removeIcon.disabled = !icon;
      nameF.counter.update(nameF.input.value);
      bioF.counter.update(bioF.input.value);
      const ok = !nameF.check(nameF.input.value) && !bioF.check(bioF.input.value);
      save.disabled = sending || !ok || !isDirty();
    }

    save.addEventListener('click', function () {
      if (save.disabled) return;
      sending = true;
      formError.textContent = '';
      refresh();
      RT.store.updateProfile({ displayName: nameF.input.value, bio: bioF.input.value, icon: icon })
        .then(function (u) {
          RT.router.setLeaveGuard(null);
          ui.toast('プロフィールを保存しました');
          location.hash = '#/users/' + u.handle;
        }, function (err) {
          sending = false;
          refresh();
          if (err.status === 401) { ui.handleError(err); return; }
          if (err.fields) {
            if (err.fields.displayName) nameF.setError(err.fields.displayName);
            if (err.fields.bio) bioF.setError(err.fields.bio);
            return;
          }
          // 入力した内容は消さない
          formError.textContent = err.status === 500 ? '保存できませんでした。もう一度お試しください' : err.message;
        });
    });

    main.appendChild(el('header', { class: 'page-head sticky back-head' }, [
      el('a', { class: 'icon-btn', href: '#/users/' + me.handle, 'aria-label': '戻る' }, [ui.icon('back')]),
      el('h1', { class: 'page-title', text: 'プロフィールを編集' }),
      el('span', { class: 'spacer' }),
      save
    ]));
    main.appendChild(el('div', { class: 'edit-form' }, [
      el('div', { class: 'icon-edit' }, [iconImg, el('div', { class: 'icon-edit-buttons' }, [changeIcon, removeIcon])]),
      el('p', { class: 'muted small', text: '画像は JPEG・PNG・WebP、5MBまで。真ん中を正方形に切り取ります' }),
      nameF.el,
      bioF.el,
      el('div', { class: 'field' }, [
        el('label', { text: 'ユーザーID（変えられません）' }),
        el('div', { class: 'control readonly' }, [el('span', { class: 'prefix', text: '@' }),
          el('input', { value: me.handle, readOnly: true, disabled: true, 'aria-label': 'ユーザーID' })])
      ]),
      formError
    ]));
    refresh();
    RT.router.setLeaveGuard(isDirty);
  };
})();

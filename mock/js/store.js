/*
 * store.js：データの持ち方と操作（本物では APIサーバー ＋ データベースになる所）
 * - データはブラウザの保存場所（localStorage）に残す
 * - どの操作も、少し待ってから答える（サーバーに聞いているふり）
 * - 失敗は RT.ApiError（status は本物の API と同じ番号）で返す
 */
window.RT = window.RT || {};

RT.ApiError = function (status, message, fields) {
  this.status = status;
  this.message = message;
  this.fields = fields || null;
};

RT.store = (function () {
  const C = RT.CONST;
  let db = null;

  // モック用パネルの設定（本物にはない）
  const mock = loadPanel();

  function loadPanel() {
    try {
      return Object.assign({ viewState: 'normal', failSave: false },
        JSON.parse(localStorage.getItem(C.PANEL_KEY) || '{}'));
    } catch (e) {
      return { viewState: 'normal', failSave: false };
    }
  }
  function savePanel() {
    localStorage.setItem(C.PANEL_KEY, JSON.stringify(mock));
  }

  function init() {
    try {
      db = JSON.parse(localStorage.getItem(C.STORAGE_KEY) || 'null');
    } catch (e) {
      db = null;
    }
    if (!db || !Array.isArray(db.users)) {
      db = RT.seed.build();
      persist();
    }
  }

  /** 保存する。いっぱいで保存できなければ、変更の前に戻してエラーにする */
  function persist() {
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      db = JSON.parse(localStorage.getItem(C.STORAGE_KEY) || 'null') || RT.seed.build();
      throw new RT.ApiError(507, 'ブラウザの保存場所がいっぱいです。画像を減らすか、' +
        'モック用パネルの「見本データに戻す」を押してください');
    }
  }

  /**
   * サーバーに聞くふり
   * opts.read：読むだけの依頼（画面の状態「読み込み中」「失敗」が効く）
   * opts.write：データを変える依頼（「保存を失敗させる」が効く）
   * opts.auth：ログインが必要（既定は true）
   */
  function request(fn, opts) {
    const o = Object.assign({ auth: true, read: false, write: false }, opts);
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (o.auth && !me()) return reject(new RT.ApiError(401, 'ログインの期限が切れました'));
        if (o.read && mock.viewState === 'loading') return; // ずっと読み込み中のまま
        if (o.read && mock.viewState === 'error') {
          return reject(new RT.ApiError(500, '読み込めませんでした'));
        }
        if (o.write && mock.failSave) {
          return reject(new RT.ApiError(500, '通信に失敗しました'));
        }
        try {
          const result = fn();
          if (o.write) persist();
          resolve(result);
        } catch (e) {
          if (e instanceof RT.ApiError) reject(e);
          else reject(new RT.ApiError(500, '通信に失敗しました'));
        }
      }, C.DELAY_MS);
    });
  }

  function nowIso() {
    return new Date().toISOString();
  }
  function nextId(kind) {
    db.seq[kind] += 1;
    return db.seq[kind];
  }
  function fail(status, message, fields) {
    throw new RT.ApiError(status, message, fields);
  }

  // ---- 見せる形（本物では API の返事の形） ----
  function findUserById(id) {
    return db.users.find(function (u) { return u.id === id; }) || null;
  }
  function findUserByHandle(h) {
    return db.users.find(function (u) { return u.handle === h; }) || null;
  }
  function findPost(id) {
    return db.posts.find(function (p) { return p.id === id; }) || null;
  }
  function me() {
    return db && db.sessionUserId ? findUserById(db.sessionUserId) : null;
  }
  function userView(u) {
    return { id: u.id, handle: u.handle, displayName: u.displayName, bio: u.bio,
      icon: u.icon, createdAt: u.createdAt };
  }
  function isFollowing(followerId, followeeId) {
    return db.follows.some(function (f) {
      return f.followerId === followerId && f.followeeId === followeeId;
    });
  }
  function postView(p) {
    const m = me();
    return {
      id: p.id, body: p.body, image: p.image, createdAt: p.createdAt, editedAt: p.editedAt,
      likeCount: p.likeCount, commentCount: p.commentCount,
      liked: !!m && db.likes.some(function (l) { return l.postId === p.id && l.userId === m.id; }),
      mine: !!m && p.userId === m.id,
      author: userView(findUserById(p.userId))
    };
  }
  function userRowView(u) {
    const m = me();
    return { user: userView(u), isMe: !!m && m.id === u.id,
      isFollowing: !!m && isFollowing(m.id, u.id) };
  }

  /** 新しい順の配列から、カーソル（この ID より小さい）で20件を切り出す */
  function pageDesc(arr, cursor, idOf) {
    const rest = cursor ? arr.filter(function (x) { return idOf(x) < cursor; }) : arr;
    const items = rest.slice(0, C.PAGE_SIZE);
    const next = rest.length > C.PAGE_SIZE ? idOf(items[items.length - 1]) : null;
    return { items: items, nextCursor: next };
  }
  function byIdDesc(a, b) { return b.id - a.id; }

  // ---- 新規登録・ログイン（01） ----
  function signup(input) {
    return request(function () {
      const email = String(input.email || '').trim().toLowerCase();
      const fields = {};
      const e1 = RT.valid.email(email); if (e1) fields.email = e1;
      const e2 = RT.valid.password(input.password); if (e2) fields.password = e2;
      const e3 = RT.valid.handle(input.handle); if (e3) fields.handle = e3;
      const e4 = RT.valid.displayName(input.displayName); if (e4) fields.displayName = e4;
      if (Object.keys(fields).length) fail(400, '入力を確かめてください', fields);
      const dup = {};
      if (db.users.some(function (u) { return u.email === email; })) {
        dup.email = 'このメールアドレスはすでに使われています';
      }
      if (findUserByHandle(input.handle)) dup.handle = 'このユーザーIDはすでに使われています';
      if (Object.keys(dup).length) fail(409, 'すでに使われています', dup);
      const u = { id: nextId('user'), handle: input.handle, email: email,
        displayName: String(input.displayName).trim(), password: input.password,
        bio: '', icon: null, createdAt: nowIso() };
      db.users.push(u);
      db.sessionUserId = u.id;
      return userView(u);
    }, { auth: false, write: true });
  }

  function login(input) {
    return request(function () {
      const email = String(input.email || '').trim().toLowerCase();
      if (!email || !input.password) fail(400, 'メールアドレスとパスワードを入力してください');
      const f = db.loginFails[email] || { count: 0, lockedUntil: 0 };
      if (f.lockedUntil > Date.now()) {
        fail(429, 'ログインの失敗が続いたため、15分ほど待ってからもう一度お試しください');
      }
      const u = db.users.find(function (x) { return x.email === email; });
      if (!u || u.password !== input.password) {
        f.count += 1;
        if (f.count >= C.LOGIN_FAIL_MAX) {
          db.loginFails[email] = { count: 0, lockedUntil: Date.now() + C.LOCK_MINUTES * 60000 };
          persist();
          fail(429, 'ログインの失敗が続いたため、15分ほど待ってからもう一度お試しください');
        }
        db.loginFails[email] = f;
        persist();
        fail(401, 'メールアドレスかパスワードが違います');
      }
      delete db.loginFails[email];
      db.sessionUserId = u.id;
      return userView(u);
    }, { auth: false, write: true });
  }

  function logout() {
    db.sessionUserId = null;
    persist();
  }

  // ---- タイムライン・投稿（02・03） ----
  function timeline(tab, cursor) {
    return request(function () {
      if (tab !== 'all' && tab !== 'following') fail(400, 'タブの種類が違います');
      const m = me();
      let list = db.posts.slice().sort(byIdDesc);
      if (tab === 'following') {
        list = list.filter(function (p) { return p.userId === m.id || isFollowing(m.id, p.userId); });
      }
      const page = pageDesc(list, cursor, function (p) { return p.id; });
      return { items: page.items.map(postView), nextCursor: page.nextCursor };
    }, { read: true });
  }

  function userPosts(handle, cursor) {
    return request(function () {
      const u = findUserByHandle(handle);
      if (!u) fail(404, 'このユーザーは見つかりません');
      const list = db.posts.filter(function (p) { return p.userId === u.id; }).sort(byIdDesc);
      const page = pageDesc(list, cursor, function (p) { return p.id; });
      return { items: page.items.map(postView), nextCursor: page.nextCursor };
    }, { read: true });
  }

  function getPost(id) {
    return request(function () {
      const p = findPost(id);
      if (!p) fail(404, 'この投稿は見つかりません。削除された可能性があります');
      return postView(p);
    }, { read: true });
  }

  function createPost(input) {
    return request(function () {
      const err = RT.valid.body(input.body, 'post');
      if (err) fail(400, err);
      const p = { id: nextId('post'), userId: me().id, body: RT.text.normalizeBody(input.body),
        image: input.image || null, likeCount: 0, commentCount: 0,
        createdAt: nowIso(), editedAt: null };
      db.posts.push(p);
      return postView(p);
    }, { write: true });
  }

  function ownPost(id) {
    const p = findPost(id);
    if (!p) fail(404, 'この投稿は見つかりません。削除された可能性があります');
    if (p.userId !== me().id) fail(403, 'この操作はできません');
    return p;
  }

  function updatePost(id, input) {
    return request(function () {
      const p = ownPost(id);
      const err = RT.valid.body(input.body, 'post');
      if (err) fail(400, err);
      p.body = RT.text.normalizeBody(input.body);
      p.image = input.image || null;
      p.editedAt = nowIso();
      return postView(p);
    }, { write: true });
  }

  function deletePost(id) {
    return request(function () {
      const p = ownPost(id);
      db.posts = db.posts.filter(function (x) { return x.id !== p.id; });
      db.likes = db.likes.filter(function (l) { return l.postId !== p.id; });
      db.comments = db.comments.filter(function (c) { return c.postId !== p.id; });
      return { id: p.id };
    }, { write: true });
  }

  // ---- いいね（04） ----
  function setLike(postId, on) {
    return request(function () {
      const p = findPost(postId);
      if (!p) fail(404, 'この投稿は削除されました');
      const m = me();
      const has = db.likes.some(function (l) { return l.postId === p.id && l.userId === m.id; });
      if (on && !has) {
        db.likes.push({ userId: m.id, postId: p.id });
        p.likeCount += 1;
      } else if (!on && has) {
        db.likes = db.likes.filter(function (l) { return !(l.postId === p.id && l.userId === m.id); });
        p.likeCount -= 1;
      }
      return { liked: on, likeCount: p.likeCount };
    }, { write: true });
  }

  // ---- コメント（05） ----
  function commentView(c) {
    const m = me();
    return { id: c.id, postId: c.postId, body: c.body, createdAt: c.createdAt,
      mine: !!m && c.userId === m.id, author: userView(findUserById(c.userId)) };
  }

  /** コメントは古い順。続きは「この ID より大きいもの」 */
  function comments(postId, cursor) {
    return request(function () {
      if (!findPost(postId)) fail(404, 'この投稿は見つかりません。削除された可能性があります');
      const list = db.comments.filter(function (c) {
        return c.postId === postId && (!cursor || c.id > cursor);
      }).sort(function (a, b) { return a.id - b.id; });
      const items = list.slice(0, C.PAGE_SIZE);
      return { items: items.map(commentView),
        nextCursor: list.length > C.PAGE_SIZE ? items[items.length - 1].id : null };
    }, { read: true });
  }

  function addComment(postId, body) {
    return request(function () {
      const p = findPost(postId);
      if (!p) fail(404, 'この投稿は見つかりません。削除された可能性があります');
      const err = RT.valid.body(body, 'comment');
      if (err) fail(400, err);
      const c = { id: nextId('comment'), postId: p.id, userId: me().id,
        body: RT.text.normalizeBody(body), createdAt: nowIso() };
      db.comments.push(c);
      p.commentCount += 1;
      return { comment: commentView(c), commentCount: p.commentCount };
    }, { write: true });
  }

  function deleteComment(id) {
    return request(function () {
      const c = db.comments.find(function (x) { return x.id === id; });
      if (!c) fail(404, 'このコメントは見つかりません');
      if (c.userId !== me().id) fail(403, 'この操作はできません');
      db.comments = db.comments.filter(function (x) { return x.id !== id; });
      const p = findPost(c.postId);
      if (p) p.commentCount -= 1;
      return { id: id, commentCount: p ? p.commentCount : 0 };
    }, { write: true });
  }

  // ---- プロフィール・フォロー・検索（06・07・08） ----
  function getUser(handle) {
    return request(function () {
      const u = findUserByHandle(handle);
      if (!u) fail(404, 'このユーザーは見つかりません');
      const m = me();
      return {
        user: userView(u),
        isMe: m.id === u.id,
        isFollowing: isFollowing(m.id, u.id),
        followingCount: db.follows.filter(function (f) { return f.followerId === u.id; }).length,
        followerCount: db.follows.filter(function (f) { return f.followeeId === u.id; }).length,
        postCount: db.posts.filter(function (p) { return p.userId === u.id; }).length
      };
    }, { read: true });
  }

  function updateProfile(input) {
    return request(function () {
      const fields = {};
      const e1 = RT.valid.displayName(input.displayName); if (e1) fields.displayName = e1;
      const e2 = RT.valid.bio(input.bio); if (e2) fields.bio = e2;
      if (Object.keys(fields).length) fail(400, '入力を確かめてください', fields);
      const u = me();
      u.displayName = String(input.displayName).trim();
      u.bio = RT.text.normalizeBody(input.bio);
      u.icon = input.icon || null;
      return userView(u);
    }, { write: true });
  }

  function setFollow(handle, on) {
    return request(function () {
      const u = findUserByHandle(handle);
      if (!u) fail(404, 'このユーザーは見つかりません');
      const m = me();
      if (u.id === m.id) fail(400, '自分をフォローすることはできません');
      const has = isFollowing(m.id, u.id);
      if (on && !has) {
        db.follows.push({ id: nextId('follow'), followerId: m.id, followeeId: u.id, createdAt: nowIso() });
      } else if (!on && has) {
        db.follows = db.follows.filter(function (f) { return !(f.followerId === m.id && f.followeeId === u.id); });
      }
      return { following: on,
        followerCount: db.follows.filter(function (f) { return f.followeeId === u.id; }).length };
    }, { write: true });
  }

  /** kind：'following'（その人がフォロー中）か 'followers'（その人のフォロワー） */
  function followList(handle, kind, cursor) {
    return request(function () {
      const u = findUserByHandle(handle);
      if (!u) fail(404, 'このユーザーは見つかりません');
      const list = db.follows.filter(function (f) {
        return kind === 'following' ? f.followerId === u.id : f.followeeId === u.id;
      }).sort(byIdDesc);
      const page = pageDesc(list, cursor, function (f) { return f.id; });
      return {
        items: page.items.map(function (f) {
          return userRowView(findUserById(kind === 'following' ? f.followeeId : f.followerId));
        }),
        nextCursor: page.nextCursor
      };
    }, { read: true });
  }

  /** 検索の続きは「何件目から」（オフセット方式。R-807） */
  function searchUsers(q, offset) {
    return request(function () {
      const err = RT.valid.search(q);
      if (err) fail(400, err);
      const word = RT.text.normalizeSearch(q).toLowerCase();
      if (!word) return { items: [], nextCursor: null };
      const start = offset || 0;
      if (start > C.SEARCH_OFFSET_MAX) return { items: [], nextCursor: null };
      function rank(u) {
        if (u.handle === word) return 0;
        if (u.handle.indexOf(word) === 0) return 1;
        return 2;
      }
      const hits = db.users.filter(function (u) {
        return u.handle.indexOf(word) >= 0 || u.displayName.toLowerCase().indexOf(word) >= 0;
      }).sort(function (a, b) {
        return rank(a) - rank(b) || (a.handle < b.handle ? -1 : 1);
      });
      const items = hits.slice(start, start + C.PAGE_SIZE);
      const next = start + C.PAGE_SIZE < hits.length ? start + C.PAGE_SIZE : null;
      return { items: items.map(userRowView), nextCursor: next };
    }, { read: true });
  }

  // ---- モック用パネル（本物にはない） ----
  const mockApi = {
    get: function () { return Object.assign({}, mock); },
    set: function (key, value) { mock[key] = value; savePanel(); },
    users: function () { return db.users.map(userView); },
    switchUser: function (id) { db.sessionUserId = id; persist(); },
    expireSession: function () { logout(); },
    addOthersPost: function () {
      const m = me();
      const others = db.users.filter(function (u) { return !m || u.id !== m.id; });
      const u = others[Math.floor(Math.random() * others.length)];
      db.posts.push({ id: nextId('post'), userId: u.id,
        body: '（モック用パネルから足した投稿）' + new Date().toLocaleTimeString('ja-JP'),
        image: null, likeCount: 0, commentCount: 0, createdAt: nowIso(), editedAt: null });
      persist();
      return u;
    },
    reset: function () {
      const keepSession = db.sessionUserId && db.sessionUserId <= RT.seed.build().users.length;
      const sid = db.sessionUserId;
      db = RT.seed.build();
      db.sessionUserId = keepSession ? sid : null;
      persist();
    }
  };

  return {
    init: init, me: function () { const m = me(); return m ? userView(m) : null; },
    signup: signup, login: login, logout: logout,
    timeline: timeline, userPosts: userPosts, getPost: getPost,
    createPost: createPost, updatePost: updatePost, deletePost: deletePost,
    like: function (id) { return setLike(id, true); },
    unlike: function (id) { return setLike(id, false); },
    comments: comments, addComment: addComment, deleteComment: deleteComment,
    getUser: getUser, updateProfile: updateProfile,
    follow: function (h) { return setFollow(h, true); },
    unfollow: function (h) { return setFollow(h, false); },
    followList: followList, searchUsers: searchUsers,
    mock: mockApi
  };
})();

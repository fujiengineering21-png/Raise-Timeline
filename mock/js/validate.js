/*
 * validate.js：入力チェック（機能定義書の「入力チェック」の章と同じ）
 * - 画面（すぐ知らせる）と store.js（サーバーのふり・本当の守り）の両方から使う
 * - 返すのはエラーの文言。問題がなければ null
 */
window.RT = window.RT || {};

RT.text = {
  /** 字数：Unicode のコードポイントの数で数える（R-303） */
  count: function (s) {
    return Array.from(s || '').length;
  },
  /** 前後の空白と改行を取り、改行は続けて3つまでにそろえる */
  normalizeBody: function (s) {
    return String(s || '').replace(/\r\n?/g, '\n').trim().replace(/\n{4,}/g, '\n\n\n');
  },
  normalizeSearch: function (s) {
    return String(s || '').trim().replace(/^@/, '');
  }
};

RT.valid = (function () {
  const C = RT.CONST;
  const count = RT.text.count;

  function email(v) {
    const s = String(v || '').trim();
    if (!s) return 'メールアドレスを入力してください';
    if (count(s) > C.EMAIL_MAX) return 'メールアドレスは254字以内で入力してください';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'メールアドレスの形で入力してください';
    return null;
  }

  function password(v) {
    const s = String(v || '');
    if (!s) return 'パスワードを入力してください';
    if (count(s) < C.PASSWORD_MIN) return 'パスワードは8文字以上にしてください';
    if (count(s) > C.PASSWORD_MAX) return 'パスワードは64文字以内にしてください';
    if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return 'パスワードには英字と数字を両方ふくめてください';
    return null;
  }

  function handle(v) {
    const s = String(v || '');
    if (!s) return 'ユーザーIDを入力してください';
    if (!C.HANDLE_RE.test(s)) return 'ユーザーIDは3〜15字の、小文字の英字・数字・_ で入力してください';
    if (C.RESERVED_HANDLES.indexOf(s) >= 0) return 'このユーザーIDは使えません';
    return null;
  }

  function displayName(v) {
    const s = String(v || '').trim();
    if (!s || count(s) > C.NAME_MAX) return '表示名は1〜50字で入力してください';
    return null;
  }

  function bio(v) {
    if (count(RT.text.normalizeBody(v)) > C.BIO_MAX) return '自己紹介は160字以内で入力してください';
    return null;
  }

  /** kind：'post'（投稿）か 'comment'（コメント） */
  function body(v, kind) {
    const n = count(RT.text.normalizeBody(v));
    if (n < 1 || n > C.BODY_MAX) {
      return kind === 'comment' ? 'コメントは1〜280字で入力してください' : '本文は1〜280字で入力してください';
    }
    return null;
  }

  function search(v) {
    if (count(RT.text.normalizeSearch(v)) > C.SEARCH_MAX) return '50字以内で入力してください';
    return null;
  }

  /**
   * 画像の形式を、拡張子ではなくファイルの中身（先頭の数バイト）で確かめる
   * @returns {Promise<string|null>} エラーの文言か null
   */
  function imageFile(file) {
    if (file.size > C.IMAGE_MAX_BYTES) return Promise.resolve('画像は5MBまでです');
    return file.slice(0, 12).arrayBuffer().then(function (buf) {
      const b = new Uint8Array(buf);
      const isJpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
      const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
      const isWebp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
      return isJpeg || isPng || isWebp ? null : '画像は JPEG・PNG・WebP を選んでください';
    });
  }

  return { email: email, password: password, handle: handle, displayName: displayName,
    bio: bio, body: body, search: search, imageFile: imageFile };
})();

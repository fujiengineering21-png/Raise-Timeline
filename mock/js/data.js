/*
 * data.js：決まった値と見本データ
 * - 決まった値は、機能定義書の「入力チェック」と同じにする
 * - 見本データは「見本データに戻す」でいつでも作り直せる
 */
window.RT = window.RT || {};

RT.CONST = Object.freeze({
  BODY_MAX: 280, // 投稿とコメントの本文（R-302・05 の5章）
  NAME_MAX: 50, // 表示名
  BIO_MAX: 160, // 自己紹介
  HANDLE_MIN: 3,
  HANDLE_MAX: 15,
  HANDLE_RE: /^[a-z0-9_]{3,15}$/,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 64,
  EMAIL_MAX: 254,
  SEARCH_MAX: 50,
  IMAGE_MAX_BYTES: 5 * 1024 * 1024, // 5MB（仮）
  POST_IMAGE_MAX_SIDE: 1600, // N-08
  ICON_SIDE: 400, // N-08
  PAGE_SIZE: 20, // R-204
  SEARCH_OFFSET_MAX: 1000, // 08 の5章
  LOGIN_FAIL_MAX: 5, // R-110
  LOCK_MINUTES: 15,
  WARN_REMAINING: 20, // 残り20字から黄色
  RESERVED_HANDLES: ['login', 'signup', 'search', 'settings', 'api', 'admin', 'posts', 'users'],
  SEED_PASSWORD: 'password1', // モックだけ。全員共通
  STORAGE_KEY: 'rt-mock-data-v1',
  PANEL_KEY: 'rt-mock-panel-v1',
  TAB_KEY: 'rt-mock-tab-v1',
  DELAY_MS: 350 // サーバーに聞いているふりの待ち時間
});

RT.seed = (function () {
  const COLORS = ['#1d9bf0', '#f91880', '#00ba7c', '#7856ff', '#ff7a00', '#ffd400',
    '#0f766e', '#be123c', '#4338ca', '#a16207', '#15803d', '#9333ea'];

  const USERS = [
    ['taro', '山田 太郎', 'Raise Timeline を作っています。Java と React を勉強中。'],
    ['hanako', '佐藤 花子', 'カフェと写真が好き。週末はだいたい散歩してます☕'],
    ['kenji_dev', '鈴木 健二', 'バックエンドエンジニア。Spring Boot と PostgreSQL の話をします。'],
    ['yuki', '高橋 ゆき', 'デザインの勉強中。きれいな画面を見るのが好き。'],
    ['sakura_s', '田中 さくら', ''],
    ['ryo', '伊藤 亮', '朝ランニング🏃 走った距離をつぶやきます。'],
    ['mika', '渡辺 美香', '本と映画の感想を書きます。'],
    ['shota', '山本 翔太', 'ゲームとプログラミング。最近は TypeScript。'],
    ['aoi', '中村 葵', '料理の記録。'],
    ['daichi', '小林 大地', 'インフラ担当。AWS の小ネタ。\nEC2・RDS・S3 あたり。'],
    ['tarou_jr', '吉田 太郎', '同じ名前の人が多いです。'],
    ['kitaro', '北 太郎', '北海道から。']
  ];

  const LINES = [
    'おはようございます。今日もがんばります！',
    '新しいカフェを見つけた。ラテがおいしい☕',
    'Spring Boot 4 の設定、記事によって書き方がちがうので公式を読むのが一番だった。',
    '今日は10km 走った。風が気持ちいい。',
    'React の useEffect、使わなくていい場面が意外と多い。',
    'お昼はカレー🍛',
    '雨の日は読書がはかどる。',
    'PostgreSQL の索引を足したら、検索が一気に速くなった。',
    '週末は写真を撮りに行く予定📷',
    'TypeScript の型エラー、読めるようになってきた気がする。',
    '夜ごはん作った。肉じゃが。',
    'AWS の料金表、見るたびに少しドキッとする。',
    'デザインの本を買った。余白の取り方の話がおもしろい。',
    '眠い…',
    '映画を見てきた。最後の10分で泣いた。',
    '要件定義って、最初は面倒だけどあとで助かるやつ。',
    'カーソル方式のページ送り、仕組みがわかるとすっきりする。',
    '公園の桜がきれいだった🌸',
    'コーヒー3杯目。',
    'テストを先に書くと、何を作るかがはっきりする。'
  ];

  const LONG = 'これは長い投稿の見本です。'.repeat(1) +
    '本文は280字までなので、どこまで書けるかを確かめるために、少し長めの文を入れておきます。' +
    'タイムラインでは全文を出し、折りたたみはしません。改行もそのまま出します。\n\n' +
    '二つ目の段落です。字数は画面の右下の数字で確かめられます。' +
    '残りが20字になると黄色、280字を超えると赤になり、投稿するボタンが押せなくなります。' +
    'モックでもこの動きをまねしています。三つ目の文を足して、だいたい200字くらいにしてあります。';

  // 決まった順で同じ結果になる乱数（見本データを毎回同じにする）
  function rng(seed) {
    let s = seed;
    return function () {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 2147483648;
    };
  }

  function avatarSvg(letter, color) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">' +
      '<rect width="96" height="96" fill="' + color + '"/>' +
      '<text x="48" y="62" font-size="44" text-anchor="middle" fill="#fff" ' +
      'font-family="sans-serif">' + letter + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function photoSvg(n) {
    const a = COLORS[n % COLORS.length];
    const b = COLORS[(n + 5) % COLORS.length];
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/>' +
      '</linearGradient></defs><rect width="800" height="450" fill="url(#g)"/>' +
      '<circle cx="640" cy="110" r="60" fill="#fff" opacity=".55"/>' +
      '<path d="M0 450 L240 230 L400 360 L560 200 L800 450 Z" fill="#000" opacity=".25"/>' +
      '<text x="32" y="420" font-size="28" fill="#fff" font-family="sans-serif">見本の画像 ' +
      n + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function build() {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const rand = rng(20261222);

    const users = USERS.map(function (u, i) {
      return {
        id: i + 1,
        handle: u[0],
        displayName: u[1],
        email: u[0] + '@example.com',
        password: RT.CONST.SEED_PASSWORD,
        bio: u[2],
        icon: i === 4 ? null : avatarSvg(u[1].slice(0, 1), COLORS[i]), // さくらはアイコンなし
        createdAt: new Date(now - (200 - i * 12) * day).toISOString()
      };
    });

    // 投稿 65件。ID が大きいほど新しい
    const posts = [];
    const total = 65;
    for (let i = 0; i < total; i += 1) {
      const author = users[(i * 7 + 3) % users.length];
      const t = now - (total - i) * (10 * 60 * 60 * 1000) - Math.floor(rand() * 3600000);
      let body = LINES[(i * 3) % LINES.length];
      if (i === 12) body = LONG;
      if (i === 30) body = '公式の資料はここ → https://example.com/docs\n読みやすかった。';
      posts.push({
        id: i + 1,
        userId: author.id,
        body: body,
        image: i % 6 === 2 ? photoSvg(i) : null,
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date(t).toISOString(),
        editedAt: i === 20 ? new Date(t + 600000).toISOString() : null
      });
    }
    // 最後の投稿は「たった今」に近くする
    posts[total - 1].createdAt = new Date(now - 40 * 1000).toISOString();

    // フォロー：taro は 3人をフォロー。ほかの人もいくつか
    const follows = [];
    let followSeq = 0;
    function follow(a, b, daysAgo) {
      followSeq += 1;
      follows.push({ id: followSeq, followerId: a, followeeId: b,
        createdAt: new Date(now - daysAgo * day).toISOString() });
    }
    follow(1, 2, 40); follow(1, 3, 30); follow(1, 4, 20);
    for (let u = 2; u <= users.length; u += 1) {
      if (u % 2 === 0 || u === 3) follow(u, 1, 50 - u);
      if (u !== 2 && u % 3 === 0) follow(u, 2, 45 - u);
    }

    // いいね：投稿ごとに 0〜5人（自分の投稿にも付くことがある）
    const likes = [];
    posts.forEach(function (p) {
      const n = Math.floor(rand() * 6);
      const used = {};
      for (let k = 0; k < n; k += 1) {
        const uid = 1 + Math.floor(rand() * users.length);
        if (used[uid]) continue;
        used[uid] = true;
        likes.push({ userId: uid, postId: p.id });
        p.likeCount += 1;
      }
    });
    // 1万を超える見せ方（1.2万）の見本
    posts[40].likeCount += 12345;

    // コメント：いくつかの投稿に。1件は25件ついて続きを読む動きを試せる
    const comments = [];
    let commentSeq = 0;
    function addComment(post, userId, text, minutesAfter) {
      commentSeq += 1;
      comments.push({ id: commentSeq, postId: post.id, userId: userId, body: text,
        createdAt: new Date(new Date(post.createdAt).getTime() + minutesAfter * 60000).toISOString() });
      post.commentCount += 1;
    }
    const REPLIES = ['いいですね！', 'わかります。', 'それ気になってました', '今度教えてください🙏',
      'おつかれさまです', '写真きれい！', 'なるほど…', '私もやってみます'];
    posts.forEach(function (p, i) {
      if (i % 4 !== 1) return;
      const n = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k += 1) {
        const uid = 1 + Math.floor(rand() * users.length);
        addComment(p, uid, REPLIES[(i + k) % REPLIES.length], 5 + k * 7);
      }
    });
    const busy = posts[total - 3];
    for (let k = 0; k < 25; k += 1) {
      addComment(busy, 1 + (k % users.length), 'コメントの見本 ' + (k + 1) + ' 件目', 1 + k);
    }

    return {
      users: users,
      posts: posts,
      likes: likes,
      comments: comments,
      follows: follows,
      seq: { user: users.length, post: posts.length, comment: commentSeq, follow: followSeq },
      sessionUserId: null,
      loginFails: {}
    };
  }

  return { build: build, photoSvg: photoSvg };
})();

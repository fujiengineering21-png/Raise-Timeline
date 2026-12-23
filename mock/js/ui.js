/*
 * ui.js：共通の道具（要素の作成、アイコン、時間と数の見せ方、お知らせ、モーダル、画像）
 * - 利用者が入れた文字は、必ず textContent で入れる（HTML として扱わない。N-15）
 */
window.RT = window.RT || {};

RT.ui = (function () {
  const C = RT.CONST;

  /**
   * 要素を作る。props.text は textContent、props.on は { click: fn } のようなイベント
   * children の文字列は、文字としてだけ入る
   */
  function el(tag, props, children) {
    const node = document.createElement(tag);
    const p = props || {};
    Object.keys(p).forEach(function (k) {
      const v = p[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { node.addEventListener(ev, v[ev]); });
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k in node && typeof v !== 'string') node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  // 決まった形のアイコン（こちらで書いた SVG だけ。利用者の文字は入らない）
  const ICONS = {
    home: '<path d="M12 3 2 11h3v9h6v-6h2v6h6v-9h3z"/>',
    search: '<path d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12z"/>',
    user: '<path d="M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 12c5 0 9 2.5 9 6v2H3v-2c0-3.5 4-6 9-6z"/>',
    heart: '<path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z"/>',
    heartLine: '<path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    comment: '<path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    image: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 13h16l-5-7-4 5-3-3z"/><circle cx="8" cy="8.5" r="1.8"/>',
    more: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
    back: '<path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/>',
    close: '<path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/>',
    pen: '<path d="M3 17.3V21h3.7L17.8 9.9l-3.7-3.7zM20.7 7c.4-.4.4-1 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7z"/>',
    logout: '<path d="M10 17l1.4-1.4L8.8 13H20v-2H8.8l2.6-2.6L10 7l-5 5zM4 3h8v2H4v14h8v2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>',
    eye: '<path d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/>'
  };
  function icon(name, label) {
    const span = el('span', { class: 'icon', 'aria-hidden': label ? null : 'true' });
    span.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">' + ICONS[name] + '</svg>';
    return span;
  }

  // 人型のアイコン（アイコンが未設定のとき。R-606）
  const DEFAULT_ICON = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#cfd9de"/>' +
    '<circle cx="48" cy="38" r="17" fill="#fff"/><path d="M14 92c4-20 18-30 34-30s30 10 34 30z" fill="#fff"/></svg>');

  function avatar(user, size) {
    return el('img', { class: 'avatar avatar-' + (size || 'md'), src: user.icon || DEFAULT_ICON, alt: '' });
  }

  // ---- 時間と数の見せ方（R-209・R-406） ----
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function fullTime(iso) {
    const d = new Date(iso);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function relTime(iso) {
    const d = new Date(iso);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return 'たった今';
    if (diff < 3600) return Math.floor(diff / 60) + '分前';
    if (diff < 86400) return Math.floor(diff / 3600) + '時間前';
    const md = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return d.getFullYear() === new Date().getFullYear() ? md : d.getFullYear() + '年' + md;
  }
  function timeEl(iso, full) {
    return el('time', { datetime: iso, title: fullTime(iso), text: full ? fullTime(iso) : relTime(iso) });
  }
  function count(n) {
    if (n < 10000) return String(n);
    return (Math.floor(n / 1000) / 10).toString().replace(/\.0$/, '') + '万';
  }

  /** 本文：https:// と http:// だけをリンクにし、ほかは文字のまま（R-305） */
  function richText(text) {
    const frag = document.createDocumentFragment();
    const re = /https?:\/\/[^\s<>"]+/g;
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(el('a', { href: m[0], target: '_blank', rel: 'noopener noreferrer',
        text: m[0], on: { click: function (e) { e.stopPropagation(); } } }));
      last = m.index + m[0].length;
    }
    frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  // ---- お知らせ（画面の下に出て、数秒で消える） ----
  function toast(message) {
    const box = document.getElementById('toasts');
    const t = el('div', { class: 'toast', role: 'status', text: message });
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  }

  /** 失敗の共通の扱い：401 はログイン画面へ、それ以外はお知らせ */
  function handleError(err, fallback) {
    if (err && err.status === 401) {
      RT.router.toLogin(true);
      return;
    }
    toast((err && err.message && err.status !== 500) ? err.message : fallback);
  }

  // ---- モーダル（S-05・S-06・画像の拡大） ----
  let openCount = 0;
  function modal(opts) {
    const prevFocus = document.activeElement;
    const box = el('div', { class: 'modal ' + (opts.className || ''), role: opts.role || 'dialog',
      'aria-modal': 'true', 'aria-label': opts.label });
    const backdrop = el('div', { class: 'backdrop', on: { mousedown: function (e) {
      if (e.target === backdrop) requestClose();
    } } }, [box]);
    function focusables() {
      return Array.from(box.querySelectorAll('button, [href], input, textarea, [tabindex]'))
        .filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    }
    function onKey(e) {
      // モーダルが重なっているときは、いちばん上のものだけが反応する
      if (backdrop !== document.getElementById('modals').lastElementChild) return;
      if (e.key === 'Escape') { e.preventDefault(); requestClose(); }
      if (e.key === 'Tab') { // 選択がモーダルの外へ出ないようにする（N-24）
        const f = focusables();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    function close() {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      openCount -= 1;
      if (!openCount) document.body.classList.remove('no-scroll');
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    }
    function requestClose() {
      if (opts.onRequestClose) opts.onRequestClose(close);
      else close();
    }
    document.addEventListener('keydown', onKey, true);
    document.getElementById('modals').appendChild(backdrop);
    openCount += 1;
    document.body.classList.add('no-scroll');
    return { box: box, close: close, requestClose: requestClose };
  }

  /** 確認のダイアログ（S-06）。最初は「キャンセル」に選択を置く */
  function confirm(opts) {
    return new Promise(function (resolve) {
      const m = modal({ role: 'alertdialog', label: opts.message, className: 'confirm',
        onRequestClose: function (close) { close(); resolve(false); } });
      const cancel = el('button', { class: 'btn btn-outline', text: 'キャンセル',
        on: { click: function () { m.close(); resolve(false); } } });
      const ok = el('button', { class: 'btn ' + (opts.danger ? 'btn-danger' : 'btn-dark'),
        text: opts.okLabel || 'OK', on: { click: function () { m.close(); resolve(true); } } });
      m.box.appendChild(el('p', { class: 'confirm-text', text: opts.message }));
      m.box.appendChild(el('div', { class: 'confirm-actions' }, [cancel, ok]));
      cancel.focus();
    });
  }

  function showImage(src) {
    const m = modal({ label: '画像を大きく表示', className: 'image-viewer' });
    m.box.appendChild(el('button', { class: 'icon-btn viewer-close', 'aria-label': '閉じる',
      on: { click: m.close } }, [icon('close')]));
    m.box.appendChild(el('img', { src: src, alt: '投稿画像' }));
    m.box.querySelector('button').focus();
  }

  // ---- 画像を選んで、縮めて返す（N-08。位置情報はキャンバスで描き直すと消える） ----
  /** kind：'post'（横 1600px まで）か 'icon'（真ん中を正方形に切って 400px） */
  function pickImage(kind) {
    return new Promise(function (resolve) {
      const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      input.addEventListener('change', function () {
        const file = input.files && input.files[0];
        if (!file) return resolve(null);
        RT.valid.imageFile(file).then(function (err) {
          if (err) { toast(err); return resolve(null); }
          return shrink(file, kind).then(resolve, function () {
            toast('画像を読み込めませんでした');
            resolve(null);
          });
        });
      });
      input.click();
    });
  }

  function shrink(file, kind) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (kind === 'icon') {
          const side = Math.min(img.width, img.height);
          canvas.width = canvas.height = C.ICON_SIDE;
          ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side,
            0, 0, C.ICON_SIDE, C.ICON_SIDE);
        } else {
          const scale = Math.min(1, C.POST_IMAGE_MAX_SIDE / img.width);
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        URL.revokeObjectURL(url); // 使い終わった仮の URL を片付ける
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(); };
      img.src = url;
    });
  }

  /** 残りの字数の表示。value を数えて、黄色・赤にする */
  function counter(max) {
    const node = el('span', { class: 'counter', 'aria-live': 'polite' });
    function update(value) {
      const left = max - RT.text.count(RT.text.normalizeBody(value));
      node.textContent = String(left);
      node.classList.toggle('warn', left <= C.WARN_REMAINING && left >= 0);
      node.classList.toggle('over', left < 0);
      return left;
    }
    return { el: node, update: update };
  }

  function setTitle(name) {
    document.title = name + ' / Raise Timeline';
  }

  return { el: el, icon: icon, avatar: avatar, DEFAULT_ICON: DEFAULT_ICON,
    relTime: relTime, fullTime: fullTime, timeEl: timeEl, count: count, richText: richText,
    toast: toast, handleError: handleError, modal: modal, confirm: confirm, showImage: showImage,
    pickImage: pickImage, counter: counter, setTitle: setTitle };
})();

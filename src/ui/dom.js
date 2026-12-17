// Tiny DOM helpers. Text is always set via text nodes (never innerHTML with user data).
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const btn = (label, onclick, cls = '', sub = null, extra = {}) =>
  h('button', { class: 'btn ' + cls, onclick, ...extra }, typeof label === 'string' ? h('b', {}, label) : label, sub ? h('span', { class: 'sub' }, sub) : null);

export function stars(n, max = 3) {
  const s = h('span', { class: 'stars' });
  for (let i = 0; i < max; i++) s.append(i < n ? h('span', {}, '★') : h('span', { class: 'off' }, '★'));
  return s;
}

export function sheet(root, title, build) {
  const bg = h('div', { class: 'sheet-bg' });
  const sh = h('div', { class: 'sheet' });
  const close = () => { bg.remove(); sh.remove(); };
  bg.addEventListener('click', close);
  sh.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, h('h3', { style: { flex: 1, margin: 0 } }, title), h('button', { class: 'btn small ghost', onclick: close }, 'Close')));
  build(sh, close);
  root.append(bg, sh);
  return close;
}

export function toast(container, text, mine = false, time = '') {
  const t = h('div', { class: 'toast' + (mine ? ' mine' : '') }, time ? h('span', { class: 't' }, time) : null, text);
  container.append(t);
  while (container.children.length > 3) container.firstChild.remove();
  setTimeout(() => { t.style.transition = 'opacity .6s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 700); }, 4200);
}

export function confirmSheet(root, title, text, yes, onYes) {
  sheet(root, title, (sh, close) => {
    sh.append(h('p', { class: 'muted' }, text), h('div', { class: 'row', style: { marginTop: '12px' } },
      h('button', { class: 'btn ghost', style: { flex: 1 }, onclick: close }, 'Cancel'),
      h('button', { class: 'btn primary', style: { flex: 1 }, onclick: () => { close(); onYes(); } }, yes)));
  });
}

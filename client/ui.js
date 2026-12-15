import { createElement } from 'lucide';

// Minimal DOM builder. Strings become text nodes, so user content is never parsed as HTML.
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c.nodeType ? c : document.createTextNode(String(c)));
  return node;
}

export function icon(def, size = 16, cls = '') {
  const svg = createElement(def, { width: size, height: size, 'stroke-width': 1.75, class: 'icon ' + cls, 'aria-hidden': 'true' });
  return svg;
}

export function parseDate(s) {
  if (!s) return null;
  return new Date(s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z'));
}

export function relTime(s) {
  const d = parseDate(s);
  if (!d) return '';
  const sec = Math.round((Date.now() - d.getTime()) / 1000);
  if (sec < 45) return 'Just now';
  if (sec < 3600) return `${Math.round(sec / 60)} min ago`;
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

// ---- toasts ----
let toastHost;
export function toast(message, kind = 'info') {
  if (!toastHost) { toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastHost); }
  const t = h('div', { class: `toast toast-${kind}` }, message);
  while (toastHost.children.length >= 3) toastHost.firstChild.remove();
  toastHost.append(t);
  setTimeout(() => t.remove(), kind === 'error' ? 6000 : 3500);
}

// ---- confirm dialog (replaces window.confirm) ----
export function confirmDialog({ title, body, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dialog dialog-sm', 'aria-labelledby': 'cd-title' },
      h('div', { class: 'dialog-body' },
        h('h2', { id: 'cd-title', class: 'dialog-title' }, title),
        h('p', { class: 'muted' }, body),
        h('div', { class: 'dialog-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => dlg.close('cancel') }, 'Cancel'),
          h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', onclick: () => dlg.close('ok') }, confirmLabel))));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok'); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function promptDialog({ title, label, value = '', confirmLabel = 'Save', maxLength = 120 }) {
  return new Promise((resolve) => {
    const input = h('input', { class: 'input', type: 'text', value, maxlength: maxLength, 'aria-label': label });
    const form = h('form', { method: 'dialog', class: 'dialog-body', onsubmit: (e) => { e.preventDefault(); dlg.close('ok'); } },
      h('h2', { class: 'dialog-title' }, title), input,
      h('div', { class: 'dialog-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close('cancel') }, 'Cancel'),
        h('button', { class: 'btn btn-primary', type: 'submit' }, confirmLabel)));
    const dlg = h('dialog', { class: 'dialog dialog-sm' }, form);
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok' ? input.value : null); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal(); input.select();
  });
}

// ---- popover menu anchored to a button ----
let openMenu;
export function showMenu(anchor, items) {
  closeMenu();
  const menu = h('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (it.separator) { menu.append(h('div', { class: 'menu-sep', role: 'separator' })); continue; }
    if (it.heading) { menu.append(h('div', { class: 'menu-heading' }, it.heading)); continue; }
    menu.append(h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), role: 'menuitem', type: 'button', disabled: it.disabled,
      onclick: () => { closeMenu(); it.onSelect(); } },
    it.icon ? icon(it.icon, 15) : h('span', { class: 'icon-spacer' }), h('span', { class: 'grow' }, it.label), it.checked ? icon(it.checkIcon, 14) : null));
  }
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  const left = Math.min(Math.max(8, (it_align(anchor) === 'right' ? r.right - mw : r.left)), window.innerWidth - mw - 8);
  const top = r.bottom + 6 + mh > window.innerHeight ? Math.max(8, r.top - mh - 6) : r.bottom + 6;
  menu.style.left = left + 'px'; menu.style.top = top + 'px';
  const off = (e) => { if (!menu.contains(e.target)) closeMenu(); };
  const esc = (e) => { if (e.key === 'Escape') { closeMenu(); anchor.focus(); } };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
  document.addEventListener('keydown', esc);
  menu.querySelector('.menu-item:not([disabled])')?.focus();
  openMenu = { menu, off, esc };
}
const it_align = (a) => a.dataset.menuAlign || 'left';
export function closeMenu() {
  if (!openMenu) return;
  document.removeEventListener('mousedown', openMenu.off);
  document.removeEventListener('keydown', openMenu.esc);
  openMenu.menu.remove(); openMenu = null;
}

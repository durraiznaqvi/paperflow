import { h, icon, initials, showMenu } from '../ui.js';
import { state, actions } from '../state.js';
import * as I from '../icons.js';

const NAV = [
  ['home', 'Home', I.House], ['mine', 'My documents', I.FileText], ['shared', 'Shared with me', I.Users],
  ['recent', 'Recent', I.Clock], ['starred', 'Starred', I.Star], ['trash', 'Trash', I.Trash2],
];

export function showAccountMenu(anchor) {
  showMenu(anchor, [
    { heading: 'Switch demo account' },
    ...state.users.map((u) => ({ label: u.name, icon: I.UserRound, checked: u.id === state.me.id, checkIcon: I.Check, onSelect: () => u.id !== state.me.id && actions.switchUser(u.email) })),
    { separator: true },
    { label: 'Sign out', icon: I.LogOut, onSelect: () => actions.signOut() },
  ]);
}

export function renderSidebar(el, route) {
  const me = state.me;
  const nav = h('nav', { 'aria-label': 'Workspace' }, h('ul', { class: 'nav' }, NAV.map(([key, label, ic]) =>
    h('li', {}, h('a', { class: 'nav-item' + (route === key ? ' active' : ''), href: key === 'home' ? '#/' : `#/${key}`, 'aria-current': route === key ? 'page' : null },
      icon(ic, 16), h('span', {}, label))))));

  const userBtn = h('button', { class: 'user-btn', type: 'button', 'aria-haspopup': 'menu', 'data-menu-align': 'left',
    onclick: (e) => showAccountMenu(e.currentTarget) },
  h('span', { class: 'avatar' }, initials(me.name)),
  h('span', { class: 'user-text' }, h('span', { class: 'account-name' }, me.name), h('span', { class: 'muted small' }, 'Demo account')),
  icon(I.ChevronDown, 14));

  el.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, 'P'), h('span', { class: 'brand-name' }, 'PAPERFLOW')),
    h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => actions.newDocument() }, icon(I.Plus, 16), 'New document'),
    nav, h('div', { class: 'grow' }), userBtn);
}

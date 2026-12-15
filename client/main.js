import './styles.css';
import { api, setUnauthorizedHandler } from './api.js';
import { state, actions } from './state.js';
import { h, icon, toast, closeMenu } from './ui.js';
import { Menu } from './icons.js';
import { renderLogin } from './views/login.js';
import { renderSidebar } from './views/sidebar.js';
import { renderWorkspace } from './views/workspace.js';
import { mountEditor } from './views/editor.js';

const app = document.getElementById('app');
const ROUTES = ['home', 'mine', 'shared', 'recent', 'starred', 'trash'];
let shell = null, current = null, searchTimer = null, searchEl = null, newDocId = null, navToken = 0;

function parseRoute() {
  const m = location.hash.match(/^#\/(?:doc\/(\d+)|([a-z]+))?$/);
  if (m?.[1]) return { name: 'doc', id: Number(m[1]) };
  return { name: ROUTES.includes(m?.[2]) ? m[2] : 'home' };
}

function buildShell() {
  const side = h('aside', { class: 'sidebar', id: 'sidebar' });
  const main = h('main', { class: 'main', id: 'main' });
  const scrim = h('div', { class: 'scrim', onclick: () => document.body.classList.remove('drawer-open') });
  const mobileBar = h('div', { class: 'mobile-bar' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Open navigation', onclick: () => document.body.classList.add('drawer-open') }, icon(Menu, 18)),
    h('span', { class: 'brand-name' }, 'PAPERFLOW'));
  const drop = h('div', { class: 'dropzone', hidden: true }, h('div', {}, h('strong', {}, 'Drop to import'), h('p', { class: 'muted' }, '.txt, .md or .docx, up to 2 MB')));
  shell = { side, main, drop, el: h('div', { class: 'shell' }, side, scrim, h('div', { class: 'stage' }, mobileBar, main), drop) };
  app.replaceChildren(shell.el);
}

async function refresh() {
  try {
    const { documents } = await api.list(state.query.trim());
    state.docs = documents; state.loaded = true;
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); return; }
  const r = parseRoute();
  if (r.name !== 'doc') { renderSidebar(shell.side, r.name); renderMain(r.name); }
}

function renderMain(route) {
  const active = document.activeElement;
  const keepFocus = active === searchEl;
  const pos = keepFocus ? [searchEl.selectionStart, searchEl.selectionEnd] : null;
  searchEl = renderWorkspace(shell.main, route, { onSearch, searchEl });
  if (keepFocus) { searchEl.focus(); searchEl.setSelectionRange(...pos); }
}

function onSearch(value) {
  state.query = value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refresh, 180);
}

async function route() {
  if (!state.me) return;
  const token = ++navToken;
  closeMenu(); document.body.classList.remove('drawer-open');
  const r = parseRoute();
  if (current) { await current.flush?.(); current.destroy?.(); current = null; }
  if (token !== navToken) return;
  searchEl = null;
  if (r.name === 'doc') {
    document.body.classList.add('in-editor');
    const focusTitle = newDocId === r.id; newDocId = null;
    const holder = shell.main;
    current = await mountEditor(holder, r.id, { focusTitle });
    if (token !== navToken) { current.destroy(); current = null; }
    else if (current.missing) { document.body.classList.remove('in-editor'); renderSidebar(shell.side, 'mine'); }
  } else {
    document.body.classList.remove('in-editor');
    document.title = 'PAPERFLOW';
    renderSidebar(shell.side, r.name);
    state.loaded = state.docs.length > 0 || state.loaded;
    renderMain(r.name);
    refresh();
  }
}

async function enter(user) {
  state.me = user; state.docs = []; state.loaded = false; state.query = '';
  buildShell();
  await route();
}

actions.navigate = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
actions.refresh = refresh;
actions.newDocument = async () => {
  try { const d = await api.create(); newDocId = d.id; actions.navigate(`#/doc/${d.id}`); } catch (e) { toast(e.message, 'error'); }
};
actions.switchUser = async (email) => {
  try {
    if (current) { await current.flush?.(); current.destroy?.(); current = null; }
    const u = await api.login(email);
    location.hash = '#/'; document.body.classList.remove('in-editor');
    await enter(u); toast(`Signed in as ${u.name}`);
  } catch (e) { toast(e.message, 'error'); }
};
actions.signOut = async () => {
  if (current) { await current.flush?.(); current.destroy?.(); current = null; }
  await api.logout().catch(() => {}); state.me = null; document.body.classList.remove('in-editor'); location.hash = '#/'; renderLogin(app);
};

const MAX_BYTES = 2 * 1024 * 1024;
actions.importFiles = async (files) => {
  for (const f of files) {
    const ext = f.name.toLowerCase().match(/\.(txt|md|docx)$/);
    if (!ext) { toast(`“${f.name}” is not supported. Import .txt, .md or .docx files.`, 'error'); continue; }
    if (f.size > MAX_BYTES) { toast(`“${f.name}” is larger than 2 MB.`, 'error'); continue; }
    try {
      const d = await api.import(f);
      toast(`Imported “${d.title}”`, 'success');
      if (files.length === 1) { actions.navigate(`#/doc/${d.id}`); } else await refresh();
    } catch (e) { toast(`Could not import “${f.name}”: ${e.message}`, 'error'); }
  }
};

// Drag and drop import (workspace only)
let dragDepth = 0;
const inWorkspace = () => state.me && parseRoute().name !== 'doc';
window.addEventListener('dragenter', (e) => { if (inWorkspace() && e.dataTransfer?.types?.includes('Files')) { dragDepth++; shell.drop.hidden = false; } });
window.addEventListener('dragleave', () => { if (inWorkspace() && --dragDepth <= 0) { dragDepth = 0; shell.drop.hidden = true; } });
window.addEventListener('dragover', (e) => { if (inWorkspace()) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (!inWorkspace()) return; e.preventDefault(); dragDepth = 0; shell.drop.hidden = true; actions.importFiles([...e.dataTransfer.files]); });

// Keyboard: "/" or Ctrl/Cmd+K focuses search in the workspace.
document.addEventListener('keydown', (e) => {
  if (!inWorkspace() || !searchEl) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); searchEl.focus(); searchEl.select(); }
  if (e.key === 'Escape' && document.activeElement === searchEl && searchEl.value) { searchEl.value = ''; onSearch(''); }
});

window.addEventListener('hashchange', route);
setUnauthorizedHandler(() => { if (state.me) { state.me = null; renderLogin(app, { error: 'Your session ended. Please sign in again.' }); } });

(async function boot() {
  try { state.users = await api.users(); } catch { app.replaceChildren(h('p', { class: 'boot-error' }, 'Cannot reach the server.')); return; }
  try { await enter(await api.me()); } catch { renderLogin(app); }
})();

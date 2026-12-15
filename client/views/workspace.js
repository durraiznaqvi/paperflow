import { h, icon, relTime, showMenu, confirmDialog, promptDialog, toast } from '../ui.js';
import { state, actions, SOURCE_LABEL, firstName } from '../state.js';
import { api } from '../api.js';
import { openShareDialog } from './share.js';
import * as I from '../icons.js';

const VIEWS = {
  home: { title: null },
  mine: { title: 'My documents', empty: ['No documents yet', 'Create your first document, or import a .txt, .md or .docx file.'] },
  shared: { title: 'Shared with me', empty: ['Nothing shared with you yet', 'When a teammate shares a document, it will appear here with your permission.'] },
  recent: { title: 'Recent', empty: ['Nothing recent', 'Documents you open or edit show up here, newest first.'] },
  starred: { title: 'Starred', empty: ['No starred documents', 'Star a document to keep it one click away.'] },
  trash: { title: 'Trash', empty: ['Trash is empty', 'Documents you delete wait here until you restore them or delete them permanently.'] },
};

const live = () => state.docs.filter((d) => !d.trashed);
const select = {
  mine: () => live().filter((d) => d.role === 'owner'),
  shared: () => live().filter((d) => d.role !== 'owner'),
  recent: () => live(),
  starred: () => live().filter((d) => d.starred),
  trash: () => state.docs.filter((d) => d.trashed),
};

function sharingLabel(d) {
  if (d.role === 'editor') return { text: 'Can edit', cls: 'pill-edit', ic: I.Pencil };
  if (d.role === 'viewer') return { text: 'View only', cls: 'pill-view', ic: I.Lock };
  if (d.share_count > 0) return { text: `Shared · ${d.share_count}`, cls: 'pill-shared', ic: I.Users };
  return { text: 'Private', cls: 'pill-private', ic: I.Lock };
}

async function run(fn, okMsg) {
  try { await fn(); await actions.refresh(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message, 'error'); }
}

function rowMenu(d, anchor) {
  const canEdit = d.role === 'owner' || d.role === 'editor';
  const items = d.trashed
    ? [{ label: 'Restore', icon: I.ArchiveRestore, onSelect: () => run(() => api.restore(d.id), 'Document restored') },
      { label: 'Delete permanently…', icon: I.Trash2, danger: true, onSelect: () => deleteForever(d) }]
    : [{ label: 'Open', icon: I.ExternalLink, onSelect: () => actions.navigate(`#/doc/${d.id}`) },
      canEdit && { label: 'Rename…', icon: I.Pencil, onSelect: () => rename(d) },
      { label: d.starred ? 'Remove star' : 'Star', icon: I.Star, onSelect: () => run(() => api.star(d.id, !d.starred)) },
      d.role === 'owner' && { label: 'Share…', icon: I.Share2, onSelect: async () => { const full = await api.get(d.id).catch((e) => toast(e.message, 'error')); if (full) openShareDialog(full, () => actions.refresh()); } },
      d.role === 'owner' && { separator: true },
      d.role === 'owner' && { label: 'Move to trash', icon: I.Trash2, danger: true, onSelect: () => trash(d) }];
  showMenu(anchor, items.filter(Boolean));
}

async function rename(d) {
  const t = await promptDialog({ title: 'Rename document', label: 'Document title', value: d.title });
  if (t == null || t.trim() === d.title) return;
  await run(() => api.save(d.id, { title: t }), 'Renamed');
}
async function trash(d) {
  const ok = await confirmDialog({ title: 'Move to trash?', body: `“${d.title}” will disappear for anyone it is shared with. You can restore it from the trash.`, confirmLabel: 'Move to trash', danger: true });
  if (ok) await run(() => api.trash(d.id), 'Moved to trash');
}
async function deleteForever(d) {
  const ok = await confirmDialog({ title: 'Delete permanently?', body: `“${d.title}” and its sharing settings will be deleted. This cannot be undone.`, confirmLabel: 'Delete permanently', danger: true });
  if (ok) await run(() => api.destroy(d.id), 'Document deleted');
}

function docRow(d) {
  const s = sharingLabel(d);
  const open = () => !d.trashed && actions.navigate(`#/doc/${d.id}`);
  const star = h('button', { class: 'icon-btn star' + (d.starred ? ' on' : ''), type: 'button', 'aria-pressed': String(d.starred), 'aria-label': d.starred ? `Remove star from ${d.title}` : `Star ${d.title}`,
    onclick: (e) => { e.stopPropagation(); run(() => api.star(d.id, !d.starred)); } }, icon(I.Star, 15));
  const more = h('button', { class: 'icon-btn', type: 'button', 'aria-label': `More actions for ${d.title}`, 'aria-haspopup': 'menu', 'data-menu-align': 'right',
    onclick: (e) => { e.stopPropagation(); rowMenu(d, e.currentTarget); } }, icon(I.Ellipsis, 16));
  const title = d.trashed ? h('span', { class: 'row-title' }, d.title)
    : h('a', { class: 'row-title', href: `#/doc/${d.id}`, onclick: (e) => e.stopPropagation() }, d.title);
  return h('li', { class: 'row' + (d.trashed ? ' is-trashed' : ''), onclick: open },
    h('div', { class: 'row-main' }, icon(I.FileText, 18, 'row-icon'),
      h('div', { class: 'row-text' }, title, d.excerpt ? h('span', { class: 'row-excerpt' }, d.excerpt) : h('span', { class: 'row-excerpt faint' }, 'Empty document'))),
    h('div', { class: 'cell cell-owner' }, d.role === 'owner' ? 'You' : d.owner.name),
    h('div', { class: 'cell cell-share' }, h('span', { class: `pill ${s.cls}` }, icon(s.ic, 12), s.text)),
    h('div', { class: 'cell cell-type' }, SOURCE_LABEL[d.source] || 'Document'),
    h('div', { class: 'cell cell-time' }, relTime(d.updated_at)),
    h('div', { class: 'row-actions' }, d.trashed ? null : star, more));
}

function headerRow() {
  return h('div', { class: 'rows-head', 'aria-hidden': 'true' }, h('span', { class: 'grow' }, 'Name'), h('span', { class: 'cell cell-owner' }, 'Owner'),
    h('span', { class: 'cell cell-share' }, 'Sharing'), h('span', { class: 'cell cell-type' }, 'Type'), h('span', { class: 'cell cell-time' }, 'Modified'), h('span', { class: 'row-actions' }));
}

function skeleton() {
  return h('div', { class: 'skeletons', 'aria-busy': 'true', 'aria-label': 'Loading documents' }, [0, 1, 2, 3].map(() => h('div', { class: 'skeleton' })));
}

function emptyState(title, body, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon(I.FileText, 22)), h('h3', {}, title), h('p', { class: 'muted' }, body), action);
}

function section(title, docs, { all, emptyMsg } = {}) {
  return h('section', { class: 'section' },
    h('div', { class: 'section-head' }, h('h2', {}, title), h('span', { class: 'count' }, docs.length ? String(docs.length) : ''), h('span', { class: 'grow' }),
      all && docs.length ? h('a', { class: 'link small', href: all }, 'View all') : null),
    docs.length ? h('div', {}, headerRow(), h('ul', { class: 'rows' }, docs.map(docRow))) : h('p', { class: 'section-empty muted' }, emptyMsg));
}

export function renderWorkspace(root, route, { onSearch, searchEl }) {
  const view = VIEWS[route];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const fileInput = h('input', { type: 'file', accept: '.txt,.md,.docx', multiple: true, hidden: true, onchange: (e) => { actions.importFiles([...e.target.files]); e.target.value = ''; } });

  const search = searchEl || h('input', { class: 'input search-input', type: 'search', placeholder: 'Search documents', 'aria-label': 'Search documents', value: state.query,
    oninput: (e) => onSearch(e.target.value) });

  const body = h('div', { class: 'content' });
  const searching = state.query.trim().length > 0;

  if (!state.loaded) body.append(skeleton());
  else if (route === 'home' && !searching) {
    const recent = live().slice(0, 5);
    body.append(
      section('Recent', recent, { all: '#/recent', emptyMsg: 'Documents you create or edit will appear here.' }),
      section('My documents', select.mine().slice(0, 6), { all: '#/mine', emptyMsg: 'You have not created any documents yet.' }),
      section('Shared with me', select.shared().slice(0, 6), { all: '#/shared', emptyMsg: 'Nothing has been shared with you yet.' }));
    if (!live().length) { body.replaceChildren(emptyState('Start with a blank page', 'Create a document, or import a .txt, .md or .docx file to continue where you left off.',
      h('div', { class: 'empty-actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => actions.newDocument() }, icon(I.Plus, 16), 'New document'),
        h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, icon(I.Upload, 16), 'Import file')))); }
  } else {
    const docs = (route === 'home' ? live() : select[route]());
    if (searching) {
      body.append(h('div', { class: 'section-head' }, h('h2', {}, 'Results'), h('span', { class: 'count' }, String(docs.length))));
      body.append(docs.length ? h('div', {}, headerRow(), h('ul', { class: 'rows' }, docs.map(docRow)))
        : emptyState('No matches', `Nothing in ${view.title ? view.title.toLowerCase() : 'your documents'} matches “${state.query.trim()}”.`));
    } else if (!docs.length) {
      body.append(emptyState(view.empty[0], view.empty[1], route === 'mine' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => actions.newDocument() }, icon(I.Plus, 16), 'New document') : null));
    } else {
      if (route === 'trash') body.append(h('p', { class: 'muted small trash-note' }, 'Only you can see documents in the trash. Collaborators lose access until you restore them.'));
      body.append(headerRow(), h('ul', { class: 'rows' }, docs.map(docRow)));
    }
  }

  root.replaceChildren(
    h('header', { class: 'page-head' },
      h('div', { class: 'page-title' }, route === 'home'
        ? [h('h1', {}, `${greeting}, ${firstName(state.me.name)}`), h('p', { class: 'muted' }, 'Your team’s workspace for better thinking.')]
        : [h('h1', {}, view.title)]),
      h('div', { class: 'page-tools' },
        h('label', { class: 'search' }, icon(I.Search, 15), search, h('kbd', { class: 'kbd' }, '/')),
        h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, icon(I.Upload, 16), h('span', { class: 'hide-sm' }, 'Import')),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => actions.newDocument() }, icon(I.Plus, 16), h('span', { class: 'hide-sm' }, 'New document')),
        fileInput)),
    body,
    h('p', { class: 'foot muted small' }, 'Import supports .txt, .md and .docx files up to 2 MB. You can also drop files anywhere on this page.'));
  return search;
}

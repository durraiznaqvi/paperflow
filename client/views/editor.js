import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
import { h, icon, initials, relTime, toast } from '../ui.js';
import { state, actions } from '../state.js';
import { api } from '../api.js';
import { openShareDialog } from './share.js';
import { showAccountMenu } from './sidebar.js';
import * as I from '../icons.js';

const AUTOSAVE_MS = 800;
const POLL_MS = 8000;

// Mounts the editor for one document and returns { destroy }. Saves are debounced, sent one at a
// time, and carry the version we last saw so a concurrent edit is reported instead of overwritten.
export async function mountEditor(root, id, { focusTitle = false } = {}) {
  root.replaceChildren(h('div', { class: 'editor-loading muted' }, 'Opening document…'));
  let doc;
  try { doc = await api.get(id); } catch (e) {
    root.replaceChildren(h('div', { class: 'editor-missing' }, h('h1', {}, e.status === 404 ? 'Document not found' : 'Could not open document'),
      h('p', { class: 'muted' }, e.status === 404 ? 'It may have been deleted, or it has not been shared with you.' : e.message),
      h('a', { class: 'btn', href: '#/' }, icon(I.ArrowLeft, 16), 'Back to workspace')));
    return { missing: true, destroy() {}, flush: async () => {} };
  }

  let base = doc.updated_at;
  let role = doc.role;
  let dirty = { title: false, content: false };
  let timer = null, saving = false, queued = false, conflict = null, destroyed = false;
  const canEdit = () => role === 'owner' || role === 'editor';

  // ---------- chrome ----------
  const status = h('span', { class: 'save-status', 'aria-live': 'polite' });
  const meta = h('span', { class: 'muted small doc-meta' });
  const words = h('span', { class: 'muted small' });
  const titleInput = h('input', { class: 'doc-title', type: 'text', value: doc.title, maxlength: 120, 'aria-label': 'Document title', placeholder: 'Untitled document' });
  const banner = h('div', { class: 'banner', hidden: true, role: 'alert' });
  const starBtn = h('button', { class: 'icon-btn', type: 'button', onclick: toggleStar });
  const roleBadge = h('span', { class: 'pill' });
  const shareBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { await flush(); openShareDialog({ ...doc, title: titleInput.value }, (s) => { doc.share_count = s.length; renderMeta(); actions.refresh(); }); } }, icon(I.Share2, 15), 'Share');
  const surface = h('div', { class: 'editor-surface' });

  const btns = [];
  function tb(def, label, shortcut, run, isActive) {
    const b = h('button', { class: 'tb-btn', type: 'button', title: shortcut ? `${label} (${shortcut})` : label, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: () => run() }, icon(def, 16));
    btns.push({ b, isActive }); return b;
  }
  const sep = () => h('span', { class: 'tb-sep', 'aria-hidden': 'true' });
  let editor;
  const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Formatting' });
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const chain = () => editor.chain().focus();

  toolbar.append(
    tb(I.Undo2, 'Undo', `${mod}Z`, () => chain().undo().run(), null), tb(I.Redo2, 'Redo', `${mod}Shift+Z`, () => chain().redo().run(), null), sep(),
    tb(I.Pilcrow, 'Normal text', `${mod}Alt+0`, () => chain().setParagraph().run(), () => editor.isActive('paragraph') && !editor.isActive('bulletList') && !editor.isActive('orderedList')),
    tb(I.Heading1, 'Heading 1', `${mod}Alt+1`, () => chain().toggleHeading({ level: 1 }).run(), () => editor.isActive('heading', { level: 1 })),
    tb(I.Heading2, 'Heading 2', `${mod}Alt+2`, () => chain().toggleHeading({ level: 2 }).run(), () => editor.isActive('heading', { level: 2 })), sep(),
    tb(I.Bold, 'Bold', `${mod}B`, () => chain().toggleBold().run(), () => editor.isActive('bold')),
    tb(I.Italic, 'Italic', `${mod}I`, () => chain().toggleItalic().run(), () => editor.isActive('italic')),
    tb(I.Underline, 'Underline', `${mod}U`, () => chain().toggleUnderline().run(), () => editor.isActive('underline')), sep(),
    tb(I.List, 'Bulleted list', `${mod}Shift+8`, () => chain().toggleBulletList().run(), () => editor.isActive('bulletList')),
    tb(I.ListOrdered, 'Numbered list', `${mod}Shift+7`, () => chain().toggleOrderedList().run(), () => editor.isActive('orderedList')), sep(),
    tb(I.AlignLeft, 'Align left', `${mod}Shift+L`, () => chain().setTextAlign('left').run(), () => editor.isActive({ textAlign: 'left' })),
    tb(I.AlignCenter, 'Align center', `${mod}Shift+E`, () => chain().setTextAlign('center').run(), () => editor.isActive({ textAlign: 'center' })),
    tb(I.AlignRight, 'Align right', `${mod}Shift+R`, () => chain().setTextAlign('right').run(), () => editor.isActive({ textAlign: 'right' })));

  const back = h('a', { class: 'btn btn-ghost', href: '#/mine', 'aria-label': 'Back to workspace' }, icon(I.ArrowLeft, 16), h('span', { class: 'hide-sm' }, 'Workspace'));
  root.replaceChildren(
    h('header', { class: 'editor-bar' }, back, h('span', { class: 'grow' }), status, starBtn, roleBadge, shareBtn,
      h('button', { class: 'avatar sm avatar-btn', type: 'button', title: `${state.me.name} \u00b7 switch account`, 'aria-label': 'Switch account', 'aria-haspopup': 'menu', 'data-menu-align': 'right', onclick: (e) => showAccountMenu(e.currentTarget) }, initials(state.me.name))),
    banner, toolbar,
    h('div', { class: 'canvas' }, h('article', { class: 'sheet' }, titleInput, meta, surface)),
    h('footer', { class: 'editor-foot' }, words, h('span', { class: 'grow' }), h('span', { class: 'muted small hide-sm' }, 'Changes save automatically')));

  editor = new Editor({
    element: surface,
    editable: canEdit(),
    content: doc.content || '',
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2] }, code: false, codeBlock: false, strike: false, horizontalRule: false, link: false, trailingNode: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Start writing…' }),
    ],
    editorProps: { attributes: { class: 'prose', 'aria-label': 'Document content', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: () => { if (!canEdit()) return; dirty.content = true; schedule(); updateWords(); },
    onTransaction: () => refreshToolbar(),
  });

  // ---------- rendering helpers ----------
  function refreshToolbar() { for (const { b, isActive } of btns) { const on = isActive ? isActive() : false; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }
  function updateWords() {
    const t = editor.getText().trim();
    const n = t ? t.split(/\s+/).length : 0;
    words.textContent = `${n.toLocaleString()} ${n === 1 ? 'word' : 'words'}`;
  }
  function renderMeta() {
    const by = doc.updated_by ? (doc.updated_by === state.me.name ? 'you' : doc.updated_by) : null;
    meta.textContent = `${role === 'owner' ? 'Owned by you' : `Owned by ${doc.owner.name}`} · Last edited ${relTime(base)}${by ? ` by ${by}` : ''}`;
  }
  function renderRole() {
    editor.setEditable(canEdit());
    titleInput.readOnly = !canEdit();
    toolbar.classList.toggle('disabled', !canEdit());
    toolbar.querySelectorAll('button').forEach((b) => { b.disabled = !canEdit(); });
    shareBtn.hidden = role !== 'owner';
    roleBadge.hidden = role === 'owner';
    roleBadge.className = `pill ${role === 'editor' ? 'pill-edit' : 'pill-view'}`;
    roleBadge.replaceChildren(icon(role === 'editor' ? I.Pencil : I.Lock, 12), role === 'editor' ? 'Can edit' : 'View only');
    if (!canEdit() && !conflict) showBanner(`You have view-only access to this document. Ask ${doc.owner.name} for edit access.`);
    else if (!conflict) banner.hidden = true;
  }
  function renderStar() {
    starBtn.className = 'icon-btn star' + (doc.starred ? ' on' : '');
    starBtn.setAttribute('aria-pressed', String(doc.starred));
    starBtn.setAttribute('aria-label', doc.starred ? 'Remove star' : 'Star document');
    starBtn.title = doc.starred ? 'Remove star' : 'Star document';
    starBtn.replaceChildren(icon(I.Star, 16));
  }
  function setStatus(kind, extra) {
    status.className = `save-status ${kind}`;
    const map = { saved: [I.Check, 'Saved'], saving: [I.LoaderCircle, 'Saving…'], pending: [I.Pencil, 'Unsaved changes'], error: [I.CircleAlert, 'Not saved'], conflict: [I.CircleAlert, 'Paused'] };
    const [ic, text] = map[kind];
    status.replaceChildren(icon(ic, 14, kind === 'saving' ? 'spin' : ''), h('span', {}, text));
    if (kind === 'error') status.append(h('button', { class: 'link small', type: 'button', onclick: () => save() }, 'Retry'), h('span', { class: 'sr-only' }, extra || ''));
  }
  function showBanner(text, actionsEl) { banner.replaceChildren(...[h('span', {}, text), actionsEl].filter(Boolean)); banner.hidden = false; }

  // ---------- saving ----------
  function schedule() { setStatus('pending'); clearTimeout(timer); timer = setTimeout(save, AUTOSAVE_MS); }
  async function save() {
    clearTimeout(timer);
    if (destroyed || conflict || !canEdit() || (!dirty.title && !dirty.content)) return;
    if (saving) { queued = true; return; }
    const patch = { base };
    const sent = { ...dirty };
    if (sent.title) patch.title = titleInput.value;
    if (sent.content) patch.content = editor.getHTML();
    dirty = { title: false, content: false };
    saving = true; setStatus('saving');
    let failed = false;
    try {
      const res = await api.save(id, patch);
      base = res.updated_at; doc.updated_by = res.updated_by; doc.title = res.title;
      renderMeta();
      if (!dirty.title && !dirty.content) setStatus('saved');
      actions.refresh();
    } catch (e) {
      failed = true;
      dirty = { title: dirty.title || sent.title, content: dirty.content || sent.content };
      if (e.status === 409 && e.data?.conflict) onConflict(e.data.current);
      else if (e.status === 403 || e.status === 404) { setStatus('error'); toast(e.message, 'error'); }
      else { setStatus('error'); toast(`Could not save: ${e.message}`, 'error'); }
    } finally {
      saving = false; queued = false;
      // Edits typed while the request was in flight are saved next; a failed save waits for Retry.
      if (!failed && !conflict && !destroyed && (dirty.title || dirty.content)) timer = setTimeout(save, 200);
    }
  }
  function onConflict(current) {
    conflict = current; setStatus('conflict');
    showBanner(`${current.updated_by || 'Someone'} saved changes while you were editing. Your edits are not saved yet.`, h('span', { class: 'banner-actions' },
      h('button', { class: 'btn btn-sm', type: 'button', onclick: loadLatest }, 'Load latest (discard mine)'),
      h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: keepMine }, 'Keep mine')));
  }
  function applyRemote(remote) {
    base = remote.updated_at; doc = { ...doc, ...remote };
    role = remote.role; titleInput.value = remote.title;
    editor.commands.setContent(remote.content || '', { emitUpdate: false });
    dirty = { title: false, content: false }; renderMeta(); renderRole(); renderStar(); updateWords();
  }
  function loadLatest() { const c = conflict; conflict = null; banner.hidden = true; applyRemote(c); setStatus('saved'); }
  function keepMine() { base = conflict.updated_at; conflict = null; banner.hidden = true; dirty = { title: true, content: true }; save(); }

  async function flush() { if (dirty.title || dirty.content) await save(); else while (saving) await new Promise((r) => setTimeout(r, 30)); }
  async function toggleStar() {
    try { const r = await api.star(id, !doc.starred); doc.starred = r.starred; renderStar(); actions.refresh(); } catch (e) { toast(e.message, 'error'); }
  }

  // Remote changes: poll while nothing local is pending, and adopt role changes made by the owner.
  const poll = setInterval(async () => {
    if (destroyed || document.hidden || saving || dirty.title || dirty.content || conflict) return;
    try {
      const remote = await api.get(id);
      if (remote.updated_at !== base || remote.role !== role) { const had = role; applyRemote(remote); if (had !== role) toast(role === 'viewer' ? 'Your access was changed to view-only.' : 'Your access was changed to editing.'); }
    } catch (e) {
      if (e.status === 404) { clearInterval(poll); showBanner('This document is no longer available to you.', h('a', { class: 'btn btn-sm', href: '#/' }, 'Back to workspace')); editor.setEditable(false); }
    }
  }, POLL_MS);

  // Best-effort save when the tab is hidden or closed.
  const beacon = () => {
    if (!canEdit() || conflict || (!dirty.title && !dirty.content)) return;
    const patch = { base };
    if (dirty.title) patch.title = titleInput.value;
    if (dirty.content) patch.content = editor.getHTML();
    api.save(id, patch, { keepalive: true }).catch(() => {});
    dirty = { title: false, content: false };
  };
  const onVis = () => { if (document.visibilityState === 'hidden') beacon(); };
  window.addEventListener('pagehide', beacon);
  document.addEventListener('visibilitychange', onVis);

  titleInput.addEventListener('input', () => { if (!canEdit()) return; dirty.title = true; schedule(); });
  titleInput.addEventListener('blur', () => { if (dirty.title) save(); });
  titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); editor.commands.focus('start'); } });
  const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); toast('Saved'); } };
  document.addEventListener('keydown', onKey);

  renderMeta(); renderRole(); renderStar(); updateWords(); refreshToolbar(); setStatus('saved');
  document.title = `${doc.title} · PAPERFLOW`;
  if (focusTitle && canEdit()) { titleInput.focus(); titleInput.select(); } else if (canEdit() && !doc.content) editor.commands.focus('end');

  return {
    flush,
    destroy() {
      destroyed = true; clearTimeout(timer); clearInterval(poll);
      window.removeEventListener('pagehide', beacon); document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onKey);
      editor.destroy();
    },
  };
}

import { h, icon, initials, toast } from '../ui.js';
import { state } from '../state.js';
import { api } from '../api.js';
import * as I from '../icons.js';

// Share dialog: owner, collaborators with roles, and a user picker. Every change is persisted
// by the server; the dialog re-renders from the server's response.
export async function openShareDialog(doc, onChange = () => {}) {
  let shares = [];
  try { shares = await api.shares(doc.id); } catch (e) { return toast(e.message, 'error'); }

  const list = h('ul', { class: 'people' });
  const picker = h('input', { class: 'input', type: 'text', placeholder: 'Add a person by name or email', 'aria-label': 'Add a person', autocomplete: 'off' });
  const roleSel = h('select', { class: 'select', 'aria-label': 'Permission for new person' },
    h('option', { value: 'editor' }, 'Can edit'), h('option', { value: 'viewer' }, 'Can view'));
  const suggestions = h('ul', { class: 'suggest', role: 'listbox', hidden: true });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });

  const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'sh-title' },
    h('div', { class: 'dialog-body' },
      h('div', { class: 'dialog-head' }, h('h2', { id: 'sh-title', class: 'dialog-title' }, `Share “${doc.title}”`),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, icon(I.X, 16))),
      h('div', { class: 'share-add' }, h('div', { class: 'picker' }, picker, suggestions), roleSel),
      err, list,
      h('p', { class: 'muted small' }, 'People you add can see this document under “Shared with me”. Only you can change sharing or move it to the trash.')));
  dlg.addEventListener('close', () => dlg.remove());

  const showErr = (m) => { err.textContent = m || ''; err.hidden = !m; };
  const personRow = (u, right) => h('li', { class: 'person' }, h('span', { class: 'avatar sm' }, initials(u.name)),
    h('span', { class: 'person-text' }, h('span', { class: 'account-name' }, u.name), h('span', { class: 'muted small' }, u.email)), right);

  function render() {
    list.replaceChildren(
      personRow(doc.owner, h('span', { class: 'role-static muted' }, 'Owner')),
      ...shares.map((s) => personRow(s, h('span', { class: 'person-actions' },
        h('select', { class: 'select select-sm', 'aria-label': `Permission for ${s.name}`, onchange: (e) => grant(s.email, e.target.value) },
          h('option', { value: 'editor', selected: s.role === 'editor' }, 'Can edit'), h('option', { value: 'viewer', selected: s.role === 'viewer' }, 'Can view')),
        h('button', { class: 'icon-btn', type: 'button', title: `Remove ${s.name}`, 'aria-label': `Remove ${s.name}`, onclick: () => revoke(s) }, icon(I.X, 15))))));
    renderSuggestions();
  }
  function candidates() {
    const taken = new Set([state.me.email, ...shares.map((s) => s.email)]);
    const q = picker.value.trim().toLowerCase();
    return state.users.filter((u) => !taken.has(u.email) && (!q || u.name.toLowerCase().includes(q) || u.email.includes(q)));
  }
  function renderSuggestions() {
    const c = candidates();
    suggestions.replaceChildren(...c.map((u) => h('li', { role: 'option' }, h('button', { class: 'suggest-item', type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => grant(u.email, roleSel.value, true) },
      h('span', { class: 'avatar sm' }, initials(u.name)), h('span', { class: 'person-text' }, h('span', { class: 'account-name' }, u.name), h('span', { class: 'muted small' }, u.email))))));
    if (!c.length) suggestions.replaceChildren(h('li', { class: 'suggest-empty muted small' }, picker.value ? 'No matching people.' : 'Everyone already has access.'));
  }
  async function grant(email, role, clear) {
    showErr('');
    try { shares = await api.share(doc.id, email, role); if (clear) picker.value = ''; suggestions.hidden = true; render(); onChange(shares); toast('Sharing updated'); }
    catch (e) { showErr(e.message); }
  }
  async function revoke(s) {
    showErr('');
    try { shares = await api.unshare(doc.id, s.user_id); render(); onChange(shares); toast(`Removed ${s.name}`); } catch (e) { showErr(e.message); }
  }
  picker.addEventListener('focus', () => { suggestions.hidden = false; renderSuggestions(); });
  picker.addEventListener('input', () => { suggestions.hidden = false; renderSuggestions(); });
  picker.addEventListener('blur', () => setTimeout(() => { suggestions.hidden = true; }, 120));
  picker.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const c = candidates()[0]; if (c) grant(c.email, roleSel.value, true); } });

  document.body.append(dlg);
  render(); dlg.showModal(); picker.blur();
}

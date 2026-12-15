import { h, initials } from '../ui.js';
import { state, actions } from '../state.js';

export function renderLogin(root, { error } = {}) {
  root.replaceChildren(
    h('main', { class: 'login' },
      h('section', { class: 'login-panel' },
        h('div', { class: 'brand brand-lg' }, h('span', { class: 'brand-mark' }, 'P'), h('span', { class: 'brand-name' }, 'PAPERFLOW')),
        h('h1', { class: 'login-title' }, 'Your team’s workspace for better thinking.'),
        h('p', { class: 'muted' }, 'Choose a demo account to continue. Sign in as one person, share a document, then switch to another to see what they can access.'),
        error ? h('p', { class: 'form-error', role: 'alert' }, error) : null,
        h('ul', { class: 'account-list' }, state.users.map((u) =>
          h('li', {}, h('button', { class: 'account', type: 'button', onclick: () => actions.switchUser(u.email) },
            h('span', { class: 'avatar' }, initials(u.name)),
            h('span', { class: 'account-text' }, h('span', { class: 'account-name' }, u.name), h('span', { class: 'muted small' }, u.email)))))),
        h('p', { class: 'notice small' }, 'Demo sign-in: these accounts have no passwords and exist only so reviewers can test ownership and sharing. This is not production authentication.'))));
}

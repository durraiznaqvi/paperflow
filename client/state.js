// Shared client state and the few cross-view actions main.js wires up at startup.
export const state = { me: null, users: [], docs: [], loaded: false, query: '' };
export const actions = {
  navigate: (_hash) => {},
  refresh: async () => {},
  switchUser: async (_email) => {},
  signOut: async () => {},
  newDocument: async () => {},
  importFiles: async (_files) => {},
};

export const SOURCE_LABEL = { document: 'Document', md: 'Markdown import', txt: 'Text import', docx: 'Word import' };
export const firstName = (name) => name.split(' ')[0];

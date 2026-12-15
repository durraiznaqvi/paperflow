'use strict';
const sanitizeHtml = require('sanitize-html');
const mammoth = require('mammoth');

// Whitelist of tags the editor can produce. Everything else (scripts, iframes,
// event handlers, inline styles) is stripped on every write path.
const SANITIZE_OPTS = {
  allowedTags: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'blockquote', 'div'],
  // Only text alignment survives, and only as an inline style on block elements.
  allowedAttributes: { p: ['style'], h1: ['style'], h2: ['style'], h3: ['style'] },
  allowedStyles: { '*': { 'text-align': [/^(left|center|right|justify)$/] } },
  disallowedTagsMode: 'discard',
  // Canonical form: browsers emit <b>/<i>; store <strong>/<em> so content is consistent.
  transformTags: { b: 'strong', i: 'em' },
};

const MAX_CONTENT_BYTES = 1_000_000;

function sanitize(html) {
  return sanitizeHtml(String(html ?? ''), SANITIZE_OPTS);
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inlineMd(s) {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>');
}

// Small, deliberate Markdown subset: headings, bold/italic, bullet and numbered
// lists, paragraphs. Anything else is kept as readable text.
function markdownToHtml(md) {
  const out = [];
  let list = null; // 'ul' | 'ol'
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inlineMd).join('<br>')}</p>`); para.length = 0; } };

  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      flushPara(); closeList();
      const level = Math.min(m[1].length, 3);
      out.push(`<h${level}>${inlineMd(m[2])}</h${level}>`);
    } else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
      out.push(`<li>${inlineMd(m[1])}</li>`);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara();
      if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
      out.push(`<li>${inlineMd(m[1])}</li>`);
    } else {
      closeList();
      para.push(line);
    }
  }
  flushPara(); closeList();
  return out.join('');
}

function textToHtml(text) {
  return text.replace(/\r\n?/g, '\n').split(/\n{2,}/).filter((b) => b.trim())
    .map((b) => `<p>${escapeHtml(b).replace(/\n/g, '<br>')}</p>`).join('');
}

const SUPPORTED = ['.txt', '.md', '.docx'];

async function importFile(originalName, buffer) {
  const lower = originalName.toLowerCase();
  const ext = SUPPORTED.find((e) => lower.endsWith(e));
  if (!ext) {
    const err = new Error(`Unsupported file type. Supported: ${SUPPORTED.join(', ')}`);
    err.status = 415;
    throw err;
  }
  let html;
  if (ext === '.docx') {
    try {
      html = (await mammoth.convertToHtml({ buffer })).value;
    } catch {
      const err = new Error('Could not read this .docx file. It may be corrupted.');
      err.status = 422;
      throw err;
    }
  } else if (ext === '.md') {
    html = markdownToHtml(buffer.toString('utf8'));
  } else {
    html = textToHtml(buffer.toString('utf8'));
  }
  const title = originalName.replace(/\.[^.]+$/, '').slice(0, 120) || 'Imported document';
  return { title, content: sanitize(html), source: ext.slice(1) };
}

function htmlToText(html) {
  const spaced = String(html ?? '').replace(/<\/(p|h[1-6]|li|blockquote|div)>|<br\s*\/?>/gi, ' ');
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

module.exports = { htmlToText, sanitize, importFile, markdownToHtml, textToHtml, SUPPORTED, MAX_CONTENT_BYTES };

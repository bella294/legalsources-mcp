import { isDate } from './schema.mjs';

const voidElement = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;

function hasHiddenAttribute(attributes) {
  // Consume attribute values so title="a hidden word", class=hidden and
  // data-hidden do not suppress a visible passage.
  const attribute = /([^\s=/>]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?/g;
  for (const [, name] of attributes.matchAll(attribute)) {
    if (name.toLowerCase() === 'hidden') return true;
  }
  return false;
}

// A presence check, never an HTML renderer. Inspect only text outside markup.
// Keep the original API string intact for the caller and the digest.
export function hasText(value) {
  if (typeof value !== 'string' || !value.isWellFormed()) return false;
  const visible = part => /[\p{L}\p{N}]/u.test(part
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/&(?:#(?:x[\da-f]+|\d+);?|[a-z][a-z\d]*;|nbsp|shy)/gi, ''));
  const suppressed = [];
  let start = 0;
  while (start < value.length) {
    const open = value.indexOf('<', start);
    if (open < 0) return !suppressed.length && visible(value.slice(start));
    if (!suppressed.length && visible(value.slice(start, open))) return true;
    if (value.startsWith('<!--', open)) {
      const end = value.indexOf('-->', open + 4);
      if (end < 0) return false;
      start = end + 3;
      continue;
    }
    // A quoted attribute can itself contain '>'.
    let quote;
    let end = open + 1;
    for (; end < value.length; end++) {
      const c = value[end];
      if (quote) {
        if (c === quote) quote = undefined;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (end === value.length) return false;
    const tag = value.slice(open + 1, end);
    start = end + 1;
    const match = /^(\/?)([a-z][^\s/]*)/i.exec(tag);
    if (!match) continue;
    const name = match[2].toLowerCase();
    if (match[1]) {
      if (suppressed.at(-1) === name) suppressed.pop();
    } else if (/^(?:script|style|title|noscript)$/.test(name)) {
      // Ignore apparent tags inside raw text, including fake closing tags.
      const close = new RegExp('</' + name + '\\s*>', 'ig');
      close.lastIndex = start;
      if (!close.test(value)) return false;
      start = close.lastIndex;
    } else if (!voidElement.test(name) && (name === 'template' || name === 'head'
        || suppressed.at(-1) === name || hasHiddenAttribute(tag.slice(name.length)))) {
      // Nested elements with the same name must close before their parent.
      suppressed.push(name);
    }
  }
  return false;
}

// Dates are day boundaries, not instants to round. Never infer a unit from
// proximity to the requested day. Reject any epoch that could also be seconds
// in years 0001..9999. This intentionally excludes some early millisecond dates.
export function calendarDay(value) {
  if (isDate(value)) return value;
  if (typeof value === 'string') {
    const iso = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0{1,9})?(?:Z|\+00:00)$/.exec(value);
    if (iso) return isDate(iso[1]) ? iso[1] : null;
    if (!/^-?[1-9]\d{0,14}$/.test(value)) return null;
    value = Number(value);
  }
  if (!Number.isSafeInteger(value) || value % 86_400_000 !== 0
      || (value >= -62_135_596_800 && value <= 253_402_300_799)
      || value < -62_135_596_800_000 || value > 253_402_300_799_999) return null;
  return new Date(value).toISOString().slice(0, 10);
}

export const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const keysOnly = (obj, allowed) => object(obj) && Object.keys(obj).every(k => allowed.includes(k));
const workUri = /^https?:\/\/publications\.europa\.eu\/resource\/cellar\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const xsdString = 'http://www.w3.org/2001/XMLSchema#string';

// Validate the SELECT envelope even for empty bindings. CELLAR also supplies
// the optional link array and Virtuoso's boolean ordered/distinct flags.
export function bindings(data) {
  if (!keysOnly(data, ['head', 'results'])) return null;
  const { head, results } = data;
  if (!keysOnly(head, ['vars', 'link']) || !Array.isArray(head.vars)
      || head.vars.length !== 2 || !head.vars.includes('work') || !head.vars.includes('celex')
      || ('link' in head && (!Array.isArray(head.link)
        || !head.link.every(link => typeof link === 'string' && URL.canParse(link))))
      || !keysOnly(results, ['bindings', 'ordered', 'distinct'])
      || ['ordered', 'distinct'].some(k => k in results && typeof results[k] !== 'boolean')
      || !Array.isArray(results.bindings)) return null;
  return results.bindings;
}

export function exactWork(row, requested) {
  if (!keysOnly(row, ['work', 'celex'])) return false;
  const { work, celex } = row;
  return keysOnly(work, ['type', 'value']) && work.type === 'uri'
    && typeof work.value === 'string' && workUri.test(work.value)
    && keysOnly(celex, ['type', 'value', 'datatype']) && celex.type === 'literal'
    && celex.datatype === xsdString && celex.value === requested;
}

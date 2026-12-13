import { createHash } from 'node:crypto';
import { bindings, calendarDay, exactWork, hasText, object } from './evidence.mjs';
import { caseId, ecli, isDate, valid } from './schema.mjs';
import { LookupError, transport } from './transport.mjs';

const providers = new Map([
  ['eu_act', 'CELLAR / Publications Office of the European Union'],
  ['fr_article', 'Légifrance / DILA'],
  ['fr_decision', 'Judilibre / Cour de cassation']
]);
const unknown = reason => ({ status: 'indeterminate', evidence: 'none', reason });
const absent = () => ({ status: 'not_confirmed', evidence: 'none', reason: 'no_match_in_queried_corpus' });
const decisionId = id => typeof id === 'string' && caseId.test(id);

function textResult(text, metadata) {
  // Hash exactly what was returned, before any formatting by the client.
  return {
    status: 'confirmed', evidence: 'api_text', ...metadata, text,
    sha256: createHash('sha256').update(text, 'utf8').digest('hex')
  };
}

async function eu({ celex }, call) {
  // CELEX has already passed the strict input grammar. LIMIT 2 detects ambiguity.
  const query = [
    'PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>',
    'SELECT DISTINCT ?work ?celex WHERE {',
    '  VALUES ?celex { "' + celex + '"^^<http://www.w3.org/2001/XMLSchema#string> }',
    '  ?work cdm:resource_legal_id_celex ?celex .',
    '} LIMIT 2'
  ].join('\n');
  const data = await call('eu', query);
  const rows = bindings(data);
  if (!Array.isArray(rows)) return unknown('invalid_response');
  if (rows.length === 0) return absent();
  if (rows.length !== 1) return unknown('ambiguous_work');
  if (!exactWork(rows[0], celex)) return unknown('unexpected_work');
  const { work } = rows[0];
  return {
    status: 'confirmed', evidence: 'metadata', celex, work: work.value,
    url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:' + celex
  };
}

function articleQuery({ code, number, date }) {
  return {
    fond: 'CODE_DATE',
    recherche: {
      champs: [{
        typeChamp: 'NUM_ARTICLE', operateur: 'ET',
        criteres: [{ typeRecherche: 'EXACTE', valeur: number, operateur: 'ET' }]
      }],
      filtres: [
        { facette: 'NOM_CODE', valeurs: [code] },
        { facette: 'DATE_VERSION', singleDate: Date.parse(date) }
      ],
      pageNumber: 1, pageSize: 10, typePagination: 'ARTICLE', sort: 'PERTINENCE', operateur: 'ET'
    }
  };
}

async function article(input, call) {
  const { code, number, date } = input;
  const search = await call('articleSearch', articleQuery(input));
  if (!Array.isArray(search?.results)) return unknown('invalid_response');
  if (!search.results.length && search.totalArticleResultNumber === 0) return absent();
  if (search.totalArticleResultNumber !== 1 || search.results.length !== 1) {
    return unknown('ambiguous_or_incomplete_search');
  }
  const sections = search.results[0]?.sections;
  if (!Array.isArray(sections) || sections.some(s => !Array.isArray(s?.extracts))) {
    return unknown('invalid_response');
  }
  const hits = sections.flatMap(section => section.extracts);
  const id = hits[0]?.id;
  if (hits.length !== 1 || hits[0]?.num !== number
      || typeof id !== 'string' || !/^LEGIARTI\d{12}$/.test(id)) {
    return unknown('unresolved_article');
  }
  const a = (await call('articleText', { id }))?.article;
  if (a?.id !== id || a.num !== number || !Array.isArray(a.textTitles)
      || !a.textTitles.length || !a.textTitles.every(t => t?.titre === code)
      || !hasText(a.texte)) return unknown('identity_or_text_unresolved');
  const start = calendarDay(a.dateDebut);
  const end = calendarDay(a.dateFin);
  if (!isDate(start) || !isDate(end) || date < start || date >= end) {
    return unknown('version_unresolved');
  }
  return textResult(a.texte, {
    id, code, number, as_of: date, valid_from: start, valid_until_exclusive: end,
    url: 'https://www.legifrance.gouv.fr/codes/article_lc/' + id
  });
}

// Judilibre may include local registry numbers alongside a pourvoi.
function validCase(item) {
  const number = n => typeof n === 'string' && n.length <= 50 && n === n.trim()
    && /\d/.test(n) && /^[A-Za-z0-9][A-Za-z0-9 ./-]*$/.test(n);
  return object(item) && decisionId(item.id)
    && (item.decision_date == null || isDate(item.decision_date))
    && (item.ecli == null || (typeof item.ecli === 'string' && ecli.test(item.ecli)
      && (!item.decision_date || item.ecli.split(':')[3] === item.decision_date.slice(0, 4))))
    && (item.number == null || number(item.number))
    && (item.numbers == null || (Array.isArray(item.numbers) && item.numbers.every(number)));
}

// A joined case can have different lead numbers or a shorter list on
// either endpoint. All identifiers in the shorter list must be accounted for.
function consistentNumbers(hit, record) {
  const numbers = item => {
    const ids = new Set(item.numbers);
    if (item.number != null) ids.add(item.number);
    return ids;
  };
  const a = numbers(hit);
  const b = numbers(record);
  const [shorter, longer] = a.size <= b.size ? [a, b] : [b, a];
  for (const id of shorter) {
    if (!longer.has(id)) return false;
  }
  return true;
}

async function decision({ reference }, call) {
  const byId = decisionId(reference);
  const matches = item => byId ? item.id === reference
    : reference.startsWith('ECLI:') ? item.ecli === reference
    : item.number === reference || item.numbers?.includes(reference);
  let hit;
  if (!byId) {
    const data = await call('caseSearch', { query: reference, operator: 'exact', page_size: 20 });
    if (!Array.isArray(data?.results) || data.total !== data.results.length || data.total > 20
        || (data.next_page != null && data.next_page !== false)
        || (data.relaxed !== undefined && data.relaxed !== false)
        || !data.results.every(validCase)) return unknown('incomplete_search');
    if (!data.results.length) return absent();
    const exact = data.results.filter(matches);
    if (exact.length !== 1) return unknown('no_unique_exact_match');
    [hit] = exact;
  }
  const id = hit?.id ?? reference;
  const record = await call('caseText', { id });
  if (!validCase(record) || record.id !== id || !matches(record) || !isDate(record.decision_date)
      || (hit && !consistentNumbers(hit, record))
      || ['ecli', 'decision_date'].some(k => hit?.[k] != null && hit[k] !== record[k])
      || !hasText(record.text)) return unknown('identity_or_text_unresolved');
  return textResult(record.text, {
    id, reference, date: record.decision_date, ecli: record.ecli ?? null,
    number: record.number ?? null, url: 'https://www.courdecassation.fr/decision/' + id
  });
}

export function createLookup(call = transport()) {
  return async (name, args, signal) => {
    const request = async (route, payload) => {
      if (signal?.aborted) throw new LookupError('cancelled');
      const data = await call(route, payload, signal);
      if (signal?.aborted) throw new LookupError('cancelled');
      return data;
    };
    let result;
    try {
      if (!valid(name, args)) result = unknown('invalid_arguments');
      else if (name === 'fr_article') result = await article(args, request);
      else if (name === 'fr_decision') result = await decision(args, request);
      else result = await eu(args, request);
    } catch (error) {
      // Never return raw HTTP bodies, stack traces, secrets or exception strings.
      const reason = error instanceof LookupError ? error.message : 'network_or_schema_error';
      result = unknown(signal?.aborted && signal.reason?.name === 'TimeoutError' ? 'timeout' : reason);
      if (error instanceof LookupError && Number.isSafeInteger(error.retryAfter)) result.retry_after_seconds = error.retryAfter;
    }
    return {
      source: providers.get(name) ?? null, checked_at: new Date().toISOString(),
      linked_page_read: false, applicability_assessed: false, ...result
    };
  };
}

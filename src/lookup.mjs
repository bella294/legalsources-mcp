import { createHash } from 'node:crypto';
import { isDate, valid } from './schema.mjs';
import { LookupError, transport } from './transport.mjs';

const providers = new Map([
  ['eu_act', 'CELLAR / Publications Office of the European Union'],
  ['fr_article', 'Légifrance / DILA'],
  ['fr_decision', 'Judilibre / Cour de cassation']
]);
const unknown = reason => ({ status: 'indeterminate', evidence: 'none', reason });
const absent = () => ({ status: 'not_confirmed', evidence: 'none', reason: 'no_match_in_queried_corpus' });
const nonempty = s => typeof s === 'string' && s.trim().length > 0;
const caseId = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);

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
  const rows = data?.results?.bindings;
  if (!Array.isArray(rows)) return unknown('invalid_response');
  if (rows.length === 0) return absent();
  if (rows.length !== 1) return unknown('ambiguous_work');
  const { work, celex: identifier } = rows[0];
  if (identifier?.value !== celex || work?.type !== 'uri' || !nonempty(work.value)
      || !/^https?:\/\/publications\.europa\.eu\/resource\/[A-Za-z0-9._~%/-]+$/.test(work.value)) {
    return unknown('unexpected_work');
  }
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

function calendarDay(input) {
  if (isDate(input)) return input;
  if (typeof input === 'string' && /^-?\d{1,15}$/.test(input)) input = Number(input);
  if (Number.isSafeInteger(input) && Math.abs(input) <= 8640000000000000) {
    return new Date(input).toISOString().slice(0, 10);
  }
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(input)
      && Number.isFinite(Date.parse(input))) return input.slice(0, 10);
  return null;
}

async function article(input, call) {
  const { code, number, date } = input;
  const search = await call('articleSearch', articleQuery(input));
  if (!Array.isArray(search?.results)) return unknown('invalid_response');
  if (!search.results.length && search.totalArticleResultNumber === 0) return absent();
  if (search.totalArticleResultNumber !== 1) return unknown('ambiguous_or_incomplete_search');
  const hits = search.results.flatMap(r => r.sections ?? [])
    .flatMap(section => section.extracts ?? []).filter(hit => hit.num === number);
  const ids = new Set(hits.map(hit => hit.id));
  const [id] = ids;
  if (ids.size !== 1 || typeof id !== 'string' || !/^LEGIARTI\d{12}$/.test(id)) {
    return unknown('unresolved_article');
  }
  const { article: a } = await call('articleText', { id });
  if (a?.id !== id || a.num !== number || !a.textTitles?.some(t => t.titre === code)
      || !nonempty(a.texte)) return unknown('identity_or_text_unresolved');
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

async function decision({ reference }, call) {
  const byId = caseId(reference);
  const matches = item => byId ? item.id === reference
    : reference.startsWith('ECLI:') ? item.ecli === reference
    : item.number === reference || (Array.isArray(item.numbers) && item.numbers.includes(reference));
  let id = reference;
  if (!byId) {
    const data = await call('caseSearch', { query: reference, operator: 'exact', page_size: 20 });
    if (!Array.isArray(data?.results) || data.total !== data.results.length
        || data.next_page || data.relaxed) return unknown('incomplete_search');
    if (!data.results.length) return absent();
    const ids = new Set(data.results.filter(matches).map(item => item.id));
    if (ids.size !== 1) return unknown('no_unique_exact_match');
    [id] = ids;
  }
  if (!caseId(id)) return unknown('invalid_decision_id');
  const record = await call('caseText', { id });
  if (record?.id !== id || !matches(record) || !isDate(record.decision_date)
      || !nonempty(record.text)) return unknown('identity_or_text_unresolved');
  return textResult(record.text, {
    id, reference, date: record.decision_date, ecli: record.ecli ?? null,
    number: record.number ?? null, url: 'https://www.courdecassation.fr/decision/' + id
  });
}

export function createLookup(call = transport()) {
  return async (name, args) => {
    let result;
    try {
      if (!valid(name, args)) result = unknown('invalid_arguments');
      else if (name === 'fr_article') result = await article(args, call);
      else if (name === 'fr_decision') result = await decision(args, call);
      else result = await eu(args, call);
    } catch (error) {
      // Never return raw HTTP bodies, stack traces, secrets or exception strings.
      result = unknown(error instanceof LookupError ? error.message : 'network_or_schema_error');
      if (error instanceof LookupError && error.retryAfter) result.retry_after_seconds = error.retryAfter;
    }
    return {
      source: providers.get(name) ?? null, checked_at: new Date().toISOString(),
      linked_page_read: false, applicability_assessed: false, ...result
    };
  };
}

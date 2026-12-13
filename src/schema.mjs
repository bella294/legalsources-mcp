const field = (description, regex, maxLength = 100) => ({
  type: 'string', description, pattern: regex.source, maxLength
});

export const caseId = /^[a-f0-9]{24}$/;
export const ecli = /^ECLI:FR:[A-Z][A-Z0-9]{0,6}:[1-9]\d{3}:(?=[A-Z0-9.]{1,25}$)[A-Z0-9]+(?:\.[A-Z0-9]+)*$/;
const pourvoi = /^\d{2}-\d{2}\.\d{3}$/;
const reference = new RegExp([caseId, ecli, pourvoi].map(re => re.source).join('|'));
const articleNumber = /^(?:L\.? ?O\.? ?|[LRDA](?:\*{1,2})?\.? ?|[LRDA]\.\*{1,2} ?|\*{1,2})?\d+(?:[.-]\d+)*(?:er| [A-Z]{1,3}| (?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies|undecies|duodecies))?$/;

function tool(name, description, properties) {
  return {
    name, description,
    inputSchema: {
      type: 'object', properties, required: Object.keys(properties), additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
  };
}

export const tools = [
  tool('eu_act', 'Look up EU work metadata by CELEX via CELLAR. Never returns the text of the act.', {
    celex: field('Uppercase CELEX identifier, e.g. 32016R0679', /^[0-9][0-9]{4}[A-Z][A-Z0-9]{0,14}(-[0-9]{8})?$/)
  }),
  tool('fr_article', 'Retrieve a French code article on a specified date via Légifrance. Check transitional rules separately.', {
    code: field('Exact French code name', /^Code [A-Za-zÀ-ÖØ-öø-ÿŒœ](?!.*  )[A-Za-zÀ-ÖØ-öø-ÿŒœ ’(),.'-]*[A-Za-zÀ-ÖØ-öø-ÿŒœ)]$/, 160),
    number: field('Article number as indexed by DILA', articleNumber, 40),
    date: field('Calendar date YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/)
  }),
  tool('fr_decision', 'Retrieve one Judilibre decision by id, French ECLI or pourvoi. An ambiguous appeal number is insufficient.', {
    reference: field('A 24-character ID, French ECLI or NN-NN.NNN', reference)
  })
];

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

export function valid(name, args) {
  const schema = tools.find(t => t.name === name)?.inputSchema;
  if (!schema || !args || typeof args !== 'object' || Array.isArray(args)) return false;
  if (Object.keys(args).length !== schema.required.length) return false;
  return schema.required.every(k => {
    const value = args[k];
    const { pattern, maxLength } = schema.properties[k];
    if (!Object.hasOwn(args, k) || typeof value !== 'string' || value !== value.trim()
        || value.length > maxLength || !new RegExp(pattern).test(value)) return false;
    if (k === 'date') return isDate(value);
    if (k === 'celex' && value.includes('-')) {
      const day = value.split('-')[1];
      return isDate(day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6));
    }
    return true;
  });
}

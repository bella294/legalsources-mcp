const field = (description, regex, maxLength = 100) => ({
  type: 'string', description, pattern: regex.source, maxLength
});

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
    celex: field('Uppercase CELEX identifier, e.g. 32016R0679', /^[0-9][A-Z0-9]{5,19}(-[0-9]{8})?$/)
  }),
  tool('fr_article', 'Retrieve a French code article on a specified date via Légifrance. Check transitional rules separately.', {
    code: field('Exact French code name', /^Code [A-Za-zÀ-ÖØ-öø-ÿŒœ ’(),.'-]+$/, 160),
    number: field('Article number as indexed by DILA', /^[A-Za-z0-9*.-][A-Za-z0-9*. -]{0,39}$/),
    date: field('Calendar date YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/)
  }),
  tool('fr_decision', 'Retrieve one Judilibre decision by id, French ECLI or pourvoi. An ambiguous appeal number is insufficient.', {
    reference: field('A 24-character ID, French ECLI or NN-NN.NNN', /^([a-f0-9]{24}|ECLI:FR:[A-Z0-9.]+:\d{4}:[A-Z0-9.]+|\d{2}-\d{2}\.\d{3})$/)
  })
];

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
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
    return Object.hasOwn(args, k) && typeof value === 'string' && value === value.trim()
      && value.length <= maxLength && new RegExp(pattern).test(value)
      && (k !== 'date' || isDate(value));
  });
}

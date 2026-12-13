const string = { type: 'string', minLength: 1 };
const day = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const optionalString = { type: ['string', 'null'] };
const common = {
  source: string,
  checked_at: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' },
  linked_page_read: { const: false }, applicability_assessed: { const: false }
};
const text = { text: string, sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' } };
const success = {
  eu_act: { celex: string, work: string },
  fr_article: {
    ...text, id: string, code: string, number: string, as_of: day,
    valid_from: day, valid_until_exclusive: day
  },
  fr_decision: { ...text, id: string, reference: string, date: day, ecli: optionalString, number: optionalString }
};

function variant(status, evidence, fields, optional = {}) {
  const required = { ...common, status: { const: status }, evidence: { const: evidence }, ...fields };
  return {
    type: 'object', properties: { ...required, ...optional },
    required: Object.keys(required), additionalProperties: false
  };
}

export function outputSchema(name) {
  // Keep the object root required by the 2025 protocols. Each branch is
  // closed so metadata and failure results cannot accidentally carry text.
  return {
    type: 'object',
    properties: {
      ...common, status: { enum: ['confirmed', 'not_confirmed', 'indeterminate'] },
      evidence: { enum: [name === 'eu_act' ? 'metadata' : 'api_text', 'none'] }
    },
    oneOf: [
      variant('confirmed', name === 'eu_act' ? 'metadata' : 'api_text', { ...success[name], url: string }),
      variant('not_confirmed', 'none', { reason: { const: 'no_match_in_queried_corpus' } }),
      variant('indeterminate', 'none', { reason: string }, {
        retry_after_seconds: { type: 'integer', minimum: 0 }
      })
    ]
  };
}

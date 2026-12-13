// Only these three origins can receive requests. Credentials are scoped per API.
const endpoints = {
  token: 'https://oauth.piste.gouv.fr/api/oauth/token',
  articleSearch: 'https://api.piste.gouv.fr/dila/legifrance/lf-engine-app/search',
  articleText: 'https://api.piste.gouv.fr/dila/legifrance/lf-engine-app/consult/getArticle',
  caseSearch: 'https://api.piste.gouv.fr/cassation/judilibre/v1.0/search',
  caseText: 'https://api.piste.gouv.fr/cassation/judilibre/v1.0/decision',
  eu: 'https://publications.europa.eu/webapi/rdf/sparql'
};

export class LookupError extends Error {
  constructor(reason, retryAfter) {
    super(reason);
    this.retryAfter = retryAfter;
  }
}

async function parseBody(response) {
  if (!response.body) throw new LookupError('invalid_response');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1_000_000) throw new LookupError('response_too_large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new LookupError('invalid_response');
  }
}

function delay(header) {
  const wait = /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
  return Number.isFinite(wait) && wait > 0 && wait < 1e9 ? Math.ceil(wait) : 60;
}

export function transport(env = process.env, send = fetch) {
  const pauses = new Map();
  let bearer;
  async function request(route, options) {
    const group = route.startsWith('article') ? 'legifrance'
      : route.startsWith('case') ? 'judilibre' : route;
    const remaining = pauses.get(group) - Date.now();
    if (remaining > 0) throw new LookupError('rate_limited', Math.ceil(remaining / 1000));
    const { params, ...init } = options;
    const url = new URL(endpoints[route]);
    if (params) url.search = new URLSearchParams(params);
    const response = await send(url, {
      ...init, redirect: 'error', signal: AbortSignal.timeout(10_000)
    });
    if (response.ok) return parseBody(response);
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) {
      const seconds = delay(response.headers.get('retry-after'));
      pauses.set(group, Date.now() + seconds * 1000);
      throw new LookupError('rate_limited', seconds);
    }
    if (response.status === 401 || response.status === 403) {
      if (group === 'legifrance') bearer = undefined;
      throw new LookupError('access_denied');
    }
    throw new LookupError('provider_unavailable');
  }

  async function accessToken() {
    if (bearer?.until > Date.now()) return bearer.value;
    const { PISTE_CLIENT_ID: id, PISTE_CLIENT_SECRET: secret } = env;
    if (!id || !secret) throw new LookupError('missing_credentials');
    const data = await request('token', {
      method: 'POST', headers: { Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'client_credentials', client_id: id, client_secret: secret, scope: 'openid'
      })
    });
    if (typeof data?.access_token !== 'string' || !/^[!-~]{1,8192}$/.test(data.access_token)) {
      throw new LookupError('invalid_response');
    }
    const ttl = Number.isInteger(data.expires_in) ? Math.min(3600, data.expires_in) : 0;
    bearer = { value: data.access_token, until: Date.now() + (ttl - 30) * 1000 };
    return bearer.value;
  }

  return async (route, payload) => {
    switch (route) {
      case 'eu':
        return request(route, {
          method: 'POST', headers: { Accept: 'application/sparql-results+json' },
          body: new URLSearchParams({ query: payload })
        });
      case 'articleSearch':
      case 'articleText':
        return request(route, {
          method: 'POST',
          headers: {
            Accept: 'application/json', 'Content-Type': 'application/json',
            Authorization: 'Bearer ' + await accessToken()
          },
          body: JSON.stringify(payload)
        });
      case 'caseSearch':
      case 'caseText':
        if (!env.PISTE_JUDILIBRE_KEY_ID) throw new LookupError('missing_credentials');
        return request(route, {
          params: payload, headers: { Accept: 'application/json', KeyId: env.PISTE_JUDILIBRE_KEY_ID }
        });
      default:
        throw new LookupError('unknown_route');
    }
  };
}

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
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new LookupError('invalid_response');
  }
}

function delay(header) {
  if (/^\d{1,9}$/.test(header)) return Number(header);
  const date = new Date(header);
  if (Number.isFinite(date.getTime()) && date.toUTCString() === header) {
    return Math.max(0, Math.ceil((date.getTime() - Date.now()) / 1000));
  }
  return 60;
}

export function transport(env = process.env, send = fetch, { timeoutMs = 10_000 } = {}) {
  const pauses = new Map();
  let bearer;
  function checkPause(group) {
    const pause = pauses.get(group);
    if (pause?.until > Date.now()) {
      throw new LookupError(pause.reason, Math.ceil((pause.until - Date.now()) / 1000));
    }
  }

  async function request(route, options, signal) {
    const group = route.startsWith('article') ? 'legifrance'
      : route.startsWith('case') ? 'judilibre' : route;
    checkPause(group);
    const { params, ...init } = options;
    const url = new URL(endpoints[route]);
    if (params) url.search = new URLSearchParams(params);
    const deadline = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      combined.throwIfAborted();
      const response = await send(url, { ...init, redirect: 'error', signal: combined });
      if (response.status === 200) {
        const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
        if (mime === 'application/json' || (route === 'eu' && mime === 'application/sparql-results+json')) {
          const data = await parseBody(response);
          combined.throwIfAborted();
          return data;
        }
      }
      await response.body?.cancel().catch(() => {});
      if (response.ok) throw new LookupError('invalid_response');
      const retry = response.headers.get('retry-after');
      if (response.status === 429 || (response.status === 503 && retry !== null)) {
        const seconds = delay(retry);
        const reason = response.status === 429 ? 'rate_limited' : 'provider_unavailable';
        const until = Date.now() + seconds * 1000;
        if (!(pauses.get(group)?.until > until)) pauses.set(group, { until, reason });
        throw new LookupError(reason, seconds);
      }
      if (response.status === 401 || response.status === 403) {
        if (group === 'legifrance') bearer = undefined;
        throw new LookupError('access_denied');
      }
      if (response.status === 408 || response.status === 504) throw new LookupError('timeout');
      throw new LookupError('provider_unavailable');
    } catch (error) {
      if (signal?.aborted) throw new LookupError('cancelled');
      if (deadline.aborted || error?.name === 'TimeoutError') throw new LookupError('timeout');
      throw error;
    }
  }

  async function accessToken(signal) {
    checkPause('legifrance');
    if (bearer?.until > Date.now()) return bearer.value;
    const { PISTE_CLIENT_ID: id, PISTE_CLIENT_SECRET: secret } = env;
    if (!id || !secret) throw new LookupError('missing_credentials');
    const data = await request('token', {
      method: 'POST', headers: { Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'client_credentials', client_id: id, client_secret: secret, scope: 'openid'
      })
    }, signal);
    if (typeof data?.access_token !== 'string' || !/^[!-~]{1,8192}$/.test(data.access_token)) {
      throw new LookupError('invalid_response');
    }
    const ttl = Number.isInteger(data.expires_in) ? Math.min(3600, data.expires_in) : 0;
    bearer = { value: data.access_token, until: Date.now() + (ttl - 30) * 1000 };
    return bearer.value;
  }

  return async (route, payload, signal) => {
    if (signal?.aborted) throw new LookupError('cancelled');
    switch (route) {
      case 'eu':
        return request(route, {
          method: 'POST', headers: { Accept: 'application/sparql-results+json' },
          body: new URLSearchParams({ query: payload })
        }, signal);
      case 'articleSearch':
      case 'articleText':
        return request(route, {
          method: 'POST',
          headers: {
            Accept: 'application/json', 'Content-Type': 'application/json',
            Authorization: 'Bearer ' + await accessToken(signal)
          },
          body: JSON.stringify(payload)
        }, signal);
      case 'caseSearch':
      case 'caseText':
        if (!env.PISTE_JUDILIBRE_KEY_ID) throw new LookupError('missing_credentials');
        return request(route, {
          params: payload, headers: { Accept: 'application/json', KeyId: env.PISTE_JUDILIBRE_KEY_ID }
        }, signal);
      default:
        throw new LookupError('unknown_route');
    }
  };
}

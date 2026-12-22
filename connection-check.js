// Read-only provider check. Never return/log tokens, proof, provider text or actual IDs.
export async function checkMetaConnection(env, expectedPageId, fetcher = fetch.bind(globalThis)) {
  if (!env.META_PAGE_ACCESS_TOKEN || !env.META_APP_SECRET) return { credentials: 'missing', pageMatches: null };
  const version = env.META_GRAPH_VERSION || 'v23.0';
  if (!/^v\d+\.\d+$/.test(version)) return { credentials: 'invalid_graph_version', pageMatches: null };
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.META_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const proofBytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(env.META_PAGE_ACCESS_TOKEN));
  const proof = [...new Uint8Array(proofBytes)].map(value => value.toString(16).padStart(2, '0')).join('');
  const url = new URL(`https://graph.facebook.com/${version}/me`);
  url.searchParams.set('fields', 'id');
  url.searchParams.set('appsecret_proof', proof);
  try {
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${env.META_PAGE_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(8000) });
    let data;
    try { data = await response.json(); } catch { return { credentials: 'invalid_provider_response', pageMatches: null, httpStatus: response.status }; }
    if (!response.ok || data?.error) {
      return { credentials: 'rejected', pageMatches: null, httpStatus: response.status,
        ...(Number.isInteger(data?.error?.code) ? { metaCode: data.error.code } : {}),
        ...(Number.isInteger(data?.error?.error_subcode) ? { metaSubcode: data.error.error_subcode } : {}) };
    }
    if (typeof data?.id !== 'string') return { credentials: 'invalid_provider_response', pageMatches: null, httpStatus: response.status };
    return { credentials: 'accepted', pageMatches: expectedPageId ? data.id === expectedPageId : null, httpStatus: response.status };
  } catch { return { credentials: 'network_error', pageMatches: null }; }
}

const APP_ID = '1879869440098166';
const COMMENT_PERMISSIONS = ['pages_manage_engagement', 'pages_read_user_content', 'pages_read_engagement', 'pages_manage_metadata'];
// What comment replies still need. Returns permission names and booleans only; null means it could not be checked.
export async function checkCommentAccess(env, pageId, fetcher = fetch.bind(globalThis)) {
  const result = { feedSubscribed: null, missingPermissions: null };
  const version = env.META_GRAPH_VERSION || 'v23.0';
  if (!env.META_PAGE_ACCESS_TOKEN || !env.META_APP_SECRET || !/^v\d+\.\d+$/.test(version)) return result;
  const get = async (path, params, token) => {
    const url = new URL(`https://graph.facebook.com/${version}/${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    try {
      const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
      const data = await response.json();
      return response.ok && !data.error ? data.data : null;
    } catch { return null; }
  };
  const [token, apps] = await Promise.all([
    get('debug_token', { input_token: env.META_PAGE_ACCESS_TOKEN }, `${APP_ID}|${env.META_APP_SECRET}`),
    get(`${pageId}/subscribed_apps`, { fields: 'id,subscribed_fields' }, env.META_PAGE_ACCESS_TOKEN)
  ]);
  if (Array.isArray(token?.scopes)) result.missingPermissions = COMMENT_PERMISSIONS.filter(name => !token.scopes.includes(name));
  if (Array.isArray(apps)) result.feedSubscribed = Boolean(apps.find(app => app.id === APP_ID)?.subscribed_fields?.includes('feed'));
  return result;
}

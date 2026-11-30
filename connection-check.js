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

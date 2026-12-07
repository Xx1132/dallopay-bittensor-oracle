// Small fetch helpers with a hard timeout. Every outbound call in the oracle
// goes through here so latency and failures are measured the same way.

export class CallError extends Error {
  constructor(code, detail) {
    super(`${code}${detail ? `: ${detail}` : ''}`);
    this.code = code;
  }
}

export async function timedJson(fetchImpl, url, init = {}, timeoutMs = 6000) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    const text = await res.text();
    const ms = Date.now() - started;
    if (!res.ok) throw new CallError('HTTP_' + res.status, text.slice(0, 160));
    let json;
    try { json = JSON.parse(text); } catch { throw new CallError('BAD_JSON', text.slice(0, 120)); }
    return { json, ms };
  } catch (error) {
    if (error instanceof CallError) throw error;
    if (error?.name === 'AbortError') throw new CallError('TIMEOUT', `${timeoutMs}ms`);
    throw new CallError('NETWORK', String(error?.message || error).slice(0, 160));
  } finally {
    clearTimeout(timer);
  }
}

export async function jsonRpc(fetchImpl, url, method, params, timeoutMs = 6000) {
  const { json, ms } = await timedJson(fetchImpl, url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }, timeoutMs);
  if (json.error) throw new CallError('RPC_ERROR', json.error.message || JSON.stringify(json.error));
  return { result: json.result, ms };
}

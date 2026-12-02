/** Legacy RPC health tracking. There is no independent JSON-RPC fallback.
 * Supported reads use gRPC/GraphQL. Never replay a request after an ambiguous response.
 */
const PROXY_URL = 'https://keeper.reapers.shop/sui';
const state = { consecutiveFailures: 0, trippedUntil: 0, totalTrips: 0, totalFailovers: 0, lastError: null as string | null };
let installed = false;
export function isLegacyRpcTarget(url: string): boolean {
  try { const u = new URL(url); return u.origin === 'https://keeper.reapers.shop' && u.pathname === '/sui'; } catch { return false; }
}
export async function rpcResponseFailure(res: Response): Promise<string | null> {
  if (!res.ok) return `HTTP ${res.status}`;
  try {
    const body = await res.clone().json();
    const entries = Array.isArray(body) ? body : [body];
    if (!entries.length || entries.some(e => !e || typeof e !== 'object' || e.error || !('result' in e))) return 'RPC response unavailable';
    return null;
  } catch { return 'Malformed RPC response'; }
}
export function installRpcCircuitBreaker(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isLegacyRpcTarget(url)) return original(input, init);
    try {
      const res = await original(input, init);
      const failure = await rpcResponseFailure(res);
      if (failure) fail(failure); else { state.consecutiveFailures = 0; state.trippedUntil = 0; state.lastError = null; }
      return res;
    } catch (e) { fail('RPC transport unavailable'); throw e; }
  };
}
function fail(reason: string) {
  state.lastError = reason;
  if (++state.consecutiveFailures >= 3) {
    if (state.trippedUntil <= Date.now()) state.totalTrips++;
    state.trippedUntil = Date.now() + 45000;
  }
}
export function getRpcCircuitBreakerState() {
  return { ...state, installed, isTripped: Date.now() < state.trippedUntil, proxyUrl: PROXY_URL, fallbackUrl: null };
}
export function resetRpcCircuitBreaker() { state.consecutiveFailures = 0; state.trippedUntil = 0; state.lastError = null; }

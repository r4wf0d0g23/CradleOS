/** No Stillness modular deployment was observed on 2026-12-02.
 * Type origins and call targets must be independently proven before activation.
 * See deploy/upstream-six-20261202/capability-audit.md. Test MVR is not live.
 */
export type V1Deployment = { tenant: string; chain: 'sui:testnet'; coreOrigin: string; variantOrigin: string; variantRegistry: string; powerOrigin: string; powerTarget: string };
export const STILLNESS_V1: V1Deployment | null = null;
export function requireV1(deployment: V1Deployment | null): V1Deployment {
  if (!deployment || deployment.tenant !== 'stillness' || deployment.chain !== 'sui:testnet') throw Error('Modular world unavailable on Stillness.');
  return deployment;
}
export function uint(value: unknown, bits = 64): bigint {
  if (!(typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value)) && !(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)) throw Error('Invalid integer data.');
  const n = BigInt(value); if (n < 0n || n >= (1n << BigInt(bits))) throw Error('Integer overflow.'); return n;
}
export function fixed(value: bigint, decimals = 9): string {
  const sign = value < 0n ? '-' : ''; const s = (value < 0n ? -value : value).toString().padStart(decimals + 1, '0');
  return sign + (decimals ? (s.slice(0, -decimals) + '.' + s.slice(-decimals)).replace(/\.?0+$/, '') : s);
}

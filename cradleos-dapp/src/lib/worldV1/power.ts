import { storageRecord } from '../storageRead';
import { uint } from './deployment';
const reasons = new Set(['Online', 'Off', 'GridOff', 'NoPower', 'NoFuel', 'BaysOffline']);
function entries(value: unknown): Array<{ key: unknown; value: unknown }> {
  const list = storageRecord(value).contents;
  if (!Array.isArray(list)) throw Error('Power projection incomplete.');
  const keys = list.map(x => uint(x.key).toString());
  if (new Set(keys).size !== list.length) throw Error('Duplicate power entry.');
  return list;
}
/** Decode one projected_snapshot return. Never pass last-settled PowerGrid storage.
 * Clock is the exact clock supplied to that simulation, not browser Date.now().
 * No runtime projector is enabled until the Stillness deployment is verified.
 */
export function parseProjectedPower(snapshot: unknown, clockMs: string) {
  const f = storageRecord(snapshot), clock = uint(clockMs);
  if (typeof f.on !== 'boolean') throw Error('Power projection incomplete.');
  const capacity = uint(f.capacity_mw), used = uint(f.used_mw);
  if (used > capacity || (!f.on && (used !== 0n || capacity !== 0n))) throw Error('Invalid power projection.');
  const pools = entries(f.pools).map(({ key, value }) => {
    const v = storageRecord(value), fuel = storageRecord(v.fuel);
    const runOut = v.run_out_ms === null ? null : uint(v.run_out_ms);
    return { typeId: uint(key).toString(), quantity: uint(fuel.quantity), burnRate: uint(v.burn_rate),
      runOutMs: runOut, remainingMs: runOut === null ? null : runOut > clock ? runOut - clock : 0n };
  });
  const stashed = entries(f.stashed).map(({ key, value }) => ({ bayId: uint(key).toString(), quantity: uint(storageRecord(value).quantity) }));
  const status = (value: unknown) => { const s = storageRecord(value)['@variant']; if (!reasons.has(s)) throw Error('Unknown power status.'); return s as string; };
  const modules = entries(f.modules).map(({ key, value }) => ({ id: uint(key).toString(), status: status(storageRecord(value).status) }));
  const generators = entries(f.generators).map(({ key, value }) => ({ id: uint(key).toString(), status: status(storageRecord(value).status), output: uint(storageRecord(value).output_mw) }));
  entries(f.bays); // Require the complete single-clock snapshot, even if bays are not displayed.
  return { clock, on: f.on, capacity, used, pools, stashed, modules, generators, forecast: 'Unchanged operation' as const };
}

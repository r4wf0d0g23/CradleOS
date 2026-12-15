import { expect, it } from "vitest";
import { activityWindowLabel, parseActivity } from "./activityTelemetry";
import apps from "./sigils/apps.json";
const start = apps.cycleStartedAt;
const now = Date.parse("2026-12-15T12:00:00Z");
const current = {schema_version:3,metric:"verified_wallets",cycle:8,cycle_started_at:start,chain_id:"4c78adac",window_days:30,since:start,generated_at:new Date(now).toISOString(),wallet_coverage_since:start,wallet_mau:2,wallet_dau:1,onchain_mau:2,combined_mau:3,onchain_status:"current",onchain_indexed_at:new Date(now-1000).toISOString()};
it("accepts a deduplicated union and real zero",()=>{
 expect(parseActivity(current,now).combined_mau).toBe(3);
 expect(parseActivity({...current,wallet_mau:0,wallet_dau:0,onchain_mau:0,combined_mau:0},now).combined_mau).toBe(0);
});
it("does not accept legacy MAU, invalid counts or impossible union",()=>{
 for(const patch of [{schema_version:1},{schema_version:2},{wallet_mau:-1},{wallet_dau:3},{combined_mau:5},{combined_mau:1},{combined_mau:"3"},{wallet_mau:NaN},{onchain_mau:0.5}]) expect(()=>parseActivity({...current,...patch},now)).toThrow();
});
it("does not accept another cycle, chain or cycle start, or a window reaching before this cycle",()=>{
 const month = new Date(now-30*86_400_000).toISOString();
 for(const patch of [{cycle:7},{cycle:"8"},{cycle:undefined},{chain_id:"35834a8a"},{cycle_started_at:"2026-10-01T00:00:00Z"},{cycle_started_at:undefined},
   {since:month},{since:new Date(Date.parse(start)+1).toISOString()},{wallet_coverage_since:"2026-10-09T00:00:00Z"}]) expect(()=>parseActivity({...current,...patch},now)).toThrow();
});
it("labels the count by cycle until the 30-day window rolls",()=>{
 expect(activityWindowLabel(parseActivity(current,now))).toBe("Cycle 8");
 const later = Date.parse(start)+31*86_400_000, since = new Date(later-30*86_400_000).toISOString();
 const rolled = {...current,since,generated_at:new Date(later).toISOString(),onchain_indexed_at:new Date(later-1000).toISOString()};
 expect(activityWindowLabel(parseActivity(rolled,later))).toBe("30d");
 expect(()=>parseActivity({...rolled,since:start},later)).toThrow();
});
it("incomplete chain counts must be explicitly null",()=>{
 for(const onchain_status of ["stale","unavailable"]){
  expect(parseActivity({...current,onchain_status,onchain_mau:null,combined_mau:null},now).combined_mau).toBeNull();
  expect(()=>parseActivity({...current,onchain_status},now)).toThrow();
 }
});
it("rejects stale/future API responses and stale index dressed as current",()=>{
 for(const patch of [{generated_at:new Date(now-120001).toISOString()},{generated_at:new Date(now+30001).toISOString()},{onchain_indexed_at:new Date(now-1500001).toISOString()},{onchain_indexed_at:"bad"}]) expect(()=>parseActivity({...current,...patch},now)).toThrow();
});

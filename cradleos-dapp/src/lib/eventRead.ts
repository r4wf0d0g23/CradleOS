import { queryChain } from './currentWorldRead';
export type EventCursor = { graphql: string; type: string; descending: boolean };
export type ChainEvent = { id: { txDigest: string; eventSeq: string }; parsedJson: Record<string, any>; timestampMs: string; type: string; sender: string };
function eventJson(value: any): any {
  if (Array.isArray(value)) return value.map(eventJson);
  if (!value || typeof value !== 'object') return value;
  const result = Object.fromEntries(Object.entries(value).map(([k,v])=>[k,eventJson(v)]));
  if (typeof result['@variant'] === 'string') result.variant = result['@variant'];
  return result;
}
/** Supported event pagination. Opaque cursors bind to filter and direction. */
export async function readEventPage(type: string, cursor: EventCursor | null = null, limit = 50, descending = true) {
  if (!/^0x[\da-f]+::\w+::\w+(?:<.*>)?$/i.test(type) || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw Error('Invalid event query.');
  if (cursor && (cursor.type !== type || cursor.descending !== descending || !cursor.graphql)) throw Error('Event cursor incompatible. Refresh.');
  let next = cursor?.graphql ?? null, hasNextPage = false;
  const seen = new Set<string>(), data: ChainEvent[] = [];
  while (data.length < limit) {
    const direction = descending ? 'last: $count, before: $cursor' : 'first: $count, after: $cursor';
    const response = await queryChain<{events:{nodes:any[];pageInfo:{hasPreviousPage:boolean;hasNextPage:boolean;startCursor:string|null;endCursor:string|null}}}>(`query($type:String!, $cursor:String, $count:Int!) {
      events(filter:{type:$type}, ${direction}) { nodes { sequenceNumber timestamp sender {address} transaction {digest} contents {type {repr} json} }
      pageInfo {hasPreviousPage hasNextPage startCursor endCursor} }
    }`,{type,cursor:next,count:Math.min(50,limit-data.length)});
    const page = response.events;
    if (!Array.isArray(page?.nodes) || !page.pageInfo) throw Error('Events unavailable.');
    for (const e of descending ? [...page.nodes].reverse() : page.nodes) {
      if (!e.transaction?.digest || !Number.isSafeInteger(e.sequenceNumber) || !e.contents?.json || !Number.isFinite(Date.parse(e.timestamp))) throw Error('Event response incomplete.');
      data.push({ id:{txDigest:e.transaction.digest,eventSeq:String(e.sequenceNumber)}, parsedJson:eventJson(e.contents.json), timestampMs:String(Date.parse(e.timestamp)), type:e.contents.type.repr, sender:e.sender?.address ?? '' });
    }
    hasNextPage = descending ? page.pageInfo.hasPreviousPage : page.pageInfo.hasNextPage;
    if (!hasNextPage) break;
    const end = descending ? page.pageInfo.startCursor : page.pageInfo.endCursor;
    if (!end || seen.has(end) || end === next || !page.nodes.length) throw Error('Event pagination stalled.');
    seen.add(end); next = end;
  }
  return { data, hasNextPage, nextCursor:hasNextPage ? {graphql:next!,type,descending} : null };
}

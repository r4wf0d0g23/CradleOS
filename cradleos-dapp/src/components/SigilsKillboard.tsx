import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  readKillmails,
  readParticipants,
  readTribeTags,
  type Kill,
  type KillFeed,
  type Participant,
} from "../lib/sigils/killboard";
import { KillCardModal, type KillRecord } from "./KillCardModal";

// The kill feed as CradleOS has always shown it, reading the Cycle 8 world.

type KillFilter = "ALL" | "SHIP" | "STRUCTURE";
type KillWindow = "1H" | "24H" | "7D" | "30D" | "ALL";
const WINDOWS: KillWindow[] = ["1H", "24H", "7D", "30D", "ALL"];
const WINDOW_SECONDS: Record<KillWindow, number | null> = {
  "1H": 3600,
  "24H": 86400,
  "7D": 7 * 86400,
  "30D": 30 * 86400,
  ALL: null,
};
const WINDOW_LABEL: Record<KillWindow, string> = {
  "1H": "last hour",
  "24H": "last 24 hours",
  "7D": "last 7 days",
  "30D": "last 30 days",
  ALL: "all time",
};
const COLUMNS = "48px 44px minmax(0,1fr) 40px minmax(0,1fr) 110px 24px";
/** Names are looked up for this many of the newest kills per load; older rows keep their IDs. */
const NAMED_KILLS = 100;

const S = {
  panel: {
    background: "rgba(0,0,0,0.7)",
    color: "#c8c8b4",
    fontFamily: "monospace",
    fontSize: 12,
    padding: 16,
    minHeight: 400,
  } as CSSProperties,
  tabBar: {
    display: "flex",
    gap: 2,
    marginBottom: 16,
    borderBottom: "1px solid rgba(255,71,0,0.3)",
  } as CSSProperties,
  tab: {
    padding: "6px 14px",
    background: "#FF4700",
    color: "#000",
    border: "1px solid #FF4700",
    fontFamily: "monospace",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1,
  } as CSSProperties,
  pill: (active: boolean): CSSProperties => ({
    padding: "3px 10px",
    background: active ? "rgba(255,71,0,0.3)" : "transparent",
    color: active ? "#FF4700" : "rgba(180,180,160,0.6)",
    border: `1px solid ${active ? "#FF4700" : "rgba(180,180,160,0.3)"}`,
    cursor: "pointer",
    fontFamily: "monospace",
    fontSize: 11,
    borderRadius: 0,
    marginRight: 4,
  }),
  statRow: {
    display: "flex",
    gap: 20,
    marginBottom: 12,
    color: "rgba(180,180,160,0.6)",
    fontSize: 11,
  } as CSSProperties,
  statVal: { color: "#c8c8b4", fontWeight: 700 } as CSSProperties,
  row: {
    display: "grid",
    gridTemplateColumns: COLUMNS,
    alignItems: "center",
    gap: "0 8px",
    padding: "5px 8px",
    borderBottom: "1px solid rgba(255,255,255,0.05)",
  } as CSSProperties,
  badge: (color: string): CSSProperties => ({
    background: color,
    color: "#000",
    padding: "1px 6px",
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 1,
    borderRadius: 0,
    flexShrink: 0,
  }),
  muted: { color: "rgba(180,180,160,0.6)", fontSize: 11 } as CSSProperties,
  loading: { color: "rgba(180,180,160,0.5)", padding: 16, textAlign: "center" } as CSSProperties,
  empty: { color: "rgba(180,180,160,0.4)", padding: 24, textAlign: "center" } as CSSProperties,
  warn: {
    background: "rgba(255,71,0,0.15)",
    border: "1px solid #FF4700",
    color: "#FF4700",
    padding: "6px 12px",
    marginBottom: 10,
    fontSize: 11,
  } as CSSProperties,
  input: {
    background: "rgba(0,0,0,0.5)",
    border: "1px solid rgba(255,71,0,0.4)",
    color: "#c8c8b4",
    fontFamily: "monospace",
    fontSize: 12,
    padding: "5px 10px",
    borderRadius: 0,
    outline: "none",
    boxSizing: "border-box",
  } as CSSProperties,
};

const pad = (n: number) => String(n).padStart(2, "0");
function utc(seconds: number) {
  const d = new Date(seconds * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
export function relative(seconds: number, now = Date.now()) {
  const diff = Math.max(0, Math.floor(now / 1000 - seconds));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  const days = Math.floor(diff / 86400);
  if (days < 7) return `${days}d`;
  if (days < 35) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}
const card = (k: Kill): KillRecord => ({
  objectId: k.address,
  kill_timestamp: String(k.time),
  killer_id: { item_id: k.killer },
  victim_id: { item_id: k.victim },
  solar_system_id: { item_id: k.system },
  reported_by_character_id: { item_id: k.reporter },
  loss_type: { "@variant": k.loss },
  key: { item_id: k.id },
  _txDigest: k.digest,
});

type Tags = Map<number, { name: string; ticker: string }>;
function TribeBadge({ id, tags, onPick }: { id: number | undefined; tags: Tags; onPick: (id: number) => void }) {
  if (!id) return null;
  const tag = tags.get(id);
  return (
    <span
      onClick={(event) => {
        event.stopPropagation();
        onPick(id);
      }}
      title={`${tag?.name ?? `tribe ${id}`} (click to filter)`}
      style={{
        flexShrink: 0,
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: "0.06em",
        padding: "1px 5px",
        background: "rgba(107, 107, 94, 0.12)",
        border: "1px solid rgba(107, 107, 94, 0.45)",
        color: "rgba(186, 185, 167, 0.95)",
        cursor: "pointer",
        borderRadius: 1,
      }}
    >
      {tag?.ticker ?? `T${id}`}
    </span>
  );
}

export function SigilsKillboard() {
  const [span, setSpan] = useState<KillWindow>("24H");
  const [feed, setFeed] = useState<KillFeed | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [fetched, setFetched] = useState<number | null>(null);
  // Names never change on chain, so everything resolved this session is kept across window changes.
  const [people, setPeople] = useState<Map<string, Participant>>(new Map());
  const [tags, setTags] = useState<Tags>(new Map());
  const [filter, setFilter] = useState<KillFilter>("ALL");
  const [tribe, setTribe] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Kill | null>(null);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(async (next: KillWindow) => {
    active.current?.abort();
    const control = (active.current = new AbortController()),
      seconds = WINDOW_SECONDS[next];
    setLoading(true);
    setProgress(0);
    setError("");
    // A filter or an open card from the previous window must not silently apply to the next one.
    setTribe(null);
    setOpen(null);
    try {
      const result = await readKillmails(
        control.signal,
        seconds === null ? null : Math.floor(Date.now() / 1000) - seconds,
        (loaded) => !control.signal.aborted && setProgress(loaded),
      );
      if (control.signal.aborted) return;
      setFeed(result);
      setFetched(Date.now());
      setLoading(false);
      const ids = result.kills
        .slice(0, NAMED_KILLS)
        .flatMap((k) => [k.killer, k.victim, k.reporter]);
      if (!ids.length) return;
      // The feed is already on screen; names and tribes fill in behind it and may fail on their own.
      const [found, tribes] = await Promise.allSettled([
        readParticipants(ids, control.signal),
        readTribeTags(control.signal),
      ]);
      if (control.signal.aborted) return;
      if (found.status === "fulfilled")
        setPeople((prev) => new Map([...prev, ...found.value]));
      if (tribes.status === "fulfilled") setTags(tribes.value);
    } catch (reason) {
      if (control.signal.aborted) return;
      setFeed(null);
      setLoading(false);
      setError(reason instanceof Error ? reason.message : "Kill feed unavailable");
    }
  }, []);
  useEffect(() => {
    void load("24H");
    return () => active.current?.abort();
  }, [load]);

  const kills = feed?.kills ?? [];
  const name = (id: string) => people.get(id)?.name || `char#${id}`;
  const tribeOf = (id: string) => people.get(id)?.tribeId || undefined;
  const tribes = useMemo(() => {
    const ids = new Set<number>();
    for (const k of kills)
      for (const id of [people.get(k.killer)?.tribeId, people.get(k.victim)?.tribeId])
        if (id) ids.add(id);
    const label = (id: number) => tags.get(id)?.ticker ?? `T${id}`;
    return [...ids].sort((a, b) => label(a).localeCompare(label(b)));
  }, [kills, people, tags]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kills.filter((k) => {
      if (filter !== "ALL" && k.loss !== filter) return false;
      const killer = people.get(k.killer),
        victim = people.get(k.victim);
      if (tribe !== null && killer?.tribeId !== tribe && victim?.tribeId !== tribe) return false;
      if (!q) return true;
      return [
        killer?.name,
        victim?.name,
        tags.get(killer?.tribeId ?? 0)?.ticker,
        tags.get(victim?.tribeId ?? 0)?.ticker,
        `sys-${k.system}`,
        k.killer,
        k.victim,
        k.id,
      ].some((value) => value?.toLowerCase().includes(q));
    });
  }, [kills, filter, tribe, search, people, tags]);
  const ships = kills.filter((k) => k.loss === "SHIP").length;
  const charMap = useMemo(() => {
    const names = new Map<string, string>();
    for (const [id, who] of people) if (who.name) names.set(id, who.name);
    return names;
  }, [people]);
  const charTribeMap = useMemo(() => {
    const ids = new Map<string, number>();
    for (const [id, who] of people) if (who.tribeId) ids.set(id, who.tribeId);
    return ids;
  }, [people]);
  const records = useMemo(() => kills.map(card), [kills]);
  const noSystems = useMemo(() => new Map<string, string>(), []);

  return (
    <>
      <h2>Intel</h2>
      <div style={S.panel} data-killboard>
        <div style={S.tabBar}>
          <span style={S.tab}>KILL FEED</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", color: "rgba(107, 107, 94, 0.85)" }}>
            WINDOW
          </span>
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={span === w}
              style={{ ...S.pill(span === w), opacity: loading ? 0.5 : 1, cursor: loading ? "wait" : "pointer" }}
              disabled={loading}
              onClick={() => {
                setSpan(w);
                void load(w);
              }}
            >
              {w}
            </button>
          ))}
          <button
            type="button"
            style={{ ...S.pill(false), opacity: loading ? 0.5 : 1, cursor: loading ? "wait" : "pointer", marginLeft: "auto" }}
            disabled={loading}
            onClick={() => void load(span)}
            title="Refresh kill feed"
          >
            ↻ REFRESH
          </button>
        </div>
        {loading ? (
          <div style={{ ...S.loading, marginBottom: 10 }} role="status">
            [ fetching kill feed{progress > 0 ? ` — ${progress} loaded` : ""}… ]
          </div>
        ) : error ? (
          <div style={S.warn} role="alert">
            Kill feed unavailable — the chain could not be read. Nothing is shown rather than a partial feed.
          </div>
        ) : (
          <div style={{ ...S.statRow, alignItems: "baseline", flexWrap: "wrap" }}>
            <span>
              <span style={S.statVal}>{kills.length}</span> {kills.length === 1 ? "kill" : "kills"}
              {feed?.capped ? " loaded" : ` covering ${WINDOW_LABEL[span]}`}
            </span>
            <span><span style={S.statVal}>{ships}</span> ship</span>
            <span><span style={S.statVal}>{kills.length - ships}</span> structure</span>
            {fetched && (
              <span style={{ marginLeft: "auto", fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em" }}>
                FETCHED {utc(Math.floor(fetched / 1000))} · CHECKPOINT {feed?.checkpoint}
              </span>
            )}
          </div>
        )}
        {feed?.capped && !loading && (
          <div style={S.warn}>
            Showing the newest {kills.length} kills. Older kills in this window were not loaded.
          </div>
        )}
        {feed && !loading && (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
              {(["ALL", "SHIP", "STRUCTURE"] as KillFilter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} style={S.pill(filter === f)} onClick={() => setFilter(f)}>
                  {f}
                </button>
              ))}
              {tribes.length > 0 && (
                <select
                  aria-label="Filter by tribe"
                  value={tribe ?? ""}
                  onChange={(event) => setTribe(event.target.value === "" ? null : Number(event.target.value))}
                  style={{ ...S.input, flex: "0 0 auto", minWidth: 140, cursor: "pointer" }}
                  title="Filter by tribe (killer or victim)"
                >
                  <option value="">ALL TRIBES ({tribes.length})</option>
                  {tribes.map((id) => (
                    <option key={id} value={id}>
                      {tags.has(id) ? `[${tags.get(id)!.ticker}] ${tags.get(id)!.name}` : `tribe ${id}`}
                    </option>
                  ))}
                </select>
              )}
              <input
                aria-label="Filter kills"
                style={{ ...S.input, flex: 1, minWidth: 140 }}
                placeholder="Filter by name, tribe ticker, system, or ID..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {shown.length === 0 ? (
              <div style={S.empty}>
                {kills.length
                  ? `No kills match the current filter (${kills.length} loaded)`
                  : feed.older
                    ? `No kills in the ${WINDOW_LABEL[span]}`
                    : "No kills recorded on Stillness yet"}
              </div>
            ) : (
              <div style={{ overflowX: "auto" }} role="region" aria-label="Kill feed" tabIndex={0}>
                <div style={{ minWidth: 680 }}>
                  <div style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: "0 8px", padding: "3px 8px 5px", borderBottom: "1px solid rgba(255,255,255,0.12)", marginBottom: 2 }}>
                    {["TIME", "TYPE", "KILLER", "", "VICTIM", "LOCATION", ""].map((head, index) => (
                      <span key={index} style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, letterSpacing: "0.12em", fontWeight: 700 }}>{head}</span>
                    ))}
                  </div>
                  {shown.map((k) => (
                    <div
                      key={k.id}
                      className="sigils-kill-row"
                      style={{ ...S.row, cursor: "pointer" }}
                      role="button"
                      tabIndex={0}
                      title="Click to open killcard"
                      onClick={() => setOpen(k)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setOpen(k);
                        }
                      }}
                    >
                      <span style={S.muted} title={utc(k.time)}>{relative(k.time)}</span>
                      <span style={S.badge(k.loss === "SHIP" ? "#FF4700" : "#ff4444")} title={k.loss}>{k.loss === "SHIP" ? "SHP" : "STR"}</span>
                      <span style={{ color: "#00ff96", display: "flex", alignItems: "baseline", gap: 5, minWidth: 0 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name(k.killer)}</span>
                        <TribeBadge id={tribeOf(k.killer)} tags={tags} onPick={setTribe} />
                      </span>
                      <span style={S.muted}>killed</span>
                      <span style={{ color: "#ff4444", display: "flex", alignItems: "baseline", gap: 5, minWidth: 0 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name(k.victim)}</span>
                        <TribeBadge id={tribeOf(k.victim)} tags={tags} onPick={setTribe} />
                      </span>
                      <span style={{ color: "rgba(250, 250, 229, 0.75)", fontSize: 12 }}>sys-{k.system}</span>
                      <span style={{ ...S.muted, marginLeft: "auto", color: "#FF4700", fontWeight: 700, textAlign: "right" }}>↗</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {open && (
          <KillCardModal
            kill={card(open)}
            server="stillness"
            charMap={charMap}
            sysMap={noSystems}
            charTribeMap={charTribeMap}
            tribeInfoMap={tags}
            allKills={records}
            onClose={() => setOpen(null)}
          />
        )}
      </div>
    </>
  );
}


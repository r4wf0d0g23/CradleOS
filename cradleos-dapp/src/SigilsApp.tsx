import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  api,
  inspectEntity,
  inspectSampleAssembly,
  projectPower,
  readCatalog,
  readIntel,
  readRiders,
  upstream,
  world,
  type CatalogKind,
} from "./lib/sigils/current";
import { fixed } from "./lib/worldV1/deployment";
import { isMuted, playPowerOn, toggleMuted } from "./lib/sound";
import "./styles/sigils.css";

const Arcade = lazy(() =>
  import("./components/ArcadePanel").then((mod) => ({
    default: mod.ArcadePanel,
  })),
);
const pages = {
  dashboard: "Dashboard",
  structures: "Assembly Status",
  intel: "Intel",
  "known-space": "Known Space",
  arcade: "Arcade",
  query: "Riders",
  gamedata: "Game Data",
};
type Page = keyof typeof pages | "retired";
const aliases: Record<string, Page> = {
  "": "dashboard",
  world: "dashboard",
  inventory: "structures",
  storage: "structures",
  assembly: "structures",
  "game-data": "gamedata",
  industry: "gamedata",
  recipes: "gamedata",
  map: "known-space",
  efmap: "known-space",
  space: "known-space",
  events: "intel",
};
export function resolvePage(path: string, hash: string): Page {
  const route = (hash.replace(/^#\/?/, "") || path)
    .split("?")[0]
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
  return Object.prototype.hasOwnProperty.call(pages, route)
    ? (route as Page)
    : Object.prototype.hasOwnProperty.call(aliases, route)
      ? aliases[route]
      : "retired";
}
function subscribe(handler: () => void) {
  window.addEventListener("hashchange", handler);
  window.addEventListener("popstate", handler);
  return () => {
    window.removeEventListener("hashchange", handler);
    window.removeEventListener("popstate", handler);
  };
}
function useRead<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, set] = useState<{ data: T } | { message: string }>({
    message: "Loading…",
  });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let mounted = true;
    load(controller.signal)
      .then(
        (data) => {
          if (mounted) set({ data });
        },
        () => {
          if (mounted) set({ message: "Unavailable" });
        },
      )
      .finally(() => clearTimeout(timer));
    return () => {
      mounted = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return result;
}
function Deployment() {
  return (
    <>
      <h2>World addresses</h2>
      <p>
        Stillness · Sui testnet · <a href={upstream}>Official manifest</a> ·{" "}
        <a href="/data/sigils-index-baseline.json">Index snapshot</a>
      </p>
      <h3>Packages</h3>
      <dl>
        {Object.entries(world.packages).map(([name, pkg]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <code>{pkg.publishedAt}</code>
              {pkg.originalId !== pkg.publishedAt && (
                <small>Type origin: {pkg.originalId}</small>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <h3>World objects</h3>
      <dl>
        {Object.entries(world.sharedObjects).map(([name, obj]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <code>{obj.id}</code>
            </dd>
          </div>
        ))}
        <div>
          <dt>EVE coin type</dt>
          <dd>
            <code>{world.packages.currency.originalId}::EVE::EVE</code>
          </dd>
        </div>
      </dl>
    </>
  );
}
function Lookup({ id }: { id: string }) {
  const result = useRead((signal) => id ? inspectEntity(id, signal) : inspectSampleAssembly(signal));
  if ("message" in result) return <p role="status">{result.message}</p>;
  if (!result.data) return <p role="status">{id ? "Entity not found" : "No powered assembly in sample"}</p>;
  return (
    <>
      <p>
        Entity {result.data.id} · Checkpoint {result.data.checkpoint}
      </p>
      <code>{result.data.address}</code>
      <h3>Installed components</h3>
      <ul>
        {result.data.components.map((item) => (
          <li key={item.id}>
            {item.kind} · {item.id}
          </li>
        ))}
      </ul>
      <h3>Access policy</h3>
      <p>
        {result.data.policy.status} · Open default:{" "}
        {result.data.policy.open ? "Yes" : "No"} · {result.data.policy.rules}{" "}
        rule overrides
      </p>
      <p>
        Default manifest: <code>{result.data.policy.manifest ?? "None"}</code>
      </p>
      <p>Rider permissions and cargo: unverified</p>
      {result.data.components.some((item) => item.kind === "PowerGrid") && (
        <Power address={result.data.address} />
      )}
    </>
  );
}
function Power({ address }: { address: string }) {
  const result = useRead((signal) => projectPower(address, signal));
  if ("message" in result)
    return <p role="status">Projected power: {result.message}</p>;
  const grid = result.data;
  return (
    <section>
      <h3>Projected power</h3>
      <p>
        {grid.on ? "Online" : "Off"} · {fixed(grid.used)} /{" "}
        {fixed(grid.capacity)} MW
      </p>
      <p>Chain clock: {new Date(Number(grid.clock)).toISOString()}</p>
      <h4>Fuel pools</h4>
      <ul>
        {grid.pools.map((pool) => (
          <li key={pool.typeId}>
            Type {pool.typeId} · {fixed(pool.quantity)} kg ·{" "}
            {pool.remainingMs === null
              ? "No runout projected"
              : `${pool.remainingMs / 60000n} min at unchanged load`}
          </li>
        ))}
      </ul>
      <h4>Module status</h4>
      <ul>
        {[...grid.generators, ...grid.modules].map((item, index) => (
          <li key={`${index}:${item.id}`}>
            {item.id} · {item.status}
          </li>
        ))}
      </ul>
    </section>
  );
}
function Riders() {
  const result = useRead(readRiders);
  return (
    <>
      <h2>Riders</h2>
      <p>Recent character creation records · Stillness</p>
      {"message" in result ? (
        <p role="status">{result.message}</p>
      ) : result.data.length ? (
        <ul>
          {result.data.map((row) => (
            <li key={row.address}>
              {row.id} · Checkpoint {row.checkpoint}
            </li>
          ))}
        </ul>
      ) : (
        <p>No verified records in this sample</p>
      )}
    </>
  );
}
function Inspector() {
  const [id, setId] = useState(""),
    [request, setRequest] = useState<{ id: string; key: number }>();
  return (
    <>
      <h2>Assembly Status</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setRequest({ id: id.trim(), key: (request?.key ?? 0) + 1 });
        }}
      >
        <label>
          Entity object or item ID{" "}
          <input
            required
            value={id}
            onChange={(event) => {
              setId(event.target.value);
              setRequest(undefined);
            }}
            maxLength={66}
            pattern="(0x[0-9a-fA-F]{64}|[1-9][0-9]{0,19})"
          />
        </label>{" "}
        <button>Inspect</button>
      </form>
      <button
        onClick={() => {
          setId("");
          setRequest({ id: "", key: (request?.key ?? 0) + 1 });
        }}
      >
        Inspect sample entity
      </button>
      {request && <Lookup key={request.key} id={request.id} />}
    </>
  );
}
function Intel({ map }: { map: boolean }) {
  const result = useRead(readIntel);
  return (
    <>
      <h2>{map ? "Known Space" : "Intel"}</h2>
      {map && <p>Gate routes: unverified</p>}
      <h3>{map ? "Systems in sampled killmails" : "Killmail sample"}</h3>
      {"message" in result ? (
        <p role="status">{result.message}</p>
      ) : (
        <>
          <p>Checkpoint {result.data.checkpoint} · First object page</p>
          {result.data.rows.length ? (
            <ul>
              {(map
                ? [...new Set(result.data.rows.map((row) => row.system))]
                : result.data.rows.map(
                    (row) => `${row.id} · System ${row.system}`,
                  )
              ).map((row) => (
                <li key={row}>{row}</li>
              ))}
            </ul>
          ) : (
            <p>No verified records in this sample</p>
          )}
        </>
      )}
    </>
  );
}
function CatalogRows({ kind }: { kind: CatalogKind }) {
  const result = useRead((signal) => readCatalog(kind, signal));
  const [search, setSearch] = useState("");
  if ("message" in result) return <p role="status">{result.message}</p>;
  const rows = result.data.filter((row) =>
    `${row.id} ${row.name}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <p>
        {result.data.length} {kind} ·{" "}
        <a href={`${api}/v2/${kind}`}>Stillness API</a>
      </p>
      <label>
        Find{" "}
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <ul>
        {rows.slice(0, 50).map((row) => (
          <li key={row.id}>
            {row.name} · {row.id}
          </li>
        ))}
      </ul>
      <p>
        {Math.min(50, rows.length)} of {rows.length} matches
      </p>
    </>
  );
}
function Catalog() {
  const [kind, setKind] = useState<CatalogKind>("types");
  return (
    <>
      <h2>Game Data</h2>
      <p>Stillness · World API</p>
      <label>
        Catalog{" "}
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value as CatalogKind)}
        >
          <option value="types">Item types</option>
          <option value="ships">Ship types</option>
          <option value="tribes">Tribes</option>
        </select>
      </label>
      <CatalogRows key={kind} kind={kind} />
    </>
  );
}
export default function SigilsApp() {
  const page = useSyncExternalStore(subscribe, () =>
    resolvePage(location.pathname, location.hash),
  );
  const [compactEntry, setCompactEntry] = useState(() => page !== "dashboard" && page !== "retired");
  const kiosk = compactEntry && page !== "dashboard" && page !== "retired";
  const [muted, setMuted] = useState(isMuted);
  return (
    <div className={`app-shell sigils${kiosk ? " sigils-kiosk" : ""}`}>
      <a className="sigils-skip" href="#sigils-content" onClick={event => {
        event.preventDefault();
        document.getElementById("sigils-content")?.focus();
      }}>Skip to content</a>
      {!kiosk && <>
        <div className="sigils-status">
          <div className="cycle-status"><strong>Cycle 8 · Sigils</strong> · <a href={upstream}>World manifest ↗</a></div>
          <div className="sigils-utilities">
            <button type="button" aria-label={muted ? "Unmute UI sounds" : "Mute UI sounds"}
              aria-pressed={muted} onClick={() => {
                const next = toggleMuted();
                setMuted(next);
                if (!next) playPowerOn();
              }}>{muted ? "Sound off" : "Sound on"}</button>
            <span>Read-only</span>
          </div>
        </div>
        <header className="hud-panel sigils-masthead">
          <p className="sigils-eyebrow">EVE FRONTIER &nbsp;·&nbsp; SUI TESTNET &nbsp;·&nbsp; HACKATHON 2026 WINNER</p>
          <h1>C<span>radle</span>OS</h1>
          <button className="sigils-reload" aria-label="Reload" title="Reload" onClick={() => location.reload()}>↻</button>
          <p className="sigils-features">Assembly Status &nbsp;·&nbsp; Intel &nbsp;·&nbsp; Known Space &nbsp;·&nbsp; Arcade &nbsp;·&nbsp; Riders &nbsp;·&nbsp; Game Data</p>
          <img src={`${import.meta.env.BASE_URL}ef-wordmark.svg`} alt="EVE FRONTIER" />
          <p className="sigils-network">Stillness · Sui testnet</p>
        </header>
      </>}
      <nav className="sigils-tabs" aria-label="Main">
          {kiosk && <a href="/#/dashboard" onClick={() => setCompactEntry(false)}>← Home</a>}
          {Object.entries(pages).map(([key, label]) => (
            <a
              key={key}
              aria-current={page === key ? "page" : undefined}
              href={`/#/${key}`}
              onClick={key === "dashboard" ? () => setCompactEntry(false) : undefined}
            >
              {label}
            </a>
          ))}
      </nav>
      <main key={page} id="sigils-content" tabIndex={-1} className="content-panel">
        <div className="hud-panel sigils-panel">
        <Suspense fallback={<p>Loading…</p>}>
          {page === "dashboard" ? (
            <Deployment />
          ) : page === "structures" ? (
            <Inspector />
          ) : page === "query" ? (
            <Riders />
          ) : page === "gamedata" ? (
            <Catalog />
          ) : page === "intel" || page === "known-space" ? (
            <Intel map={page === "known-space"} />
          ) : page === "arcade" ? (
            <Arcade />
          ) : (
            <>
              <h2>Not deployed for Sigils</h2>
              <p>No wallet actions available.</p>
              <a href="/#/dashboard">World addresses</a>
            </>
          )}
        </Suspense>
        </div>
      </main>
      <footer className="sigils-footer"><a href="/" aria-label="CradleOS home">CradleOS</a><span>Stillness · Read-only</span><a href="/guide/">Guide ↗</a></footer>
    </div>
  );
}

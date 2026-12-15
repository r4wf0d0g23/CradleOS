import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { iconAssetUrl, validateGameIcons, type GameIcons } from "./gameIcons";

const data = () => JSON.parse(readFileSync("public/data/icons-cycle8-3849587/manifest.json", "utf8")) as GameIcons;
describe("current-client icon identity and paths", () => {
  it("joins client art by ID and never presents placeholder or external art", () => {
    const pack = validateGameIcons(data());
    expect(pack.types[97940].source).toBe("res:/ui/texture/icons/frontier/regolith/frontier_regolith_97940.png");
    expect(pack.types[88335]).toBeUndefined();
    expect(Object.values(pack.types).every((x) => x.source === null || x.source.startsWith("res:/"))).toBe(true);
    expect(pack.counts).toMatchObject({ ui: 0, library: 0 });
    expect(pack.types[99282]).toMatchObject({ asset: null, source: null, reason: "Client ships placeholder artwork only" });
    expect(pack.types[83978]).toBeUndefined();
    expect(Object.values(pack.types).some((x) => x.source?.includes("uniqueitemplaceholder"))).toBe(false);
    expect(pack.counts.resolved).toBe(pack.counts.types - Object.values(pack.types).filter((x) => x.asset === null).length);
  });
  it("rejects wrong-world, wrong-build and prior-cycle packs", () => {
    for (const change of [{ world: "old" }, { build: "3573151" }, { cycle: 7 }, { name: "Vestiges" }]) expect(() => validateGameIcons({ ...data(), ...change })).toThrow();
  });
  it("rejects external/traversal paths, external sources and inconsistent coverage", () => {
    for (const asset of ["https://evil.test/a.png", "../assets/a.png", "/assets/a.png", "assets/a.png"]) {
      const pack = data(); pack.types[97940].asset = asset;
      expect(() => validateGameIcons(pack)).toThrow(); expect(iconAssetUrl(asset)).toBeNull();
    }
    const remote = data(); remote.types[97940].source = "https://artifacts.evefrontier.com/types/97940.png";
    expect(() => validateGameIcons(remote)).toThrow();
    const pack = data(); pack.counts.resolved--; expect(() => validateGameIcons(pack)).toThrow();
  });
  it("supports root and subpath deployments without modifying asset identity", () => {
    const asset = data().types[97940].asset!;
    expect(iconAssetUrl(asset, "/data/icons")).toBe(`/data/icons/${asset}`);
    expect(iconAssetUrl(asset, "/CradleOS/data/icons")).toBe(`/CradleOS/data/icons/${asset}`);
    expect(iconAssetUrl(null)).toBeNull();
  });
});

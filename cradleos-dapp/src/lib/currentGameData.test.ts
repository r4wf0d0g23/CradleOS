import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  CURRENT_DATA_WORLD,
  filterSchemas,
  filterItems,
  rangeLabel,
  rawUnitLabel,
  validateChemistryLinks,
  validateCurrentData,
  type DataFiles,
} from "./currentGameData";
const read = <K extends keyof DataFiles>(name: K) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../public/data/game-data-cycle8-3849587/${name}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as DataFiles[K];
const catalog = read("catalog"),
  chemistry = read("chemistry");
describe("current native reference snapshot", () => {
  it("prioritizes exact item names and treats numeric queries as IDs", () => {
    const all = read("catalog");
    expect(filterItems(all.items, "RASP")[0].id).toBe(98323);
    expect(filterItems(all.items, "98323").map((x) => x.id)).toEqual([98323]);
    expect(filterItems(all.items, "Assembler")[0].id).toBe(98511);
  });

  it("keeps raw unit semantics instead of asserting display conversions", () => {
    const attrs = read("attributes");
    expect(rawUnitLabel(101, attrs.units)).toBe("Milliseconds (#101)");
    expect(rawUnitLabel(127, chemistry.units)).toBe("Absolute Percent (#127)");
    expect(rawUnitLabel(undefined, chemistry.units)).toBe("");
  });
  it("rejects malformed rendered text and numeric fields", () => {
    const mutations: [keyof DataFiles, (x: any) => void][] = [
      ["catalog", (x) => (x.items[0].category = {})],
      ["catalog", (x) => (x.items[0].group = {})],
      ["chemistry", (x) => (x.properties[7].kind = {})],
      ["chemistry", (x) => (x.properties[7].naturalMin = {})],
      ["chemistry", (x) => (x.traits[58].internalName = {})],
      ["attributes", (x) => (x.definitions[9].label = {})],
      ["attributes", (x) => (x.units[101].name = {})],
      ["changes", (x) => (x.typeDelta.added = {})],
    ];
    for (const [file, mutate] of mutations) {
      const value = read(file);
      mutate(value);
      expect(() => validateCurrentData(file, value)).toThrow();
    }
  });

  for (const file of [
    "meta",
    "catalog",
    "chemistry",
    "attributes",
    "events",
    "changes",
  ] as const)
    it(`validates actual ${file} payload`, () => {
      expect(validateCurrentData(file, read(file)).build).toBe("3849587");
    });
  it("validates trait-only and fractional schema references", () => {
    validateChemistryLinks(chemistry, catalog);
    const foam = chemistry.schemas.find((r) => r.id === 173)!;
    expect(foam.duration).toBe(1);
    expect(foam.inputs).toEqual([
      { index: 0, typeID: null, quantity: null, volume: 0.2, traits: [208] },
    ]);
    expect(foam.outputs[0]).toEqual({
      index: 0,
      typeID: 89089,
      quantity: 8,
      yieldRule: null,
    });
  });
  it("preserves schema entitlements and facility limits", () => {
    const r = chemistry.schemas.find((r) => r.id === 293)!;
    expect(r.entitlement).toBe("sigil_projector_skull");
    expect(r.facilities).toEqual([{ typeID: 98511, maxMultiplier: 1 }]);
    expect(chemistry.schemas.find((r) => r.id === 173)!.entitlement).toBeNull();
  });
  it("requires exactly one input amount: quantity or volume", () => {
    for (const change of [
      { quantity: null, volume: null },
      { quantity: 1, volume: 0.2 },
      { quantity: null, volume: 0 },
      { quantity: null, volume: Infinity },
    ]) {
      const d = structuredClone(chemistry);
      Object.assign(d.schemas.find((r) => r.id === 173)!.inputs[0], change);
      expect(() => validateCurrentData("chemistry", d)).toThrow();
    }
  });
  it("keeps duplicate names distinct and only types the client publishes", () => {
    for (const id of [98323, 99396])
      expect(catalog.items.some((x) => x.id === id)).toBe(true);
    // Smart Turret, D1 Fuel and Field Cairn remain in the World API; Reiver and USV were Cycle 7 ships.
    // Refinery, Heavy Storage and EREV build sites and Feral Data are still flagged published but nothing uses them.
    // Water Ice, Printed Circuits, Coilgun Ammo 1 (S), Kerogen Tar and the Quarrier NPC have material or type rows
    // but no current schema accepts them and no current module fires them.
    for (const id of [
      84556, 88335, 93228, 87848, 81609, 91703, 91715, 98460, 72244, 78423,
      84180, 82133, 88234, 99393,
    ])
      expect(catalog.items.some((x) => x.id === id)).toBe(false);
    expect(
      catalog.items.every((x) => x.published === 1 && x.clientRecord),
    ).toBe(true);
    for (const change of [
      { published: 0 },
      { published: null },
      { clientRecord: false },
    ]) {
      const d = structuredClone(catalog);
      Object.assign(d.items[0], change);
      expect(() => validateCurrentData("catalog", d)).toThrow();
    }
  });
  it("resolves every trait input to a current material and drops rules for retired schemas", () => {
    const fits = (typeId: string, traitId: number) => {
      const limits = chemistry.traits[traitId].properties;
      const ranges = new Map(
        chemistry.neotypes[typeId].properties.map((p) => [p.propertyID, p]),
      );
      return (
        limits.length > 0 &&
        limits.every((limit) => {
          const have = ranges.get(limit.propertyID);
          return (
            have !== undefined &&
            (limit.minValue === undefined ||
              (have.maxValue ?? have.minValue!) >= limit.minValue) &&
            (limit.maxValue === undefined || have.minValue! <= limit.maxValue)
          );
        })
      );
    };
    const inputs = chemistry.schemas.flatMap((r) =>
      r.inputs.filter((x) => x.typeID === null),
    );
    expect(inputs.length).toBeGreaterThan(100);
    let byProperties = 0;
    for (const input of inputs)
      if (
        Object.keys(chemistry.neotypes).some((id) =>
          input.traits.every((trait) => fits(id, trait)),
        )
      )
        byProperties++;
    // The rest are filled by explicitly tagged materials, which the exporter checks before writing.
    expect(byProperties).toBeGreaterThan(inputs.length / 2);
    const rules = JSON.parse(
      readFileSync(
        "public/data/game-data-cycle8-3849587/chemistry-rules.json",
        "utf8",
      ),
    ).tables as Record<string, Record<string, unknown>>;
    const ids = new Set(chemistry.schemas.map((r) => String(r.id)));
    for (const name of ["recipeoutputtransform", "recipederivationwiring"])
      expect(Object.keys(rules[name]).every((id) => ids.has(id))).toBe(true);
  });
  it("lists only schemas a published facility can run", () => {
    const ids = new Set(catalog.items.map((x) => x.id));
    expect(chemistry.schemas).toHaveLength(195);
    for (const r of chemistry.schemas) {
      expect(r.facilities.length).toBeGreaterThan(0);
      for (const x of [...r.inputs, ...r.outputs, ...r.facilities])
        if (x.typeID !== null) expect(ids.has(x.typeID)).toBe(true);
    }
    // No facility lists these in build 3849587: recycled lens and the dogma test module.
    for (const id of [111, 11])
      expect(chemistry.schemas.some((r) => r.id === id)).toBe(false);
  });
  it("keeps only explicit quantity units", () => {
    expect(catalog.items.find((x) => x.id === 96713)?.quantityKind).toBe(
      "continuous",
    );
    expect(catalog.items.find((x) => x.id === 98323)?.quantityKind).toBeNull();
  });
  it("preserves absent bounds and real zero", () => {
    expect(rangeLabel({ propertyID: 1 })).toBe("Required");
    expect(rangeLabel({ propertyID: 1, minValue: 0 })).toBe("≥ 0");
    expect(rangeLabel({ propertyID: 1, maxValue: 0 })).toBe("≤ 0");
    expect(rangeLabel({ propertyID: 1, minValue: 0, maxValue: 0 })).toBe("0");
  });
  it("searches by schema, item, trait and exact ID", () => {
    const items = new Map(catalog.items.map((x) => [x.id, x]));
    expect(filterSchemas(chemistry, items, "173").map((x) => x.id)).toEqual([
      173,
    ]);
    expect(
      filterSchemas(chemistry, items, "89089").some((x) => x.id === 173),
    ).toBe(true);
    expect(
      filterSchemas(chemistry, items, chemistry.traits[208].name).some(
        (x) => x.id === 173,
      ),
    ).toBe(true);
  });
  for (const field of [
    "build",
    "world",
    "cycle",
    "schemaVersion",
    "server",
  ] as const)
    it(`rejects incorrect ${field} on every payload`, () => {
      for (const file of [
        "meta",
        "catalog",
        "chemistry",
        "attributes",
        "events",
        "changes",
      ] as const) {
        const value = read(file);
        Object.assign(value, {
          [field]: field === "world" ? CURRENT_DATA_WORLD + "bad" : "wrong",
        });
        expect(() => validateCurrentData(file, value)).toThrow();
      }
    });
  it("rejects malformed references without rounding quantities", () => {
    const d = structuredClone(chemistry);
    d.schemas[0].inputs[0].traits.push(999999);
    expect(() => validateCurrentData("chemistry", d)).toThrow();
    const missing = structuredClone(catalog);
    missing.items = missing.items.filter((x) => x.id !== 89089);
    expect(() => validateChemistryLinks(chemistry, missing)).toThrow();
  });
  it("rejects duplicate slots, nonfinite and zero quantities", () => {
    for (const q of [NaN, Infinity, 0, -1]) {
      const d = structuredClone(chemistry);
      d.schemas[0].inputs[0].quantity = q;
      expect(() => validateCurrentData("chemistry", d)).toThrow();
    }
    const d = structuredClone(chemistry);
    d.schemas[0].inputs.push(d.schemas[0].inputs[0]);
    expect(() => validateCurrentData("chemistry", d)).toThrow();
  });
  it("rejects inverted bounds but accepts absent limits", () => {
    const d = structuredClone(chemistry);
    d.traits[58].properties[0] = { propertyID: 7, minValue: 2, maxValue: 1 };
    expect(() => validateCurrentData("chemistry", d)).toThrow();
    d.traits[58].properties[0] = { propertyID: 7 };
    expect(() => validateCurrentData("chemistry", d)).not.toThrow();
  });
  it("keeps units outside traits when not specified", () => {
    const noUnit = Object.values(chemistry.properties).filter(
      (p) => p.unitID === undefined,
    );
    expect(noUnit).toHaveLength(124);
    expect(chemistry.neotypes[96052]).toBeUndefined();
    const ids = new Set(catalog.items.map((x) => String(x.id)));
    expect(Object.keys(chemistry.neotypes).every((id) => ids.has(id))).toBe(true);
  });
});

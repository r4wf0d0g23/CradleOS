import { afterEach, expect, it, vi } from "vitest";
import { onRequest as firstFilm } from "../../functions/api/origins/chapter-1/video";
import { onRequest as secondFilm } from "../../functions/api/origins/chapter-2/video";
import { onRequest as icons } from "../../functions/api/icons";
import { onRequest as iconItem } from "../../functions/api/icons/[[path]]";

afterEach(() => vi.unstubAllGlobals());
it("does not serve retired media or icon data through any Pages handler", async () => {
  vi.stubGlobal("fetch", vi.fn());
  for (const handler of [firstFilm, secondFilm, icons, iconItem]) {
    const response = handler();
    expect(response.status).toBe(410);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  }
  expect(fetch).not.toHaveBeenCalled();
});

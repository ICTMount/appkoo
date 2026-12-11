import { describe, expect, it } from "vitest";
import { HLAVA_MOBIL, MANIFEST, souborMobilu } from "../src/web/pwa.js";

describe("příprava pro telefony (přidání na plochu iOS / Android)", () => {
  it("manifest: název, samostatné okno, ikony 192 a 512 včetně maskable", () => {
    const m = JSON.parse(MANIFEST);
    expect(m).toMatchObject({ short_name: "AppKoo", display: "standalone", start_url: "/", scope: "/" });
    expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  });
  it("soubory: manifest, SVG ikona, PNG ikony (i výchozí cesta iOS); jiné cesty nic", () => {
    expect(souborMobilu("/manifest.webmanifest")?.typ).toMatch(/^application\/manifest\+json/);
    expect(souborMobilu("/ikona.svg")?.typ).toMatch(/^image\/svg\+xml/);
    for (const c of ["/ikona-180.png", "/ikona-192.png", "/ikona-512.png", "/apple-touch-icon.png"]) {
      const s = souborMobilu(c)!;
      expect(s.typ).toBe("image/png");
      // podpis PNG
      expect((s.telo as Buffer).subarray(1, 4).toString("latin1")).toBe("PNG");
    }
    expect(souborMobilu("/zakazka/1")).toBeNull();
    expect(souborMobilu("/ikona-999.png")).toBeNull();
  });
  it("hlavička stránky: viewport s bezpečnými okraji, manifest s přihlášením, ikona pro iOS", () => {
    expect(HLAVA_MOBIL).toContain("viewport-fit=cover");
    expect(HLAVA_MOBIL).toContain('rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"');
    expect(HLAVA_MOBIL).toContain('rel="apple-touch-icon" href="/ikona-180.png"');
  });
});

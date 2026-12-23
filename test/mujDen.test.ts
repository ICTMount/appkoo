import { describe, expect, it } from "vitest";
import { polozkyDne, strankaMehoDne } from "../src/web/mujDen.js";
import { akcePozadavku } from "../src/web/log.js";

const u = (od: string, do_: string, summary: string, o: Partial<{ location: string; description: string; barvaId: string }> = {}) => ({
  summary,
  location: o.location ?? "",
  description: o.description ?? "",
  od: new Date(od),
  do: new Date(do_),
  barvaId: o.barvaId ?? null,
});

describe("Můj den – zakázky technika z kalendáře", () => {
  const udalosti = [
    u("2026-12-28T12:00:00Z", "2026-12-28T14:00:00Z", "Hristov - VOLNY", { barvaId: "10" }),
    u("2026-12-28T08:00:00Z", "2026-12-28T10:00:00Z", "Hristov - FTTH CETIN O-8560000001 Zkušební SLA 30.12.2026 12:00 (AP)", {
      location: "Praha, Kolbenova 5, 19000",
      description: "ZAKÁZKA: O-8560000001 · S7 1-D4O3JTD\nTEL: +420 600 000 001\nFLEX ten den – jen do 14 h\n‼ DŮLEŽITÉ INFO PRO TECHNIKA: zvonek nefunguje, volat\nČÍSLO PATRA A BYTU: 2 / 9\n\nINSTALAČNÍ PŘEDPIS:\ntext\n\nAPPKOO: https://appkoo.example/?q=O-8560000001\n[SHEET2CAL] K1",
    }),
    u("2026-12-29T08:00:00Z", "2026-12-29T10:00:00Z", "Hristov - FTTH O-8560000002 Jiný den"),
  ];

  it("jen události daného dne, seřazené podle času; zakázka má typ, O-ID, flex, důležité info a telefon", () => {
    const p = polozkyDne(udalosti, "2026-12-28", ["Hristov"]);
    expect(p.map((x) => [x.cas, x.druh])).toEqual([["08:00–10:00", "zakazka"], ["12:00–14:00", "volno"]]);
    expect(p[0]).toMatchObject({ typ: "FTTH CETIN", oCisla: ["O-8560000001"], adresa: "Praha, Kolbenova 5, 19000", flex: "FLEX den", dulezite: "zvonek nefunguje, volat", telefon: "+420600000001" });
    expect(p[0]!.nazev.startsWith("FTTH CETIN O-8560000001")).toBe(true);
    // patička (odkaz AppKoo, značka SHEET2CAL) do popisu nepatří
    expect(p[0]!.popis.join("\n")).not.toMatch(/APPKOO:|SHEET2CAL/);
    expect(p[1]).toMatchObject({ oCisla: [], flex: null, telefon: null });
  });

  it("stránka: navigace k adrese, odkaz na zakázku podle O-ID, bez technika hlášení", () => {
    const stav = { posledniExport: new Date("2026-12-23T07:00:00Z") } as never;
    const html = strankaMehoDne({ den: "2026-12-28", dnes: "2026-12-23", technik: "Hristov", vyber: null, polozky: polozkyDne(udalosti, "2026-12-28", ["Hristov"]), zive: true, nacteno: "08:30" }, stav, "antonh@ictmount.com");
    expect(html).toContain("https://www.google.com/maps/dir/?api=1&amp;destination=Praha%2C%20Kolbenova%205%2C%2019000");
    expect(html).toContain('href="/o/O-8560000001"');
    expect(html).toContain('href="tel:+420600000001"');
    expect(html).toContain("1 zakázka");
    expect(html).toContain("/muj-den?den=2026-12-29");
    expect(html).not.toContain('name="t"'); // technik si jiného technika nevybírá
    const bez = strankaMehoDne({ den: "2026-12-28", dnes: "2026-12-23", technik: null, vyber: null, polozky: [], zive: false, nacteno: "08:30" }, stav, "nekdo@ictmount.com");
    expect(bez).toContain("není v číselníku Technici přiřazený žádný technik");
  });

  it("historie uživatelů: otevření Mého dne se zapisuje", () => {
    expect(akcePozadavku("GET", new URL("http://x/muj-den?den=2026-12-28"), 200)).toMatchObject({ akce: "mujden", detail: "2026-12-28" });
  });
});

import { describe, expect, it } from "vitest";
import { denniSouhrn, sestavSouhrn, textSouhrnu } from "../src/gcal/souhrn.js";
import type { UdalostKontroly, ZakazkaKontroly } from "../src/gcal/kontrola.js";
import { strankaNesouladu } from "../src/web/nesoulady.js";

const d = (s: string) => new Date(`${s}:00Z`);
const z = (o: string, termin: string | null, technik: string, adresa: string, s7 = "1-AAAAAAA"): ZakazkaKontroly =>
  ({ idAktivity: `A-${o}`, idObjednavkyZaklad: o, idS7: s7, technik, termin: termin ? { od: d(termin), do: new Date(d(termin).getTime() + 7_200_000) } : null, adresa, uzavreno: false }) as ZakazkaKontroly;
const u = (id: string, od: string, summary: string, location: string): UdalostKontroly => ({ kalendar: "K1", id, summary, description: "", location, od: d(od), technik: ["Hristov"] });

const obdobi = { od: d("2026-12-28T00:00"), do: d("2027-01-04T00:00") };
const ted = d("2026-12-28T07:05");

describe("denní souhrn nesouladů MWF ↔ kalendář", () => {
  const zakazky = [
    z("O-8560000001", "2026-12-28T08:00", "Hristov", "Praha, Kolbenova 5"), // sedí
    z("O-8560000002", "2026-12-29T08:00", "Hristov", "Praha, Sokolovská 100/20"), // v kalendáři o den dřív
    z("O-8560000003", "2026-12-30T10:00", "Hristov", "Praha, Vysočanská 1"), // v kalendáři chybí
  ];
  const udalosti = [
    u("e1", "2026-12-28T08:00", "Hristov - FTTH O-8560000001 Zákazník A", "Praha, Kolbenova 5"),
    u("e2", "2026-12-28T10:00", "Hristov - FTTH O-8560000002 Zákazník B", "Praha, Sokolovská 100/20"),
    u("e3", "2026-12-28T12:00", "Hristov - VOLNY", ""),
  ];
  const s = sestavSouhrn(zakazky, udalosti, obdobi, ted);

  it("červené kontrolky a zakázky chybějící v kalendáři, seřazené podle dne; VOLNY se nepočítá", () => {
    expect(s.porovnano).toBe(2);
    expect(s.nesoulady.map((n) => [n.den, n.oid, n.druh])).toEqual([
      ["2026-12-28", "O-8560000002", "nesedi"],
      ["2026-12-30", "O-8560000003", "chybi"],
    ]);
    expect(s.nesoulady[0]).toMatchObject({ cas: "10:00", technik: "Hristov" });
    expect(s).toMatchObject({ od: "2026-12-28", do: "2027-01-03" });
  });

  it("zpráva do Chatu: zakázka podle ID O- s odkazem, bez jména zákazníka", () => {
    const t = textSouhrnu(s, "https://appkoo.example/");
    expect(t).toContain("Nesouladů: *2* (z toho 1 chybí v kalendáři)");
    expect(t).toContain("<https://appkoo.example/o/O-8560000002|O-8560000002>");
    expect(t).toContain("<https://appkoo.example/nesoulady|Otevřít přehled v AppKoo>");
    expect(t).not.toContain("Zákazník");
    expect(textSouhrnu(sestavSouhrn(zakazky.slice(0, 1), udalosti.slice(0, 1), obdobi, ted))).toContain("Bez nesouladů: 1 porovnaných událostí");
  });

  it("dlouhý souhrn se zkrátí na 25 řádků s odkazem na zbytek", () => {
    const hodne = Array.from({ length: 40 }, (_, i) => u(`x${i}`, "2026-12-28T08:00", `Hristov - FTTH O-85700000${String(i).padStart(2, "0")} X`, "Praha, Nová 1"));
    const t = textSouhrnu(sestavSouhrn([], hodne, obdobi, ted), "https://appkoo.example");
    expect(t).toContain("… a dalších 15 – celý přehled v AppKoo");
    expect(t.length).toBeLessThan(4096);
  });

  it("stránka přehledu: tabulka po dnech, odkaz na zakázku a na kalendář dne", () => {
    const html = strankaNesouladu(s, d("2026-12-28T07:00"), { posledniExport: d("2026-12-28T06:45") } as never, "a@ictmount.com");
    expect(html).toContain('href="/o/O-8560000003"');
    expect(html).toContain('href="/kalendar?den=2026-12-30"');
    expect(html).toContain("chybí v kalendáři");
    expect(html).toContain("kalendáře synchronizovány 07:00");
  });

  it("odeslání: jen v pracovní den po nastavené hodině a jen jednou denně; při chybě se značka vrátí", async () => {
    const znacky = new Set<string>();
    const db = {
      query: async (sql: string, p: unknown[] = []) => {
        if (/^INSERT INTO sync_stav/.test(sql)) { if (znacky.has(String(p[0]))) return { rows: [] }; znacky.add(String(p[0])); return { rows: [{ klic: p[0] }] }; }
        if (/^DELETE FROM sync_stav WHERE klic = /.test(sql)) { znacky.delete(String(p[0])); return { rows: [] }; }
        return { rows: [] };
      },
    } as never;
    const odeslano: string[] = [];
    const ok = (async (_u: string, o: { body: string }) => { odeslano.push(JSON.parse(o.body).text); return { ok: true, status: 200 }; }) as never;
    const n = { webhook: "https://chat.example/hook" };
    expect(await denniSouhrn(db, [], n, d("2026-12-27T09:00"), ok)).toBeNull(); // neděle
    expect(await denniSouhrn(db, [], n, d("2026-12-28T06:45"), ok)).toBeNull(); // před 7:00
    expect(await denniSouhrn(db, [], n, d("2026-12-28T07:05"), (async () => ({ ok: false, status: 500 })) as never).catch((e: Error) => e.message)).toBe("Google Chat odpověděl 500");
    expect(await denniSouhrn(db, [], n, d("2026-12-28T07:20"), ok)).toEqual({ nesouladu: 0, oranzovych: 0, porovnano: 0 });
    expect(await denniSouhrn(db, [], n, d("2026-12-28T07:35"), ok)).toBeNull(); // dnes už odesláno
    expect(odeslano).toHaveLength(1);
    expect(odeslano[0]).toContain("Bez nesouladů");
  });
});

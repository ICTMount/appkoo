import { describe, expect, it } from "vitest";
import { csvStatistiky, dalsiObdobi, mesicObdobi, obdobiZDotazu, pondeliTydne, predchoziObdobi, sestavStatistiku, strankaStatistiky, tydenObdobi, vychoziObdobi } from "../src/web/statistika.js";

describe("statistika používání – kalendářní týden a měsíc", () => {
  it("týden je celý Po–Ne, měsíc celý od 1. do posledního dne se sloupci po týdnech", () => {
    expect(pondeliTydne("2026-12-13")).toBe("2026-12-07"); // neděle patří k týdnu od pondělí 7. 12.
    const t = tydenObdobi("2026-12-09");
    expect(t).toMatchObject({ typ: "tyden", od: "2026-12-07", doExkl: "2026-12-14", dni: 7 });
    expect(t.sloupce.map((s) => s.nazev)).toEqual(["Po", "Út", "St", "Čt", "Pá", "So", "Ne"]);
    const m = mesicObdobi("2026-12-12");
    expect(m).toMatchObject({ typ: "mesic", od: "2026-12-01", doExkl: "2027-01-01", dni: 31 });
    expect(m.sloupce.map((s) => s.nazev)).toEqual(["1.12.–6.12.", "7.12.–13.12.", "14.12.–20.12.", "21.12.–27.12.", "28.12.–31.12."]);
    expect(mesicObdobi("2027-02-10")).toMatchObject({ od: "2027-02-01", doExkl: "2027-03-01", dni: 28 });
    expect(predchoziObdobi(m).od).toBe("2026-11-01");
    expect(dalsiObdobi(m).od).toBe("2027-01-01");
    expect(predchoziObdobi(t).od).toBe("2026-11-30");
  });
  it("výchozí období je poslední uplynulé: týden o víkendu právě končící, jinak předchozí; měsíc předchozí", () => {
    expect(vychoziObdobi("tyden", "2026-12-12").od).toBe("2026-12-07"); // sobota
    expect(vychoziObdobi("tyden", "2026-12-14").od).toBe("2026-12-07"); // pondělí → minulý týden
    expect(vychoziObdobi("tyden", "2026-12-11").od).toBe("2026-11-30"); // pátek – týden ještě běží
    expect(vychoziObdobi("mesic", "2026-12-12").od).toBe("2026-11-01");
    expect(vychoziObdobi("mesic", "2027-01-05").od).toBe("2026-12-01");
    expect(obdobiZDotazu(new URLSearchParams("obdobi=mesic&den=2026-12-20"), "2026-12-12").od).toBe("2026-12-01");
    expect(obdobiZDotazu(new URLSearchParams("den=2026-12-03"), "2026-12-12").od).toBe("2026-11-30");
    expect(obdobiZDotazu(new URLSearchParams("den=nesmysl"), "2026-12-12").od).toBe("2026-12-07");
  });

  const radky = [
    { email: "a@x.cz", den: "2026-12-07", akce: "hledani", pocet: 10 },
    { email: "a@x.cz", den: "2026-12-07", akce: "detail", pocet: 30 },
    { email: "a@x.cz", den: "2026-12-09", akce: "zapis", pocet: 4 },
    { email: "b@x.cz", den: "2026-12-11", akce: "detail", pocet: 5 },
    { email: "b@x.cz", den: "2026-12-12", akce: "detail", pocet: 9 }, // sobota – do kalendářního týdne patří
    { email: "b@x.cz", den: "2026-12-14", akce: "detail", pocet: 99 }, // další týden
  ];
  const souhrny = [
    { email: "a@x.cz", zakazek: 22, zapisu: 3, prvni: new Date("2026-12-07T07:05:00Z"), posledni: new Date("2026-12-09T15:40:00Z") },
    { email: "b@x.cz", zakazek: 5, zapisu: 0, prvni: new Date("2026-12-11T09:00:00Z"), posledni: new Date("2026-12-12T09:30:00Z") },
  ];
  const role = new Map([["a@x.cz", "koordinátorka"], ["b@x.cz", "technik"], ["c@x.cz", "jen čtení"]]);

  it("týden: součty po uživatelích a dnech včetně víkendu, neaktivní uživatel z číselníku s nulami", () => {
    const s = sestavStatistiku(tydenObdobi("2026-12-07"), radky, souhrny, role);
    expect(s.uzivatele.map((u) => u.email)).toEqual(["a@x.cz", "b@x.cz", "c@x.cz"]);
    expect(s.uzivatele[0]).toMatchObject({ dny: [40, 0, 4, 0, 0, 0, 0], celkem: 44, aktivnichDni: 2, zakazek: 22, zapisu: 3, role: "koordinátorka" });
    expect(s.uzivatele[0]!.akce).toEqual({ hledani: 10, detail: 30, zapis: 4 });
    expect(s.uzivatele[1]).toMatchObject({ dny: [0, 0, 0, 0, 5, 9, 0], celkem: 14, aktivnichDni: 2 });
    expect(s.uzivatele[2]).toMatchObject({ celkem: 0, aktivnichDni: 0 });
    expect(s).toMatchObject({ dny: [40, 0, 4, 0, 5, 9, 0], celkem: 58, aktivnich: 2 });
  });
  it("měsíc: sloupce po týdnech, aktivní dny se počítají po dnech", () => {
    const s = sestavStatistiku(mesicObdobi("2026-12-01"), radky, souhrny, role);
    expect(s.uzivatele[0]).toMatchObject({ email: "b@x.cz", dny: [0, 14, 99, 0, 0], celkem: 113, aktivnichDni: 3 });
    expect(s.uzivatele[1]).toMatchObject({ email: "a@x.cz", dny: [0, 44, 0, 0, 0], aktivnichDni: 2 });
  });
  it("stránka a CSV", () => {
    const s = sestavStatistiku(tydenObdobi("2026-12-07"), radky, souhrny, role);
    const html = strankaStatistiky(s, { posledniExport: null, stariHodin: null } as never, "x@x.cz", "2026-12-12");
    expect(html).toContain("2 z 3");
    expect(html).toContain("2 z 7");
    expect(html).toContain("Bez aktivity v tomto období: c@x.cz");
    expect(html).toContain("Týden ještě neskončil"); // sobota 12. 12. – týden končí nedělí
    expect(html).toContain("/konfigurace/statistika?obdobi=tyden&amp;den=2026-11-30");
    expect(html).toContain("/konfigurace/statistika?obdobi=mesic");
    expect(strankaStatistiky(s, { posledniExport: null, stariHodin: null } as never, "x@x.cz", "2026-12-14")).not.toContain("ještě neskončil");
    const csv = csvStatistiky(s).split("\r\n");
    expect(csv[0]).toContain("Uživatel;Role;Aktivních dnů;Akcí celkem;Po ");
    expect(csv[1]!.startsWith("a@x.cz;koordinátorka;2;44;40;0;4;0;0;0;0;22;3;")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { csvStatistiky, pondeliTydne, sestavStatistiku, strankaStatistiky, tydenZDotazu, uplynulyPracovniTyden } from "../src/web/statistika.js";

describe("týdenní statistika používání", () => {
  it("uplynulý pracovní týden: o víkendu právě skončený, ve všední den předchozí", () => {
    expect(pondeliTydne("2026-12-09")).toBe("2026-12-07");
    expect(pondeliTydne("2026-12-13")).toBe("2026-12-07"); // neděle patří k týdnu od pondělí 7. 12.
    expect(uplynulyPracovniTyden("2026-12-12")).toBe("2026-12-07"); // sobota
    expect(uplynulyPracovniTyden("2026-12-13")).toBe("2026-12-07"); // neděle
    expect(uplynulyPracovniTyden("2026-12-14")).toBe("2026-12-07"); // pondělí → minulý týden
    expect(uplynulyPracovniTyden("2026-12-11")).toBe("2026-11-30"); // pátek ještě běží → týden předtím
    expect(tydenZDotazu("2026-12-03")).toBe("2026-11-30");
    expect(tydenZDotazu("nesmysl", "2026-12-12")).toBe("2026-12-07");
  });

  const radky = [
    { email: "a@x.cz", den: "2026-12-07", akce: "hledani", pocet: 10 },
    { email: "a@x.cz", den: "2026-12-07", akce: "detail", pocet: 30 },
    { email: "a@x.cz", den: "2026-12-09", akce: "zapis", pocet: 4 },
    { email: "b@x.cz", den: "2026-12-11", akce: "detail", pocet: 5 },
    { email: "b@x.cz", den: "2026-12-12", akce: "detail", pocet: 99 }, // sobota – mimo pracovní týden
  ];
  const souhrny = [
    { email: "a@x.cz", zakazek: 22, zapisu: 3, prvni: new Date("2026-12-07T07:05:00Z"), posledni: new Date("2026-12-09T15:40:00Z") },
    { email: "b@x.cz", zakazek: 5, zapisu: 0, prvni: new Date("2026-12-11T09:00:00Z"), posledni: new Date("2026-12-11T09:30:00Z") },
  ];
  const role = new Map([["a@x.cz", "koordinátorka"], ["b@x.cz", "technik"], ["c@x.cz", "jen čtení"]]);

  it("součty po uživatelích a dnech, neaktivní uživatel z číselníku je v tabulce s nulami", () => {
    const s = sestavStatistiku("2026-12-07", radky, souhrny, role);
    expect(s.uzivatele.map((u) => u.email)).toEqual(["a@x.cz", "b@x.cz", "c@x.cz"]);
    expect(s.uzivatele[0]).toMatchObject({ dny: [40, 0, 4, 0, 0], celkem: 44, aktivnichDni: 2, zakazek: 22, zapisu: 3, role: "koordinátorka" });
    expect(s.uzivatele[0]!.akce).toEqual({ hledani: 10, detail: 30, zapis: 4 });
    expect(s.uzivatele[1]).toMatchObject({ dny: [0, 0, 0, 0, 5], celkem: 5 });
    expect(s.uzivatele[2]).toMatchObject({ celkem: 0, aktivnichDni: 0 });
    expect(s).toMatchObject({ dny: [40, 0, 4, 0, 5], celkem: 49, aktivnich: 2 });
  });

  it("stránka a CSV", () => {
    const s = sestavStatistiku("2026-12-07", radky, souhrny, role);
    const html = strankaStatistiky(s, { posledniExport: null, stariHodin: null } as never, "x@x.cz", "2026-12-12");
    expect(html).toContain("2 z 3");
    expect(html).toContain("Bez aktivity v tomto týdnu: c@x.cz");
    expect(html).not.toContain("Týden ještě neskončil");
    expect(html).toContain("/konfigurace/statistika?tyden=2026-11-30");
    const csv = csvStatistiky(s).split("\r\n");
    expect(csv[0]).toContain("Uživatel;Role;Aktivních dnů;Akcí celkem;Po ");
    expect(csv[1]!.startsWith("a@x.cz;koordinátorka;2;44;40;0;4;0;0;22;3;")).toBe(true);
  });
});

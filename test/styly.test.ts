import { describe, expect, it } from "vitest";
import { odkazStylu, souborStylu } from "../src/web/styly.js";
import { odkazNaKalendar } from "../src/web/planovani.js";

describe("styly jako samostatný soubor", () => {
  it("odkaz nese otisk obsahu; přesná cesta = trvalá mezipaměť, jiný otisk téhož názvu = aktuální styl bez ukládání", () => {
    const odkaz = odkazStylu("zkouska", "a{color:red}");
    const cesta = /href="([^"]+)"/.exec(odkaz)![1]!;
    expect(cesta).toMatch(/^\/styl\/zkouska-[0-9a-f]{12}\.css$/);
    expect(souborStylu(cesta)).toEqual({ telo: "a{color:red}", trvale: true });
    expect(souborStylu("/styl/zkouska-000000000000.css")).toEqual({ telo: "a{color:red}", trvale: false });
    expect(souborStylu("/styl/neznamy-000000000000.css")).toBeNull();
    expect(souborStylu("/styl/../etc/passwd")).toBeNull();
    // jiný obsah = jiná adresa
    expect(odkazStylu("zkouska", "a{color:blue}")).not.toBe(odkaz);
  });
});

describe("potvrzení zápisu: odkaz do kalendáře z adresy stránky", () => {
  it("jen skutečný odkaz Google Kalendáře", () => {
    expect(odkazNaKalendar("https://www.google.com/calendar/event?eid=abc")).toBe("https://www.google.com/calendar/event?eid=abc");
    expect(odkazNaKalendar("https://calendar.google.com/calendar/u/0/r/eventedit/abc")).toContain("calendar.google.com");
    expect(odkazNaKalendar("https://evil.example/calendar/x")).toBeNull();
    expect(odkazNaKalendar("javascript:alert(1)")).toBeNull();
    expect(odkazNaKalendar("http://www.google.com/calendar/x")).toBeNull();
    expect(odkazNaKalendar(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parsujKz, parsujNotifikaci, parsujOddily, parsujZariadenia } from "../src/ingest/notifikace.js";
import { kVytvoreni, parsujPriebeh, predpojenoZPriebehu, radekPriebehu, textBunky } from "../src/ingest/priebeh.js";
import { googleChuze, gpsZTextu } from "../src/plan/chuze.js";
import { odkazMailPep } from "../src/web/html.js";
import { udajeZFormulare } from "../src/web/planovani.js";
import { parsujUzly } from "../src/ingest/notifikace.js";
import { textNotifikace } from "../src/web/html.js";

// Výřez textu notifikačního PDF (pdftotext -layout) pro O-8555864483_22243701#1-DDWX4YA
const TEXT = `                                                  CZ_CETIN_Instalace přístupu FTTH
Rezervačná                                                                    Termín:                24.10.2026 16:18 - 02.11.2026 00:00

ID objednávky/TT:          1-DDWV6LB                                          Dátum realizácie:      30.10.2026 08:35

Identifikátor:             O-8555864483_22243701#1-DDWX4YA

MWF ID objednávky:         22243701                                           MWF ID aktivity:       19846155

Priebeh partnera:
  Názov boxu:         -

  Názov OLT:          -                 Splitter:   -       Farba portu:   -     Číslo portu:   -        Inštalačný predpis k
  Inštalačný Predpis ACCESS(Ethernet Bearer) Pridaj : Vlastnosti uzla Inštalácia prístupu potrebná : Y
  Kód partnera : CETIN
  Lokalita.kontaktný email : Dvorak.zbk@gmail.com
  Lokalita.kontaktný telefón : 602 288 359
  Označenie zásuvky požadované : Y
  Rozšírený čas inštalácie : 0
  Spôsob realizácie vnútorných rozvodov : Lišta bez omezení
  Typ inštalačného prepojenie : Near Door Terminal
  Typ smerovania : Virtual
  Ukončenie zapojenia : Fiber in House
  Poznámka:
  Poznámka Poznámka : ...
  1. Typ objektu: Bytový dům
  2. Vlastnictví: Prostor v nájmu
  3. Stav objektu (Souhlasíte s případným vrtáním?): Běžný stav
  4. Číslo patra: 0
  5. Číslo bytu: 7
  6. Má byt vybudovanou optickou zásuvku s QR kódem a zeleným konektorem zespodu?: Nejsem si jistý
  7. Preferované umístění zásuvky: Vstupní chodba
  8. Dodatečné požadavky na instalaci: null                                                   Zoznam KZ:
  Spôsob inštalácie   Technik
  Model            Aktivita   Typ       Subtyp   Sériove čislo   Sposob       Vlastníctvo   Mac adresa   CPE Mode   Zoznam
                                                 KZ              doručenia                                          kompatibilných
                                                                                                                    zariadení

                            ONT - Optical                                                                           Sagemcom
                     Add               4FE 2FX                   Technik      Rent                       Route
                              Network                                                                               5670
                             Terminal
`;

// Dva oddíly „Zoznam KZ“ z notifikace 1-CR59111 (CETIN, mesh) a z TVoI objednávky (set-top boxy); druhý oddíl je na nové stránce (\f)
const TEXT_KZ = `Zoznam KZ:
  Spôsob inštalácie    Technik
                                                               Sériove čislo    Sposob                                                       Zoznam
       Model          Aktivita       Typ          Subtyp                                      Vlastníctvo    Mac adresa     CPE Mode
                                                                    KZ         doručenia                                                  kompatibilných
                                                                                                                                            zariadení
                                 AP - Access                                                                                                Sercomm
                       Add                         Mesh                         Technik          Rent
                                    Point                                                                                                  RP562BDT
                                 AP - Access                                                                                                Sercomm
                       Add                         Mesh                         Technik          Rent
                                    Point                                                                                                  RP562BDT
                                 ONT - Optical                                                                                             Sagemcom
                       Add                        4FE 2FX                       Technik          Rent                         Route
                                   Network                                                                                                    5670
                                  Terminal
\fPracovní požadavek:                26843733
Zoznam KZ:
                                                         Sériove čislo    Sposob                                      Zoznam
       Model       Aktivita        Typ          Subtyp                                  Vlastníctvo   Mac adresa
                                                              KZ         doručenia                                 kompatibilných
                                                                                                                     zariadení
                              TVoI - Set-top-                                                                          KAON
                    ADD                          LAN                     Technik           Rent
                                   box                                                                              KSTB6077 |
                                                                                                                   Skyworth STB-
                                                                                                                      HY4403
                              TVoI - Set-top-                                                                          KAON
                    ADD                          LAN                     Technik           Rent
                                   box                                                                              KSTB6077 |
                                                                                                                   Skyworth STB-
                                                                                                                      HY4403
Pracovní požadavek:                26843734
`;

describe("notifikační PDF z MWF", () => {
  it("vytáhne ID, instalační předpis a ze Zoznamu KZ jen CPE Mode a kompatibilní zařízení", () => {
    const n = parsujNotifikaci(TEXT, "19846155.pdf")!;
    expect(n.idAktivity).toBe("19846155");
    expect(n.idObjednavky).toBe("O-8555864483_22243701#1-DDWX4YA");
    expect(n.idObjednavkyZaklad).toBe("O-8555864483");
    expect(n.idS7).toEqual(["1-DDWV6LB", "1-DDWX4YA"]);
    expect(n.predpis[0]).toBe("Inštalačný Predpis ACCESS(Ethernet Bearer) Pridaj : Vlastnosti uzla Inštalácia prístupu potrebná : Y");
    expect(n.predpis).toContain("Kód partnera : CETIN");
    expect(n.predpis).toContain("5. Číslo bytu: 7");
    expect(n.predpis.at(-1)).toBe("8. Dodatečné požadavky na instalaci: null"); // „Zoznam KZ:“ ze stejného řádku nepatří do předpisu
    expect(n.predpis.some((r) => /Zoznam KZ/.test(r))).toBe(false);
    expect(n.predpis.some((r) => /Názov OLT/.test(r))).toBe(false); // konec předchozího oddílu na řádku nadpisu
    expect(n.cpeMode).toBe("Route");
    expect(n.zoznam).toBe("Sagemcom 5670");
  });

  it("Zoznam KZ → zařízení: ONT, mesh AP (6 řádků, centrované buňky přes 3 řádky), set-top boxy ve druhém oddílu", () => {
    expect(parsujNotifikaci(TEXT, "19846155.pdf")!.zariadenia).toEqual([{ typ: "ONT - Optical Network Terminal", subtyp: "4FE 2FX", aktivita: "Add", doruceni: "Technik", model: "Sagemcom 5670", druh: "ont" }]);
    const z = parsujZariadenia(TEXT_KZ.split("\n"));
    expect(z.map((x) => x.druh)).toEqual(["mesh", "mesh", "ont", "stb", "stb"]);
    expect(z[0]).toEqual({ typ: "AP - Access Point", subtyp: "Mesh", aktivita: "Add", doruceni: "Technik", model: "Sercomm RP562BDT", druh: "mesh" });
    expect(z[2]!.typ).toBe("ONT - Optical Network Terminal");
    expect(z[3]).toMatchObject({ typ: "TVoI - Set-top-box", subtyp: "LAN", aktivita: "ADD", doruceni: "Technik", model: "KAON KSTB6077 | Skyworth STB- HY4403" });
  });

  it("oddíly po pracovních požadavcích: FTTH je nadřazená (její předpis = předpis zakázky), IPTV má vlastní předpis a účet; bez požadavků jeden oddíl", () => {
    const text = `Pracovní požadavek:                 26843734
ID objednávky:                      10692184
                                            optic/SERVICE(Account)Pridaj, CPE(TVoI - Set-top-box)Pridaj
Metóda/popis inst                           INVENTORY(CPEMAN GPON)Pridaj
Inštalačný predpis k
  Kód partnera : TMCZ
  Poznámka:
Zoznam KZ:
\fPracovní požadavek:                26843733
                                           tvoi/SERVICE(Account)Pridaj, SERVICE(TVoI)Pridaj
Metóda/popis inst                          INVENTORY(CPEMAN GPON)Pridaj
Zriaďovaná služba:
  Zriaďovaná služba Element neobsahuje žiadne dáta Zoznam CFS parametrov Id účtu : TV144316498
  Heslo : tajne1
  Typ technológie : TVoI
  Názov : M TMCZ
Inštalačný predpis k
  STB zapojit k TV
Zoznam KZ:
`;
    const o = parsujOddily(text.split("\n"));
    expect(o).toEqual([
      { pozadavek: "26843734", sluzba: "FTTH", predpis: ["Kód partnera : TMCZ", "Poznámka:"] },
      { pozadavek: "26843733", sluzba: "IPTV", predpis: ["STB zapojit k TV"], tv: { ucet: "TV144316498", balicek: "M TMCZ" } },
    ]);
    expect(JSON.stringify(o)).not.toContain("tajne1"); // heslo se nepřenáší
    const n = parsujNotifikaci(`MWF ID aktivity: 1\n${text}`, "1.pdf")!;
    expect(n.predpis).toEqual(["Kód partnera : TMCZ", "Poznámka:"]); // předpis zakázky = FTTH
    expect(parsujNotifikaci(TEXT, "19846155.pdf")!.oddily).toEqual([{ pozadavek: "", sluzba: "FTTH", predpis: parsujNotifikaci(TEXT, "19846155.pdf")!.predpis }]);
  });

  it("ID aktivity vezme z názvu souboru, když v textu chybí", () => {
    expect(parsujNotifikaci("nic", "19846609.pdf")?.idAktivity).toBe("19846609");
    expect(parsujNotifikaci("nic", "export.pdf")).toBeNull();
  });

  it("KZ bez sloupců (slitý text): režim je známé slovo, zařízení za ním", () => {
    const r = parsujKz(["Model Aktivita Typ Subtyp Sériove čislo KZ Sposob doručenia Vlastníctvo Mac adresa CPE Mode kompatibilných Zoznam zariadení Add ONT - Optical Network Terminal 4FE 2FX Technik Rent Bridge Sagemcom 5670"]);
    expect(r).toEqual({ cpeMode: "Bridge", zoznam: "Sagemcom 5670" });
    expect(parsujKz([])).toEqual({ cpeMode: null, zoznam: null });
  });

  it("predpis chybí → prázdný seznam, KZ neuvedeno", () => {
    const n = parsujNotifikaci("MWF ID aktivity: 1\nIdentifikátor: O-1_2#3\n", "1.pdf")!;
    expect(n.predpis).toEqual([]);
    expect(n.cpeMode).toBeNull();
  });

  it("Priebeh optický: sloupce podle záhlaví, řádky podle Z akcia, zalomená slova se spojí", () => {
    const r = parsujPriebeh(readFileSync("test/fixtures/priebeh-bbox.html", "utf8"));
    expect(r).toEqual([{ nazovLinky: "ZAMB/CTN/CETIN/CZE-ZAMB/CTN/CETIN/CZEXGSPON 4", aUzol: "ZAMB1 X-31", akciaNaLinke: "Ponechať", zAkcia: "Ponechať", typLinky: "Relation" }]);
    expect(radekPriebehu({ nazovLinky: "SPP:000325:PH:1.3.32-ODF:0795:PH:32", aUzol: "SPP:000325:PH:Anežky Malé 11", akciaNaLinke: "NEW", zAkcia: "Vytvoriť", typLinky: "Patchcord" })).toBe(
      "SPP:000325:PH:1.3.32-ODF:0795:PH:32 / SPP:000325:PH:Anežky Malé 11 / NEW / Vytvoriť / Patchcord",
    );
    expect(kVytvoreni(r)).toEqual([]);
    expect(kVytvoreni([{ nazovLinky: "L", aUzol: "SPP:000221:PH:Steinerova 1", zAkcia: "Vytvor iť" }]).length).toBe(1);
    expect(kVytvoreni([{ nazovLinky: "L", aUzol: "X", akciaNaLinke: "NEW", zAkcia: "Vytvoriť" }, { nazovLinky: "M", aUzol: "Y", akciaNaLinke: "EXIST", zAkcia: "Ponechať" }]).map((r) => r.nazovLinky)).toEqual(["L"]);
  });

  it("textBunky: mezera jen mezi písmenem a číslicí nebo malým a velkým písmenem", () => {
    const w = (text: string, y: number) => ({ text, x: 10, y, yMin: y - 4, yMax: y + 4, xMin: 5, xMax: 15 });
    expect(textBunky([w("SPP:00", 10), w("0221:P", 20), w("H:Stein", 30), w("erova", 40), w("1", 50)])).toBe("SPP:000221:PH:Steinerova 1");
    expect(textBunky([w("Ponech", 10), w("ať", 20)])).toBe("Ponechať");
  });
});

describe("text pro Instalační předpis ve formuláři zápisu", () => {
  it("nese stejné údaje jako karta Notifikační PDF – předpisy po službách, zařízení, CPE Mode", () => {
    const t = textNotifikace({
      nazev: "x.pdf", souborId: "1", vznik: new Date("2026-11-10T00:00:00Z"), priebeh: [], predpis: [], cpeMode: "ROUTE", zoznam: "ZTE F6600",
      oddily: [
        { sluzba: "IPTV", pozadavek: "1-CR59112", predpis: ["1. Typ: tvoi"], tv: { ucet: "tv123456", balicek: "Magenta TV M" } },
        { sluzba: "FTTH", pozadavek: "1-CR59111", predpis: ["1. Typ instalace: optic"] },
      ],
      zariadenia: [
        { typ: "ONT", subtyp: "", aktivita: "Add", doruceni: "", model: "ZTE F6600", druh: "ont" },
        { typ: "AP", subtyp: "Mesh", aktivita: "Add", doruceni: "technik", model: "Sercomm", druh: "mesh" },
        { typ: "AP", subtyp: "Mesh", aktivita: "Add", doruceni: "technik", model: "Sercomm", druh: "mesh" },
      ],
    } as never);
    expect(t.indexOf("Inštalačný predpis k – FTTH")).toBeLessThan(t.indexOf("Inštalačný predpis k – IPTV")); // FTTH je nadřazená služba
    expect(t).toContain("IPTV účet tv123456, balíček Magenta TV M (heslo je v PDF)");
    expect(t).toContain("2× AP (Mesh) · Sercomm");
    expect(t).toContain("CPE Mode: ROUTE");
    expect(t).not.toContain("Zoznam kompatibilných zariadení"); // jen když chybí rozpis zařízení
  });
});

describe("předpojeno z Priebeh optický", () => {
  const r = (akcia: string) => ({ nazovLinky: "L", aUzol: "U", akciaNaLinke: akcia, zAkcia: akcia, typLinky: "Cable" });
  it("poslední řádek (socket) se nepočítá, rozhodují řádky před ním", () => {
    expect(predpojenoZPriebehu([r("Ponechať"), r("Ponechať"), r("Vytvoriť")])).toBe(true); // akce jen na socketu → předpojeno
    expect(predpojenoZPriebehu([r("Ponechať"), r("NEW"), r("Ponechať")])).toBe(false);
    expect(predpojenoZPriebehu([r("Vytvoriť")])).toBeNull(); // jediný řádek – není co posoudit
    expect(predpojenoZPriebehu(null)).toBeNull();
  });
});

describe("formulář zápisu – KZ a záfuk", () => {
  it("KZ nese mode, typ i STB", () => {
    expect(udajeZFormulare(new URLSearchParams({ kz: "ROUTE", kzTyp: "ZTE F6600", stb: "1× Sagemcom" })).kz).toBe("ROUTE · typ ZTE F6600 + STB 1× Sagemcom");
    expect(udajeZFormulare(new URLSearchParams({ kz: "ROUTE", stb: "1× KAON", mesh: "2× Mesh WiFi" })).kz).toBe("ROUTE + STB 1× KAON + Mesh 2× Mesh WiFi");
    expect(udajeZFormulare(new URLSearchParams({ kz: "BRIDGE" })).kz).toBe("BRIDGE");
  });
  it("záfuk: ZB a metry jdou do údajů události", () => {
    expect(udajeZFormulare(new URLSearchParams({ zb: "Nádražní 1, Přerov", zafukM: "184", zafukInfo: "trasa chůzí, Google" }))).toMatchObject({ zb: "Nádražní 1, Přerov", zafukM: 184, zafukZpusob: "trasa chůzí, Google" });
  });
  it("souřadnice ZB se poznají, adresa ne", () => {
    expect(gpsZTextu("50.0755, 14.4378")).toEqual({ lat: 50.0755, lon: 14.4378 });
    expect(gpsZTextu("Nádražní 340/3, Přerov")).toBeNull();
  });
  it("vzdálenost chůzí z Routes API; při chybě odhad vzdušnou čarou × 1,3", async () => {
    const ok = googleChuze(null, "k", (async (_u: unknown, init: { body: string }) => {
      expect(JSON.parse(init.body)).toMatchObject({ travelMode: "WALK", origin: { location: { latLng: { latitude: 50.1 } } }, destination: { address: "Nádražní 340/3, Přerov, Česko" } });
      return { ok: true, status: 200, json: async () => ({ routes: [{ distanceMeters: 184 }] }) };
    }) as never);
    expect(await ok("50.1000, 14.5000", "Nádražní 340/3, Přerov")).toEqual({ metry: 184, zpusob: "chuze" });
    const geokoder = { najdi: async () => ({ bod: { lat: 50.101, lon: 14.5 }, presnost: "adresa", zdroj: "google" }) };
    const chyba = googleChuze(geokoder as never, "k", (async () => ({ ok: false, status: 403, json: async () => ({ error: { status: "PERMISSION_DENIED", message: "Routes API has not been used" } }) })) as never);
    const v = await chyba("50.1000, 14.5000", "Nádražní 340/3, Přerov");
    expect(v?.zpusob).toBe("odhad");
    expect(v!.metry).toBeGreaterThan(120);
    expect(v!.metry).toBeLessThan(170); // ~111 m vzduchem × 1,3
  });
});

describe("uzly trasy z Priebeh nový", () => {
  const TEXT = `Priebeh optický:
PODB: 000030 :BENE: 3.1.0- PODB: 000030 :BENE: 3.1.104
Priebeh nový:
Ethernet_bearer:4209054
PODB:000030:BENE:Vlašimská 1796
SPT128 port:3.1.0
PODB:000030:BENE:3.1.0-PODB:000030:BENE:3.1.104
PODB:000030:BENE:7.14-ZB:000024:BENE:1.13.2:50
ZB:000024:BENE:K Pazderně 778
OM Spoj/Zvar:1.13.2
ZB:000024:BENE:1.13.2-ZB:000024:BENE:2.19.1
ZB:000024:BENE:2.19.1-OUK:BENE:009460:1:20_19_1
OUK:BENE:009460:Vlašimská 348:P/1
Priebeh pôvodný:
ZB:000099:BENE:Stará 1
`;
  it("ZB a PODB s adresou; spoje a původní trasa se neberou", () => {
    expect(parsujUzly(TEXT)).toEqual({ zb: { kod: "000024", lokalita: "BENE", adresa: "K Pazderně 778" }, podb: { kod: "000030", lokalita: "BENE", adresa: "Vlašimská 1796" } });
    expect(parsujUzly("Inštalačný predpis k\n-")).toEqual({ zb: null, podb: null });
  });
});

describe("tlačítko „poslat e-mail PEP“", () => {
  const z = { idObjednavkyZaklad: "O-8561401285", idAktivity: "A1", idS7: "=1-D79CTLE", zakaznik: "Novák, Jan", adresa: "Benešov, K Pazderně 778", poznamka: "[Dojednávania] 30.11. 10:00, Jana (Vegacom): čeká na PEP\r\n[Parkovanie] r_3" };
  it("Gmail: adresát PEP, kopie koordinace a Vegacom, předmět s O-ID a ID S7, tělo = 5 volných řádků + celá poznámka MWF", () => {
    const u = new URL(odkazMailPep(z));
    expect(u.origin + u.pathname).toBe("https://mail.google.com/mail/");
    expect(u.searchParams.get("view")).toBe("cm");
    expect(u.searchParams.get("to")).toBe("pep@t-mobile.cz");
    expect(u.searchParams.get("cc")).toBe("koordinace@ictmount.com,tmcz-vgc3200@vegacom.cz");
    expect(u.searchParams.get("su")).toBe("O-8561401285 · S7 1-D79CTLE – Novák, Jan, Benešov, K Pazderně 778");
    expect(u.searchParams.get("body")).toBe("\n\n\n\n\n\nPoznámky z MWF (O-8561401285):\n[Dojednávania] 30.11. 10:00, Jana (Vegacom): čeká na PEP\n[Parkovanie] r_3");
  });
  it("dlouhá poznámka se zkrátí, aby Gmail adresu přijal", () => {
    const odkaz = odkazMailPep({ ...z, poznamka: "řádek poznámky č. 1\n".repeat(2000) });
    expect(odkaz.length).toBeLessThan(7600);
    expect(new URL(odkaz).searchParams.get("body")).toContain("(zkráceno");
  });
});

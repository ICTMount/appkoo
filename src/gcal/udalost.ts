// Událost v kalendáři technika podle šablony z call scriptu (kap. „Kalendář v Google Workspace“).
// Aplikace ji vyplní z MWF a z kontrolního seznamu hovoru – koordinátorka nic nepřepisuje ručně.
// Do skrytých vlastností události se uloží ID zakázky, takže párování s MWF nezávisí na textu.

import type { Zakazka } from "../import/mwfExport.js";
import { instalacePredRfs, radekUdalostiPredRfs } from "../domain/predRfs.js";
import { kombinaceZakazky, zkratkaKombinace, type NotifikaceProKombinaci } from "../domain/kombinace.js";
import { radekUdalostiKombinace } from "./kombinaceKalendar.js";
import { fmtDate, fmtTime } from "../domain/time.js";

/** Údaje zjištěné při hovoru (kontrolní seznam call scriptu) */
export interface UdajeHovoru {
  novaInstalace?: boolean;
  zasuvka?: string; // číslo nebo „foto“
  /** odkaz na složku zakázky na Disku (když je založená) */
  dokumenty?: string;
  /** adresa AppKoo (https://…) – do patičky události se z ní složí odkaz na zakázku */
  appkoo?: string;
  /** předobjednávka: co zákazník popsal (zapíše se hned za ZAKÁZKA) */
  popisZakaznika?: string;
  /** u instalace bude jiná osoba: „722060263 bratr p. Novák“ – přidá se k TEL */
  kontaktNaMiste?: string;
  /** časová flexibilita zákazníka: ne = pevný termín, den = flex ten den, obecne = flex obecně (důchodce, rodičovská, HO) */
  flex?: "ne" | "den" | "obecne";
  /** upřesnění flexu („jen do 14 h – odchod k lékaři“) */
  flexPoznamka?: string;
  /** důležité info pro technika („zákazník požaduje invisible“) – v popisu události zvýrazněný řádek hned pod flexem */
  dulezite?: string;
  iptv?: boolean;
  patro?: string;
  byt?: string;
  patraPristupna?: boolean | null;
  stoupacka?: "ANO" | "NE" | "NEVÍM";
  vzdalenostOdStoupackyM?: number | null;
  listyOmezeniSvj?: "ANO" | "NE" | "NEVÍM";
  souhlasSVrtanim?: boolean | null;
  umisteniKz?: string;
  elZasuvka?: boolean | null;
  kz?: string; // mode ROUTE / BRIDGE · typ KZ + STB
  /** záfuk: ZB (adresa nebo GPS), odhad vzdálenosti chůzí ZB → adresa instalace v metrech a způsob výpočtu */
  zb?: string;
  zafukM?: number | null;
  zafukZpusob?: string;
  predpojen?: boolean | null;
  podb?: string;
  instalacniPredpis?: string;
  caseid?: string;
}

export interface UdalostKalendare {
  summary: string;
  location: string;
  description: string;
  start: { dateTime: string; timeZone: "Europe/Prague" };
  end: { dateTime: string; timeZone: "Europe/Prague" };
  extendedProperties: { private: { appkoo: string; objednavka: string; s7: string } };
}

const ano = (v: boolean | null | undefined) => (v === true ? "ANO" : v === false ? "NE" : "?");
/** Date („Praha v UTC“) → "2026-10-16T10:00:00" pro pole s timeZone Europe/Prague */
const mistni = (d: Date) => d.toISOString().slice(0, 19);

/**
 * Řádek o flexibilitě v popisu události. Slovo „FLEX“ je jen u flexibilních zákazníků – v kalendáři se podle něj
 * hledá (a plánovač podle něj nabízí zakázku k přesunu); pevný termín se zapíše bez něj: „Pevný termín“.
 */
export function textFlex(flex: NonNullable<UdajeHovoru["flex"]>, poznamka?: string): string {
  const p = poznamka ? ` – ${poznamka}` : "";
  if (flex === "ne") return `Pevný termín${p}`;
  if (flex === "den") return `FLEX ten den${p}`;
  return `FLEX obecně (důchodce / rodičovská / HO)${p}`;
}

export function sestavUdalost(
  z: Zakazka,
  technik: string,
  od: Date,
  do_: Date,
  h: UdajeHovoru = {},
  slaKonec?: Date | null,
  koordinatorka?: string, // iniciály, např. „AP“
  notifikace?: NotifikaceProKombinaci | null, // notifikační PDF (Zoznam KZ) – kombinované objednávky
): UdalostKalendare {
  const kombi = kombinaceZakazky(z, notifikace);
  // kombinovaná objednávka: v názvu „FTTH+IPTV“ / „FTTH+MESH“, v popisu řádek s počty zařízení
  const sluzba = z.typAktivity.includes("PIV") ? "PIV" : kombi ? zkratkaKombinace(kombi) : "FTTH";
  // Stejný tvar jako dnešní události v kalendářích techniků:
  // „Bridge Hristov - FTTH CETIN O-8553401092 Bažantová SLA 17.10.2026 17:42 (AP)“
  const infra = z.infrastruktura === "TMCZ" ? "" : ` ${z.infrastruktura}`;
  const sla = slaKonec ? ` SLA ${fmtDate(slaKonec)} ${fmtTime(slaKonec)}` : "";
  const bridge = /bridge/i.test(h.kz ?? "") ? "Bridge " : "";
  // předobjednávka: v názvu „RFS“ – realizace až po změně na standardní zakázku (RFS = ready for service)
  const rfs = z.predobjednavka ? "RFS " : "";
  const ini = koordinatorka ? ` (${koordinatorka})` : "";
  const radky = [
    `ZAKÁZKA: ${z.idObjednavkyZaklad}${z.idS7 ? ` · S7 ${z.idS7}` : ""}${z.predobjednavka ? " · PŘEDOBJEDNÁVKA (RFS)" : ""}`,
    ...(h.popisZakaznika ? [`POPIS OD ZÁKAZNÍKA: ${h.popisZakaznika}`] : []),
    `TEL: ${z.telefony.join(", ")}${h.kontaktNaMiste ? ` · u instalace bude: ${h.kontaktNaMiste}` : ""}`,
    ...(h.flex ? [textFlex(h.flex, h.flexPoznamka)] : []),
    ...(h.dulezite ? [`‼ DŮLEŽITÉ INFO PRO TECHNIKA: ${h.dulezite}`] : []),
    `${h.novaInstalace === false ? "Existující" : "Nová instalace"}${h.zasuvka ? ` – zásuvka ${h.zasuvka}` : ""}`,
    `INSTALACE: Optický internet${h.iptv || kombi?.iptv ? " / IPTV" : ""}${kombi?.mesh ? " / MESH" : ""}`,
    ...(kombi ? [radekUdalostiKombinace(kombi)] : []),
    `ČÍSLO PATRA A BYTU: ${h.patro ?? "?"} / ${h.byt ?? "?"}`,
    `PATRA VOLNĚ PŘÍSTUPNÁ: ${ano(h.patraPristupna)}`,
    `STOUPAČKA JE ZAJIŠTĚNA (nebo jen čtyřhran): ${h.stoupacka ?? "NEVÍM"}`,
    `VZDÁLENOST OD STOUPAČKY (řádově): ${h.vzdalenostOdStoupackyM ?? "?"} metrů`,
    `STÁVAJÍCÍ LIŠTY/OMEZENÍ V LIŠTOVÁNÍ OD SVJ: ${h.listyOmezeniSvj ?? "NEVÍM"}`,
    `SOUHLAS S VRTÁNÍM: ${ano(h.souhlasSVrtanim)}${h.souhlasSVrtanim === false ? " = vrátit na PEP, nebo STORNO" : ""}`,
    `KONCOVÉ ZAŘÍZENÍ UMÍSTÍME V: ${h.umisteniKz ?? "dle konzultace s technikem"} – EL. ZÁSUVKA: ${ano(h.elZasuvka)}`,
    `KZ: ${h.kz ?? (z.balik || "?")}`,
    `PŘEDPOJEN: ${ano(h.predpojen)}`,
    ...(h.zb || h.zafukM != null ? [`ZÁFUK – ODHAD VZDÁLENOSTI: ${h.zafukM != null ? `cca ${h.zafukM} m` : "?"}${h.zb ? ` (ZB ${h.zb} → adresa instalace${h.zafukZpusob ? `; ${h.zafukZpusob}` : ""})` : ""}`] : []),
    ...(z.infrastruktura === "TMCZ" ? [`PODB (adresa): ${h.podb ?? ""}`] : []),
    ...(h.caseid ? [`CASEID: ${h.caseid}`] : []),
    ...((p) => (p ? [radekUdalostiPredRfs(p)] : []))(instalacePredRfs(z, od)),
    ...(h.dokumenty ? [`DOKUMENTY: ${h.dokumenty}`] : []),
    "",
    "INSTALAČNÍ PŘEDPIS:",
    h.instalacniPredpis ?? "(zkopírovat z ticketu)",
    // patička: poslední řádek = odkaz na zakázku v AppKoo (hledá podle O-ID, takže platí i po změně aktivity v MWF)
    ...(h.appkoo ? ["", `APPKOO: ${h.appkoo.replace(/\/+$/, "")}/?q=${encodeURIComponent(z.idObjednavkyZaklad || z.idAktivity)}`] : []),
  ];
  return {
    summary: `${rfs}${bridge}${technik} - ${sluzba}${infra} ${z.idObjednavkyZaklad} ${z.zakaznik}${sla}${ini}`,
    location: [z.adresa, z.psc.replace(/^=+/, "")].filter(Boolean).join(", "),
    description: radky.join("\n"),
    start: { dateTime: mistni(od), timeZone: "Europe/Prague" },
    end: { dateTime: mistni(do_), timeZone: "Europe/Prague" },
    extendedProperties: { private: { appkoo: z.idAktivity, objednavka: z.idObjednavkyZaklad, s7: z.idS7 } },
  };
}

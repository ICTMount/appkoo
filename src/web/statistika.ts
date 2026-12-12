// Statistika používání AppKoo za celý kalendářní týden (Po–Ne) nebo měsíc (Konfigurace → Historie uživatelů → Statistika).
// Počítá se z historie aktivit (tabulka uzivatel_log, viz log.ts): kdo, který den a co v aplikaci dělal.
// Kalendář techniků se do historie nezapisuje (stránka se sama obnovuje), proto ve statistice není.

import { nactiCiselnik } from "../db/ciselniky.js";
import type { Dotaz } from "../db/db.js";
import { addDays, fmtDate, fromIso, isoDate, tedPraha, type IsoDate } from "../domain/time.js";
import type { StavImportu } from "./data.js";
import { esc, stranka } from "./html.js";
import { POPIS_AKCE, type Akce } from "./log.js";
import { POPIS_ROLE, roleZCiselniku } from "./uzivatele.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DNY = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"] as const;
const MESICE = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"] as const;

export type TypObdobi = "tyden" | "mesic";
/** Kalendářní období statistiky: celý týden Po–Ne nebo celý měsíc; sloupce = dny týdne, resp. týdny měsíce */
export interface Obdobi {
  typ: TypObdobi;
  od: IsoDate;
  /** první den ZA obdobím */
  doExkl: IsoDate;
  nazev: string;
  sloupce: { nazev: string; popis: string; od: IsoDate; doExkl: IsoDate }[];
  dni: number;
}

/** Pondělí týdne, do kterého den patří */
export function pondeliTydne(den: IsoDate): IsoDate {
  const d = fromIso(den).getUTCDay(); // 0 = neděle
  return addDays(den, -((d + 6) % 7));
}
const prvniDenMesice = (den: IsoDate): IsoDate => `${den.slice(0, 7)}-01`;
const dalsiMesic = (prvni: IsoDate): IsoDate => {
  const d = fromIso(prvni);
  return isoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)));
};
const kratce = (d: IsoDate) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;

/** Celý kalendářní týden (Po–Ne), do kterého den patří */
export function tydenObdobi(den: IsoDate): Obdobi {
  const od = pondeliTydne(den);
  return {
    typ: "tyden",
    od,
    doExkl: addDays(od, 7),
    nazev: `týden ${fmtDate(od)} – ${fmtDate(addDays(od, 6))} (Po–Ne)`,
    sloupce: DNY.map((n, i) => ({ nazev: n, popis: fmtDate(addDays(od, i)), od: addDays(od, i), doExkl: addDays(od, i + 1) })),
    dni: 7,
  };
}

/** Celý kalendářní měsíc, do kterého den patří; sloupce jsou týdny Po–Ne oříznuté na měsíc */
export function mesicObdobi(den: IsoDate): Obdobi {
  const od = prvniDenMesice(den);
  const doExkl = dalsiMesic(od);
  const sloupce: Obdobi["sloupce"] = [];
  for (let a = od; a < doExkl; ) {
    const konec = addDays(pondeliTydne(a), 7);
    const b = konec < doExkl ? konec : doExkl;
    sloupce.push({ nazev: `${kratce(a)}–${kratce(addDays(b, -1))}`, popis: `${fmtDate(a)} – ${fmtDate(addDays(b, -1))}`, od: a, doExkl: b });
    a = b;
  }
  const dni = Math.round((fromIso(doExkl).getTime() - fromIso(od).getTime()) / 86_400_000);
  return { typ: "mesic", od, doExkl, nazev: `${MESICE[Number(od.slice(5, 7)) - 1]} ${od.slice(0, 4)} (${fmtDate(od)} – ${fmtDate(addDays(doExkl, -1))})`, sloupce, dni };
}

export const predchoziObdobi = (o: Obdobi): Obdobi => (o.typ === "tyden" ? tydenObdobi(addDays(o.od, -7)) : mesicObdobi(addDays(o.od, -1)));
export const dalsiObdobi = (o: Obdobi): Obdobi => (o.typ === "tyden" ? tydenObdobi(o.doExkl) : mesicObdobi(o.doExkl));

/**
 * Výchozí období = poslední UPLYNULÉ: týden – o víkendu ten právě končící, ve všední den předchozí;
 * měsíc – předchozí kalendářní měsíc. Rozdělané období by dávalo neúplná čísla (jde na něj přejít odkazem „další“).
 */
export function vychoziObdobi(typ: TypObdobi, dnes: IsoDate): Obdobi {
  if (typ === "mesic") return mesicObdobi(addDays(prvniDenMesice(dnes), -1));
  const d = fromIso(dnes).getUTCDay();
  return tydenObdobi(d === 0 || d === 6 ? dnes : addDays(dnes, -7));
}

/** Parametry ?obdobi=tyden|mesic&den=RRRR-MM-DD (libovolný den období); bez dne poslední uplynulé období */
export function obdobiZDotazu(q: URLSearchParams, dnes: IsoDate = isoDate(tedPraha())): Obdobi {
  const typ: TypObdobi = q.get("obdobi") === "mesic" ? "mesic" : "tyden";
  const den = q.get("den") ?? q.get("tyden");
  if (den && ISO.test(den) && !Number.isNaN(fromIso(den).getTime())) return typ === "mesic" ? mesicObdobi(den) : tydenObdobi(den);
  return vychoziObdobi(typ, dnes);
}

export interface RadekStatistiky {
  email: string;
  den: IsoDate;
  akce: string;
  pocet: number;
}
export interface SouhrnStatistiky {
  email: string;
  zakazek: number; // různé zakázky s otevřeným detailem
  zapisu: number; // úspěšné zápisy do kalendáře
  prvni: Date | null;
  posledni: Date | null;
}
export interface UzivatelStatistiky {
  email: string;
  role: string;
  /** akcí po sloupcích období (dny týdne / týdny měsíce) */
  dny: number[];
  celkem: number;
  aktivnichDni: number;
  akce: Partial<Record<Akce, number>>;
  zakazek: number;
  zapisu: number;
  prvni: Date | null;
  posledni: Date | null;
}
export interface Statistika {
  obdobi: Obdobi;
  uzivatele: UzivatelStatistiky[];
  /** součty za všechny uživatele */
  dny: number[];
  celkem: number;
  aktivnich: number;
}

/** Data z historie za celé kalendářní období (pražský čas) + role z číselníku Uživatelé (i ti, kdo aplikaci neotevřeli) */
export async function nactiStatistiku(db: Dotaz, obdobi: Obdobi): Promise<Statistika> {
  const od = obdobi.od;
  const do_ = obdobi.doExkl;
  const meze = `kdy >= ($1::date)::timestamp AT TIME ZONE 'Europe/Prague' AND kdy < ($2::date)::timestamp AT TIME ZONE 'Europe/Prague'`;
  let radky: RadekStatistiky[] = [];
  let souhrny: SouhrnStatistiky[] = [];
  try {
    radky = (
      await db.query<RadekStatistiky>(
        `SELECT lower(email) AS email, to_char((kdy AT TIME ZONE 'Europe/Prague')::date, 'YYYY-MM-DD') AS den, akce, count(*)::int AS pocet
           FROM uzivatel_log WHERE ${meze} GROUP BY 1, 2, 3`,
        [od, do_],
      )
    ).rows;
    souhrny = (
      await db.query<SouhrnStatistiky>(
        `SELECT lower(email) AS email,
                count(DISTINCT objekt) FILTER (WHERE akce = 'detail' AND stav < 400)::int AS zakazek,
                count(*) FILTER (WHERE akce = 'zapis' AND stav < 400)::int AS zapisu,
                min(kdy) AS prvni, max(kdy) AS posledni
           FROM uzivatel_log WHERE ${meze} GROUP BY 1`,
        [od, do_],
      )
    ).rows;
  } catch {
    // tabulka historie ještě neexistuje (nikdo se nepřihlásil) – prázdná statistika
  }
  const role = new Map<string, string>();
  try {
    for (const u of await nactiCiselnik(db, "uzivatele")) {
      const email = String(u.email ?? "").trim().toLowerCase();
      const r = roleZCiselniku(u.role);
      if (email) role.set(email, r ? POPIS_ROLE[r] : "");
    }
  } catch {
    // bez číselníku jen ti, kdo mají záznam v historii
  }
  return sestavStatistiku(obdobi, radky, souhrny, role);
}

/** Čistá část: z řádků historie složí tabulku po uživatelích (seřazeno podle počtu akcí, neaktivní na konci) */
export function sestavStatistiku(obdobi: Obdobi, radky: RadekStatistiky[], souhrny: SouhrnStatistiky[], role: Map<string, string> = new Map()): Statistika {
  const n = obdobi.sloupce.length;
  const podle = new Map<string, UzivatelStatistiky>();
  const aktivniDny = new Map<string, Set<IsoDate>>();
  const uzivatel = (email: string) => {
    let u = podle.get(email);
    if (!u) podle.set(email, (u = { email, role: role.get(email) ?? "", dny: Array<number>(n).fill(0), celkem: 0, aktivnichDni: 0, akce: {}, zakazek: 0, zapisu: 0, prvni: null, posledni: null }));
    return u;
  };
  for (const email of role.keys()) uzivatel(email);
  for (const r of radky) {
    const i = obdobi.sloupce.findIndex((s) => r.den >= s.od && r.den < s.doExkl);
    if (i < 0) continue;
    const u = uzivatel(r.email);
    u.dny[i]! += r.pocet;
    u.celkem += r.pocet;
    u.akce[r.akce as Akce] = (u.akce[r.akce as Akce] ?? 0) + r.pocet;
    (aktivniDny.get(r.email) ?? aktivniDny.set(r.email, new Set()).get(r.email)!).add(r.den);
  }
  for (const s of souhrny) {
    const u = uzivatel(s.email);
    u.zakazek = s.zakazek;
    u.zapisu = s.zapisu;
    u.prvni = s.prvni;
    u.posledni = s.posledni;
  }
  const uzivatele = [...podle.values()]
    .map((u) => ({ ...u, aktivnichDni: aktivniDny.get(u.email)?.size ?? 0 }))
    .sort((a, b) => b.celkem - a.celkem || a.email.localeCompare(b.email));
  return {
    obdobi,
    uzivatele,
    dny: obdobi.sloupce.map((_, i) => uzivatele.reduce((s, u) => s + u.dny[i]!, 0)),
    celkem: uzivatele.reduce((s, u) => s + u.celkem, 0),
    aktivnich: uzivatele.filter((u) => u.celkem > 0).length,
  };
}

const SLOUPCE_AKCI: Akce[] = ["hledani", "detail", "terminy", "formular", "zapis", "technik", "konfigurace", "odepreno"];

const praha = (d: Date | null) => {
  if (!d) return "";
  const p = tedPraha(new Date(d));
  return `${p.getUTCDate()}.${p.getUTCMonth() + 1}. ${p.getUTCHours()}:${String(p.getUTCMinutes()).padStart(2, "0")}`;
};

/** CSV pro Excel (středník, BOM) – stejná čísla jako tabulka na stránce */
export function csvStatistiky(s: Statistika): string {
  const b = (v: string | number) => (/[";\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const hlava = ["Uživatel", "Role", "Aktivních dnů", "Akcí celkem", ...s.obdobi.sloupce.map((c) => (s.obdobi.typ === "tyden" ? `${c.nazev} ${c.popis}` : c.nazev)), "Různých zakázek", "Zápisů do kalendáře", ...SLOUPCE_AKCI.map((a) => POPIS_AKCE[a]), "První akce", "Poslední akce"];
  const radky = s.uzivatele.map((u) => [u.email, u.role, u.aktivnichDni, u.celkem, ...u.dny, u.zakazek, u.zapisu, ...SLOUPCE_AKCI.map((a) => u.akce[a] ?? 0), praha(u.prvni), praha(u.posledni)]);
  return "﻿" + [hlava, ...radky].map((r) => r.map(b).join(";")).join("\r\n") + "\r\n";
}

export function strankaStatistiky(s: Statistika, stav: StavImportu, uzivatel: string, dnes: IsoDate): string {
  const o = s.obdobi;
  const odkaz = (x: Obdobi | { typ: TypObdobi; od?: undefined }) => `/konfigurace/statistika?obdobi=${x.typ}${x.od ? `&den=${x.od}` : ""}`;
  const dalsi = dalsiObdobi(o);
  const neuplny = dnes < o.doExkl; // období ještě běží nebo je v budoucnu
  const slovo = o.typ === "tyden" ? "týden" : "měsíc";
  const max = Math.max(1, ...s.uzivatele.flatMap((u) => u.dny));
  const bunka = (n: number) => (n ? `<td class="st-d" style="--s:${Math.round((n / max) * 100)}%">${n}</td>` : `<td class="st-d st-0">–</td>`);
  const cislo = (n: number | undefined) => (n ? String(n) : `<span class="muted">–</span>`);
  const radky = s.uzivatele
    .map(
      (u) => `<tr${u.celkem ? "" : ` class="st-neakt"`}><td><a href="/konfigurace/log?u=${encodeURIComponent(u.email)}&amp;dni=30"><b>${esc(u.email)}</b></a>${u.role ? `<br><small class="muted">${esc(u.role)}</small>` : ""}</td>
<td>${u.aktivnichDni} z ${o.dni}</td><td><b>${u.celkem}</b></td>${u.dny.map(bunka).join("")}
<td>${cislo(u.zakazek)}</td><td>${cislo(u.zapisu)}</td>${SLOUPCE_AKCI.filter((a) => a !== "zapis" && a !== "detail").map((a) => `<td>${cislo(u.akce[a])}</td>`).join("")}
<td class="nowrap">${esc(praha(u.prvni))}</td><td class="nowrap">${esc(praha(u.posledni))}</td></tr>`,
    )
    .join("");
  const neaktivni = s.uzivatele.filter((u) => !u.celkem);
  const telo = `<p><a href="/konfigurace/log">← Historie uživatelů</a></p>
<h1>Statistika používání <small>${esc(o.nazev)}</small></h1>
<style>.st-nav{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}.st-prep{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;margin-right:8px}.st-prep a{padding:5px 12px;text-decoration:none;color:var(--text);font-weight:600;font-size:13px}.st-prep a.on{background:var(--sel-bg);color:var(--sel-fg)}
.st-souhrn{display:flex;flex-wrap:wrap;gap:10px 28px;margin:0 0 14px;font-variant-numeric:tabular-nums}.st-souhrn b{font-size:20px;display:block}
.st-d{text-align:right;font-variant-numeric:tabular-nums;background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 22%,transparent) var(--s,0%),transparent var(--s,0%))}.st-0{color:var(--muted);background:none}
.st-neakt td{color:var(--muted)}.st td,.st th{white-space:nowrap}.st td:first-child{white-space:normal}</style>
<div class="st-nav"><span class="st-prep"><a${o.typ === "tyden" ? ` class="on"` : ""} href="${esc(odkaz({ typ: "tyden" }))}">Týden</a><a${o.typ === "mesic" ? ` class="on"` : ""} href="${esc(odkaz({ typ: "mesic" }))}">Měsíc</a></span>
<a class="btn sekundarni maly" href="${esc(odkaz(predchoziObdobi(o)))}">‹ předchozí ${slovo}</a>
${dalsi.od <= dnes ? `<a class="btn sekundarni maly" href="${esc(odkaz(dalsi))}">další ${slovo} ›</a>` : ""}
<a class="btn sekundarni maly" href="${esc(`${odkaz(o)}&csv=1`)}">Stáhnout CSV</a></div>
${neuplny ? `<div class="warn">${o.typ === "tyden" ? "Týden" : "Měsíc"} ještě neskončil – čísla jsou průběžná.</div>` : ""}
<div class="st-souhrn"><div><b>${s.aktivnich} z ${s.uzivatele.length}</b>uživatelů aplikaci použilo</div><div><b>${s.celkem}</b>akcí celkem</div>
<div><b>${s.uzivatele.reduce((n, u) => n + u.zapisu, 0)}</b>zápisů do kalendáře</div><div><b>${s.uzivatele.reduce((n, u) => n + u.zakazek, 0)}</b>otevřených zakázek (součet po uživatelích)</div></div>
<div class="tbl st"><table><thead><tr><th>Uživatel</th><th>Aktivních dnů</th><th>Akcí</th>${o.sloupce.map((c) => `<th title="${esc(c.popis)}">${esc(c.nazev)}</th>`).join("")}
<th title="Různé zakázky, u kterých otevřel detail">Zakázek</th><th>Zápisů do kalendáře</th>${SLOUPCE_AKCI.filter((a) => a !== "zapis" && a !== "detail").map((a) => `<th>${esc(POPIS_AKCE[a])}</th>`).join("")}<th>První akce</th><th>Poslední akce</th></tr></thead>
<tbody>${radky || `<tr><td colspan="${12 + o.sloupce.length}" class="muted">V tomto období žádná aktivita.</td></tr>`}
${s.uzivatele.length ? `<tr><td><b>Celkem</b></td><td></td><td><b>${s.celkem}</b></td>${s.dny.map((n) => `<td class="st-d st-0"><b>${n}</b></td>`).join("")}<td colspan="9"></td></tr>` : ""}</tbody></table></div>
${neaktivni.length ? `<p class="muted" style="margin-top:10px">Bez aktivity v tomto období: ${neaktivni.map((u) => esc(u.email)).join(", ")}.</p>` : ""}
<p class="muted" style="margin-top:10px">Akce = hledání, otevření zakázky, pozdější termíny, výběr termínu, zápis do kalendáře, Doplnit technika, Konfigurace a odepřený přístup. Zobrazení Kalendáře techniků se do historie nezapisuje (stránka se sama obnovuje), proto tu není.</p>`;
  return stranka("Statistika používání", uzivatel, stav, telo, { zalozka: "konfigurace" });
}

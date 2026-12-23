// „Můj den“ – obrazovka technika pro telefon: zakázky jednoho dne z jeho Google Kalendáře pod sebou,
// u každé čas, typ, O-ID, adresa s navigací, důležité info a celý popis události.
// Jen čtení: nic se tu neplánuje ani neuzavírá. Bez JavaScriptu.

import { addDays, fmtTime, isoDate, type IsoDate } from "../domain/time.js";
import { zHtml } from "../gcal/kalendar.js";
import { jeBlok, jeVolneOkno, oCislaUdalosti } from "../gcal/kontrola.js";
import type { StavImportu } from "./data.js";
import { esc, stranka } from "./html.js";
import { flexUdalosti, typUdalosti } from "./mrizka.js";
import { navDne } from "./navigace.js";

export interface UdalostDne {
  summary: string;
  location: string;
  description: string;
  /** „Praha v UTC“ */
  od: Date;
  do: Date;
  barvaId?: string | null;
}

export interface PolozkaDne {
  cas: string;
  druh: "zakazka" | "volno" | "blok";
  /** název události bez jména technika na začátku */
  nazev: string;
  /** typ instalace z názvu („FTTH CETIN“), u zakázky bez O-čísla null */
  typ: string | null;
  oCisla: string[];
  adresa: string;
  flex: "FLEX den" | "FLEX" | null;
  dulezite: string | null;
  telefon: string | null;
  /** řádky popisu události (bez patičky SHEET2CAL / APPKOO) */
  popis: string[];
}

const telefonZRadku = (r: string): string | null => {
  const m = /(\+?\d[\d ]{7,}\d)/.exec(r);
  return m ? m[1]!.replace(/\s+/g, "") : null;
};

/** Události jednoho dne technika jako položky seznamu (čistá funkce – testuje se bez databáze) */
export function polozkyDne(udalosti: UdalostDne[], den: IsoDate, jmenaTechnika: string[] = []): PolozkaDne[] {
  const prefix = jmenaTechnika.length ? new RegExp(`^(?:${jmenaTechnika.map((j) => j.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*-\\s*`, "i") : null;
  return udalosti
    .filter((u) => isoDate(u.od) === den)
    .sort((a, b) => a.od.getTime() - b.od.getTime())
    .map((u): PolozkaDne => {
      const volny = jeVolneOkno({ summary: u.summary, barva: u.barvaId ?? undefined });
      const druh = volny ? "volno" : jeBlok(u) ? "blok" : "zakazka";
      const radky = zHtml(u.description ?? "").split(/\r?\n/).map((r) => r.trim());
      const dul = radky.find((r) => /DŮLEŽITÉ INFO PRO TECHNIKA:/i.test(r));
      const tel = radky.find((r) => /^TEL:/i.test(r));
      return {
        cas: `${fmtTime(u.od)}–${fmtTime(u.do)}`,
        druh,
        nazev: prefix ? u.summary.replace(prefix, "") : u.summary,
        typ: typUdalosti(u.summary)?.typ ?? null,
        oCisla: druh === "zakazka" ? oCislaUdalosti({ summary: u.summary, description: u.description ?? "" }) : [],
        adresa: (u.location ?? "").trim(),
        flex: druh === "zakazka" ? flexUdalosti(radky) : null,
        dulezite: dul ? dul.replace(/^.*DŮLEŽITÉ INFO PRO TECHNIKA:\s*/i, "") : null,
        telefon: druh === "zakazka" && tel ? telefonZRadku(tel) : null,
        popis: radky.filter((r) => r && !/^\[SHEET2CAL\]/.test(r) && !/^APPKOO:/i.test(r)),
      };
    });
}

export interface StrankaMehoDne {
  den: IsoDate;
  dnes: IsoDate;
  /** technik, jehož den se ukazuje; null = k přihlášenému e-mailu žádný technik není */
  technik: string | null;
  /** koordinace / správce si může vybrat technika */
  vyber: string[] | null;
  polozky: PolozkaDne[];
  /** false = kalendář není dostupný živě, údaje jsou z poslední synchronizace */
  zive: boolean;
  nacteno: string;
}

const DNY_CELE = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
const MESICE = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];


const mapa = (adresa: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresa)}`;

export function strankaMehoDne(s: StrankaMehoDne, stav: StavImportu, uzivatel: string): string {
  const t = new Date(`${s.den}T00:00:00Z`);
  const q = (den: IsoDate) => `/muj-den?${new URLSearchParams({ den, ...(s.vyber && s.technik ? { t: s.technik } : {}) })}`;
  const nav = navDne({ dnes: q(s.dnes), zpet: q(addDays(s.den, -1)), dal: q(addDays(s.den, 1)), datum: `${DNY_CELE[t.getUTCDay()]} ${t.getUTCDate()}. ${MESICE[t.getUTCMonth()]} ${t.getUTCFullYear()}` });
  const vyber = s.vyber
    ? `<form class="md-vyber" method="get" action="/muj-den"><input type="hidden" name="den" value="${esc(s.den)}"><label for="md-t">Technik</label><select id="md-t" name="t">${s.vyber
        .map((j) => `<option${j === s.technik ? " selected" : ""}>${esc(j)}</option>`)
        .join("")}</select><button class="btn sekundarni">Zobrazit</button></form>`
    : "";
  const zakazek = s.polozky.filter((p) => p.druh === "zakazka").length;
  const karta = (p: PolozkaDne) => {
    if (p.druh !== "zakazka") return `<li class="md-k ${p.druh}"><span class="md-cas">${esc(p.cas)}</span> · ${esc(p.druh === "volno" ? "volno" : p.nazev)}</li>`;
    const o = p.oCisla[0];
    return `<li class="md-k">
<div class="md-r1"><span class="md-cas">${esc(p.cas)}</span>${p.typ ? `<span class="md-typ">${esc(p.typ)}</span>` : ""}${p.flex ? `<span class="md-flex">${esc(p.flex)}</span>` : ""}</div>
<p class="md-naz">${esc(p.nazev)}</p>
${p.adresa ? `<p class="md-adr">${esc(p.adresa)}</p>` : ""}
${p.dulezite ? `<p class="md-dul">‼ ${esc(p.dulezite)}</p>` : ""}
<div class="md-akce">${p.adresa ? `<a class="hlavni" href="${esc(mapa(p.adresa))}" target="_blank" rel="noopener">Navigovat</a>` : ""}${p.telefon ? `<a href="tel:${esc(p.telefon)}">Zavolat</a>` : ""}${o ? `<a href="/o/${encodeURIComponent(o)}">Zakázka ${esc(o)}</a>` : ""}</div>
${p.popis.length ? `<details class="md-pop"><summary>Celý popis události</summary><pre>${esc(p.popis.join("\n"))}</pre></details>` : ""}
</li>`;
  };
  const telo = `<div class="md">
<div class="md-hl"><h1>Můj den${s.technik ? ` – ${esc(s.technik)}` : ""}</h1></div>
${vyber}
${
  !s.technik
    ? `<div class="md-nic">K e-mailu ${esc(uzivatel)} není v číselníku Technici přiřazený žádný technik. Požádejte vedoucího koordinace o doplnění e-mailu.</div>`
    : `${nav}
<p class="md-stav">${zakazek === 0 ? "Žádná zakázka" : zakazek === 1 ? "1 zakázka" : zakazek < 5 ? `${zakazek} zakázky` : `${zakazek} zakázek`} · ${
        s.zive ? `živě z Google Kalendáře, načteno ${esc(s.nacteno)}` : "Google Kalendář teď není dostupný – údaje z poslední synchronizace"
      }</p>
${s.polozky.length ? `<ul class="md-seznam">${s.polozky.map(karta).join("")}</ul>` : `<div class="md-nic">Na tento den nemáte v kalendáři nic zapsáno.</div>`}`
}
</div>`;
  return stranka("Můj den", uzivatel, stav, telo, { zalozka: "mujden" });
}

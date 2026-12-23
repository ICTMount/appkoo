// Přehled nesouladů MWF ↔ Google Kalendář na týden dopředu – stejný obsah jako ranní zpráva do Chatu.
// Informační přehled: nic se tu neodškrtává; položka zmizí sama, až MWF a kalendář sedí.

import type { Souhrn } from "../gcal/souhrn.js";
import type { StavImportu } from "./data.js";
import { esc, stranka } from "./html.js";

const DNY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
const denSlovy = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  return `${DNY[t.getUTCDay()]} ${t.getUTCDate()}. ${t.getUTCMonth() + 1}.`;
};

export function strankaNesouladu(s: Souhrn, synchronizace: Date | null, stav: StavImportu, uzivatel: string): string {
  const dny = [...new Set(s.nesoulady.map((n) => n.den))];
  const sync = synchronizace ? `${String(synchronizace.getUTCHours()).padStart(2, "0")}:${String(synchronizace.getUTCMinutes()).padStart(2, "0")}` : null;
  const tabulka = (den: string) => `<h2 class="ns-den">${esc(denSlovy(den))} <small>${s.nesoulady.filter((n) => n.den === den).length}×</small></h2>
<div class="tbl"><table class="ns"><thead><tr><th>Čas</th><th>Technik</th><th>Zakázka</th><th>Co nesedí</th><th></th></tr></thead><tbody>${s.nesoulady
    .filter((n) => n.den === den)
    .map(
      (n) => `<tr><td class="nowrap">${esc(n.cas)}</td><td class="nowrap">${esc(n.technik || "?")}</td><td class="nowrap">${n.oid ? `<a href="/o/${encodeURIComponent(n.oid)}">${esc(n.oid)}</a>` : `<span class="muted">bez čísla</span>`}</td><td><span class="ns-druh ${n.druh}">${n.druh === "chybi" ? "chybí v kalendáři" : "nesedí"}</span> ${esc(n.duvody.join(" "))}</td><td class="nowrap"><a href="/kalendar?${new URLSearchParams({ den })}">kalendář</a></td></tr>`,
    )
    .join("")}</tbody></table></div>`;
  const telo = `<h1>Nesoulady MWF ↔ kalendář <small>${esc(denSlovy(s.od))} – ${esc(denSlovy(s.do))}</small></h1>
<p class="ns-stav"><b>${s.nesoulady.length}</b> ${s.nesoulady.length === 1 ? "nesoulad" : s.nesoulady.length >= 2 && s.nesoulady.length <= 4 ? "nesoulady" : "nesouladů"} · ${s.oranzovych} drobných rozdílů (oranžová kontrolka, jen v Kalendáři techniků) · porovnáno ${s.porovnano} událostí
<span class="muted">· proti poslednímu exportu MWF, kalendáře ${sync ? `synchronizovány ${esc(sync)}` : "zatím nesynchronizovány"}</span></p>
${s.nesoulady.length ? dny.map(tabulka).join("") : `<div class="ok">Žádný nesoulad – termíny v MWF a v kalendářích techniků na toto období sedí.</div>`}
<p class="muted ns-pozn">Přehled je informační: položka zmizí sama po opravě termínu v MWF nebo v kalendáři a dalším importu exportu. Zakázky jsou označené ID O-.</p>`;
  return stranka("Nesoulady MWF ↔ kalendář", uzivatel, stav, telo, { zalozka: "nesoulady" });
}

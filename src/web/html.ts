// HTML stránky webového rozhraní (vykreslují se na serveru, bez JavaScriptu na klientu).
// Zakázka se vždy označuje ID O- (ID obj. v ext. systému); S7 je doplňkové.

import { odkazStylu } from "./styly.js";
import { HLAVA_MOBIL } from "./pwa.js";
import { addDays, fmtDate, fmtTime, isoDate } from "../domain/time.js";
import { predpojenoZPriebehu, kVytvoreni, radekPriebehu } from "../ingest/priebeh.js";
import type { Priorita } from "../domain/priorita.js";
import type { Zakazka } from "../import/mwfExport.js";
import type { Detail, PolozkaFronty, StavImportu } from "./data.js";
import { pokusyZakazky } from "./data.js";
import type { Brany, DenPrehledu, MoznostSlotu, Nabidka, NavrhySlotu, TechnikPlanu, VybranySlot } from "../plan/planovac.js";
import { jeVolneOkno, jeVyhrazeneVolno, vytizeniDne, type UdalostTechnika, type VytizeniDne } from "../gcal/kontrola.js";
import { POVINNA_POTVRZENI, potvrzeniZakazky, type IruLokalita } from "./planovani.js";
import { isoTyden, nazevSlozkyZakazky, nazevTydne, type SlozkaZakazky } from "../google/slozky.js";
import { klicPrilohy, kodujVyber, odkazSouboru, type UlozenySoubor } from "../google/prilohy.js";

/** „2026 / 2026_45“ – kam se složka zakázky založí (týden termínu, jinak dnešní) */
const slozkaTyden = (d: Date) => {
  const { rok, tyden } = isoTyden(d);
  return `${rok} / ${nazevTydne(rok, tyden)}`;
};
import { CSS_NAV, navDne, rychleDny } from "./navigace.js";
import { jeObrazek, type Nalez, type NalezLokality, type VysledekZdroje, type Zdroj } from "../zdroje/hledani.js";
import { webcalendar, type Webcalendar } from "../domain/webcalendar.js";
import { migrace, zasuvkaUsed, type Migrace } from "../domain/migrace.js";
import { instalacePredRfs, type InstalacePredRfs } from "../domain/predRfs.js";
import { kombinaceZakazky, popisKombinace, privezeTechnik, zkratkaKombinace, type NotifikaceProKombinaci } from "../domain/kombinace.js";
import type { Zaznam } from "../import/notes.js";

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** MWF dává před čísla „=“ (ochrana proti Excelu) – pro zobrazení pryč */
export const bezRovna = (s: string | null | undefined) => (s ?? "").replace(/^=+/, "").trim();

const dt = (d: Date | null | undefined) => (d ? `${fmtDate(d)} ${fmtTime(d)}` : "");
const den = (d: Date | null | undefined) => (d ? fmtDate(d) : "");
const denIso = (d: string | null) => (d ? fmtDate(d) : "");


const STAV_KONTAKTU: Record<PolozkaFronty["plan"]["stav"], string> = {
  novy: "bez pokusu",
  probiha: "nedovoláno",
  dovolano: "dovoláno",
  navrh_zak: "návrh ZAK",
};

function stavKontaktu(p: PolozkaFronty, now: Date): string {
  const { plan } = p;
  if (plan.stav === "dovolano" || plan.stav === "novy") return STAV_KONTAKTU[plan.stav];
  const dalsi = plan.dalsiPokus
    ? isoDate(plan.dalsiPokus) === isoDate(now)
      ? `další ${fmtTime(plan.dalsiPokus)}`
      : `další ${den(plan.dalsiPokus)}`
    : "";
  // nad 3 dny je řada pokusů za námi (typicky zaparkovaná zakázka se staršími pokusy)
  const rada = plan.denRady <= 3 ? `den ${plan.denRady}/3` : `${plan.navolaneDny} navolané dny (řada ukončena)`;
  return [`${STAV_KONTAKTU[plan.stav]} · ${rada}`, dalsi, plan.sms.odeslano ? `SMS ${plan.sms.odeslano}×` : ""]
    .filter(Boolean)
    .join(" · ");
}

const CSS = `
:root{--bg:#f7f7f5;--panel:#fff;--text:#1d1d1b;--muted:#6b6b66;--line:#e3e2dd;--accent:#1f5fbf;
--p1:#c62828;--p2:#e07a00;--p3:#4a7a2c;--p0:#8a8a85;--warn-bg:#fff4e0;--warn:#8a5300}

*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
header{display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:10px 20px;background:var(--panel);border-bottom:1px solid var(--line)}
header .logo{font-weight:700;font-size:16px}header .info{color:var(--muted);font-size:12px;margin-left:auto;text-align:right}
main{padding:16px 20px;max-width:1600px;margin:0 auto}
.warn{background:var(--warn-bg);color:var(--warn);padding:8px 12px;border-radius:6px;margin-bottom:12px}
form.filtr{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px}
form.filtr label{display:flex;flex-direction:column;font-size:12px;color:var(--muted);gap:2px}
select,input,button{font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--text)}
button{background:var(--accent);color:#fff;border-color:var(--accent);cursor:pointer}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.tabs a{padding:5px 12px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--text)}
.tabs a.on{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);font-weight:600}
.tabs b{margin-left:4px}
.tbl{width:100%;overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:8px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--muted);font-weight:600;white-space:nowrap;position:sticky;top:0;background:var(--panel)}
tr:last-child td{border-bottom:0}td.oid a{font-weight:600;white-space:nowrap}td small,.muted{color:var(--muted)}
.prio{display:inline-block;min-width:30px;text-align:center;font-weight:700;border-radius:4px;padding:1px 6px;color:#fff;font-size:12px}
.P1{background:var(--p1)}.P2{background:var(--p2)}.P3{background:var(--p3)}.P0{background:var(--p0)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px 14px}
.card h2{font-size:14px;margin:0 0 8px}.zdr{display:inline-block;font-size:10.5px;font-weight:400;color:var(--muted);border:1px solid var(--line);border-radius:10px;padding:0 7px;margin-left:8px;white-space:nowrap;vertical-align:middle;text-transform:none;letter-spacing:0;line-height:1.5}.predobj{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#7b1fa2;color:#fff;vertical-align:middle;margin-top:4px}.predobj-pruh{border-left:4px solid #7b1fa2}.webcal{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#00796b;color:#fff;vertical-align:middle;margin-top:4px}.webcal-pruh{border-left:4px solid #00796b}.migrace{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#c62828;color:#fff;vertical-align:middle;margin-top:4px}.migrace-pruh{border-left:4px solid #c62828}.used{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#ef6c00;color:#fff;vertical-align:middle;margin-top:4px}.used-pruh{border-left:4px solid #ef6c00}.pred-rfs{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#283593;color:#fff;vertical-align:middle;margin-top:4px}.pred-rfs-pruh{border-left:4px solid #283593;background:rgba(40,53,147,.08);color:var(--text)}.kombi{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.03em;padding:1px 6px;border-radius:4px;background:#fdd835;color:#000;border:1px solid #c6a700;vertical-align:middle;margin-top:4px}form.inline{display:inline}h1 button.mala{font-size:12px;font-weight:600;padding:2px 8px;vertical-align:middle}.ok-text{color:#2e7d32;font-weight:600}form.inline{display:inline;margin:0}dt.oddel,dd.oddel{margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}button.btn.maly{padding:2px 10px;font-size:12px}.iru{display:inline-block;padding:2px 8px;border-radius:6px;background:rgba(123,31,162,.10);border-left:3px solid #7b1fa2}.webcal-pruh .btn{margin-left:8px}
.termin-box{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.termin-box ul{margin:6px 0 0}
a.btn.velke{font-size:15px;padding:10px 18px;font-weight:700}tr.na-dohodnuty td{background:rgba(0,121,107,.12)}h2.s-ikonou{display:flex;align-items:center;gap:6px}h2.s-ikonou small{margin-left:2px}
.gc-radek.gc-dulezite{background:color-mix(in srgb,#f59e0b 14%,transparent)}
.gc-radek.gc-dulezite>.gc-stitek{color:var(--text);font-weight:700;padding-left:10px;width:278px}
.gc-radek.gc-dulezite textarea{flex:1 1 320px;min-width:0;max-width:640px;font:inherit;font-weight:600;height:3.6em;min-height:2.4em;padding:6px 8px;border:1.5px solid #f59e0b;border-radius:6px;background:var(--panel);color:var(--text);resize:vertical}
.trasa-zafuk{margin-top:6px;font-size:13px;overflow-wrap:anywhere}iframe.mapa.trasa-mapa{height:300px}.card h2.s-ikonou>a.btn.pep{margin:0 0 0 auto;font-weight:500;white-space:nowrap;flex:none}.ikona{flex:none;display:block}.i-email{color:#d93025}.i-kalendar{color:#1a73e8}.i-chat{color:#188038}.i-drive{color:#f9ab00}dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0}dt{color:var(--muted)}dd{margin:0}
.zaznam{border-top:1px solid var(--line);padding:6px 0}.prilohy{margin-top:4px;font-size:12px;color:var(--muted)}.prilohy input{vertical-align:middle;margin:0 2px 0 0}.prilohy .na-disku{color:#2e7d32;text-decoration:none;font-weight:600}.ulozit-prilohy{margin-top:8px}nav.strankovani{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0 4px;font-size:14px}nav.strankovani a,nav.strankovani b,nav.strankovani span{display:inline-block;min-width:30px;padding:6px 8px;text-align:center;border:1px solid var(--line);border-radius:6px}nav.strankovani b{background:var(--accent);color:#fff;border-color:var(--accent)}nav.strankovani a{text-decoration:none}.prilohy .priloha a{color:inherit;text-decoration:underline}.prilohy .obr a{color:var(--accent)}.zaznam:first-child{border-top:0}
.zaznam .hl{font-size:12px;color:var(--muted)}.zaznam.veg .hl b{color:var(--accent)}
h1{font-size:20px;margin:4px 0 12px}h1 small{font-size:14px;color:var(--muted);font-weight:400}
.nowrap{white-space:nowrap}
a.btn,button.btn{display:inline-block;background:var(--accent);color:var(--on-accent,#fff);border-radius:6px;padding:6px 12px;border:0;font-weight:600}
a.btn:hover{text-decoration:none;opacity:.9}button[disabled]{opacity:.45;cursor:not-allowed}
.ok{background:#e6f4ea;color:#1e5e2e;padding:10px 12px;border-radius:6px;margin-bottom:12px}

.err{background:#fde8e8;color:#8a1c1c;padding:10px 12px;border-radius:6px;margin-bottom:12px}

fieldset{border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin:0 0 12px}legend{font-weight:600;padding:0 4px}
.pole{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.gc-karta{max-width:860px;background:var(--panel);border:1px solid var(--line);border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.10);padding:18px 22px 16px}
.gc-hlava{display:flex;gap:14px;align-items:flex-start;margin-bottom:14px}.gc-barva{flex:none;width:16px;height:16px;border-radius:4px;background:#795548;margin-top:9px}
.gc-nadpis{font-size:22px;font-weight:400;line-height:1.25}.gc-kdy{color:var(--muted);font-size:14px;margin-top:4px}
.gc-blok{display:flex;gap:14px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)}.gc-blok>.gc-ikona{flex:none;width:20px;height:20px;color:var(--muted);margin-top:2px}.gc-blok>.gc-ikona svg{width:20px;height:20px}
.gc-misto{font-size:14px;padding-top:2px}.gc-popis{flex:1;min-width:0;font-size:13px;line-height:1.9}
.gc-radek{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}.gc-stitek{font-weight:600;letter-spacing:.01em}.gc-mezi{color:var(--text)}
.gc-radek{padding:3px 8px;margin:2px 0;border-radius:6px;border-left:3px solid transparent}
.gc-povinne{background:var(--warn-bg,#fff4d6);border-left-color:#e65100}.gc-povinne .gc-stitek{color:#e65100}.gc-povinne input,.gc-povinne select{border:1px solid #e65100;background:var(--panel)}
.gc-volitelne{color:var(--muted);border-left-color:var(--line)}.gc-volitelne .gc-stitek{font-weight:500;color:var(--muted)}.gc-volitelne input,.gc-volitelne select{border:1px solid var(--line);background:var(--panel)}
.gc-vedlejsi{font-size:12px;color:var(--muted);line-height:1.6}.gcal input.gc-ram{border:1px solid #e65100;background:var(--panel);padding:4px 8px}
.gc-flex label.volba{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:var(--panel);font-size:13px;cursor:pointer}.gc-flex label.volba small{color:var(--muted)}.gc-flex label.volba:has(input:checked){border-color:#e65100;background:#e65100;color:#fff}.gc-flex label.volba:has(input:checked) small{color:#ffe0c2}.gc-flex input[type=radio]{margin:0;accent-color:#e65100}.gc-vedlejsi .gc-stitek{font-weight:500;color:var(--muted)}
.gcal input,.gcal select{padding:2px 6px;font-size:13px;border-radius:4px;background:transparent;border:1px solid transparent;border-bottom:1px solid var(--line)}
.gcal input:hover,.gcal select:hover,.gcal input:focus,.gcal select:focus{border-color:var(--line);background:var(--panel)}
.gc-predpis{align-items:flex-start;flex-direction:column;margin-top:6px}.gc-predpis textarea{min-height:220px;font-size:13px;line-height:1.5}
.gc-pata{padding-top:12px;border-top:1px solid var(--line);display:flex;align-items:center;gap:10px}
.zapis-sekce>h2{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px}.zapis-sekce>h2 small a{color:inherit}.zapis-zpet{margin-left:auto;display:flex;gap:8px;font-size:13px;font-weight:400}.btn.sekundarni{background:var(--panel);color:var(--text);border:1px solid var(--line);font-weight:500}
.zapis-info{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin:-4px 0 10px;font-size:14px}.zapis-slot{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin-bottom:12px}
.zapis-sekce .gc-karta,.zapis-sekce .gc-den{border-radius:8px;box-shadow:none}.zapis-sekce .gc-nadpis{font-size:18px;font-weight:600}.zapis-sekce .gc-den h2{font-size:14px;color:var(--text)}
.zapis-dva{display:grid;grid-template-columns:minmax(0,860px) minmax(320px,1fr);gap:16px;align-items:start}@media (max-width:1100px){.zapis-dva{grid-template-columns:1fr}}
.gc-nestd{margin:-4px 0 10px;padding:6px 10px;border:1px dashed var(--line);border-radius:8px}.gc-nestd .gc-nestd-pole{display:none;margin-top:8px}.gc-nestd:has(input[name=nestandard]:checked){border:2px solid #c62828;background:rgba(198,40,40,.06)}.gc-nestd:has(input[name=nestandard]:checked) .gc-nestd-pole{display:block}
.gc-nestd label{display:block}.gc-nestd .gc-nestd-pole input[name=nadpis]{width:100%;border:1px solid #c62828;background:var(--panel);font-size:14px;padding:6px 8px}.gc-nestd .gc-nestd-pole input[name^=cas]{border:1px solid #c62828;background:var(--panel)}
.gc-den{background:var(--panel);border:1px solid var(--line);border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.08);padding:14px 16px;margin-bottom:14px}.gc-den h2{font-size:15px;font-weight:600;margin:0 0 10px}
.gc-ud{display:flex;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:13px}.gc-ud:first-of-type{border-top:0}.gc-cas{flex:none;width:44px;font-size:12px;line-height:1.3;color:var(--text)}.gc-den:last-child .gc-cas{width:78px}.gc-ud.stejny-den .gc-cas b{color:var(--accent)}
.gc-tel{flex:1;display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border-radius:8px;background:rgba(121,85,72,.10);border-left:4px solid #795548}.gc-tel .gc-barva{display:none}
.gc-ud.volny .gc-tel{background:rgba(46,157,75,.12);border-left-color:#2e9d4b}iframe.trasa-mapa{height:300px}.legenda{font-size:12px;color:var(--muted);margin-top:6px;line-height:1.7}.legenda .zast.tato{color:var(--accent);font-weight:700}
.poradi{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:#795548;color:#fff;font-size:12px;font-weight:700;margin-right:6px;vertical-align:middle}.poradi.tato{background:var(--accent)}.gc-ud.tato .gc-tel{background:rgba(31,95,191,.14);border-left-color:var(--accent);outline:2px solid var(--accent)}.gcal label.check{display:block;padding:2px 0}
.pole label{display:flex;flex-direction:column;gap:2px;font-size:12px;color:var(--muted)}
.pole input,.pole select,textarea{color:var(--text)}textarea{width:100%;min-height:90px;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel)}
.check{display:flex;gap:8px;align-items:flex-start;margin:6px 0}
pre.mwf{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:10px;font-size:15px;user-select:all;white-space:pre-wrap}
header{display:block;padding:0;position:sticky;top:0;z-index:5}
header .lista{display:grid;grid-template-columns:1fr auto 1fr;gap:16px;align-items:start;padding:10px 20px}
header .vlevo{justify-self:start}header .logo{font-size:20px}
header .stred{display:flex;flex-direction:column;align-items:center;gap:8px}header .stred .export{align-items:center;text-align:center;font-size:12px;color:var(--muted)}
@media (max-width:760px){header .lista{grid-template-columns:1fr auto;gap:6px 10px;padding:8px 12px}header .vlevo,header .stred,header .vpravo{justify-self:stretch;align-items:flex-start}
header .stred{grid-column:1 / -1;order:3}header .vpravo{justify-self:end;align-items:flex-end}header .vpravo nav.tema{display:none}header .kdo{font-size:11px}
.export{min-width:0}.export .soubor{display:none}.bar{display:none}
nav.zalozky{padding:2px 12px 8px;gap:6px}nav.zalozky a{padding:7px 12px;font-size:14px}
form.hledani{padding:8px 12px;gap:6px}form.hledani .pole-hledani{min-width:0}form.hledani input{min-width:0;width:100%;font-size:16px;padding:10px 36px 10px 10px}form.hledani>button{padding:10px 14px;white-space:nowrap}.jen-siroke{display:none}
body{overflow-x:hidden}img,iframe{max-width:100%}
main{padding:10px 12px}h1{font-size:18px}h1 small{display:block;font-size:12px;margin-top:2px}
.grid{grid-template-columns:1fr;gap:10px}.card{padding:10px 12px}dl{grid-template-columns:minmax(88px,max-content) 1fr;gap:4px 8px}dt{font-size:12px}
.posun.zdroj{max-height:280px}.card.kompakt{font-size:13px}
a.btn,button.btn,button{padding:10px 14px}button.btn.maly{padding:6px 10px}
section.planovani{padding:10px 10px 4px}section.planovani>h2{font-size:17px}.termin-box{flex-direction:column;align-items:stretch}a.btn.velke{text-align:center}
iframe.mapa{height:180px}.pozn{max-width:none}
.gc-karta{padding:12px 12px 12px;border-radius:10px}.gc-nadpis{font-size:18px}.gc-blok{gap:8px}.gc-popis{font-size:13px;line-height:1.7}.gc-radek{padding:3px 4px}
form.vyber-tech{gap:10px}form.vyber-tech select{min-width:0;width:100%}
.tbl{font-size:13px}th,td{padding:6px 6px}}
/* telefony na výšku: hlavička není přilepená, ať nezabírá půl obrazovky */
@media (max-width:760px) and (orientation:portrait){header{position:static}}
nav.zalozky{display:flex;gap:8px;justify-content:flex-start;padding:4px 20px 10px}nav.zalozky a{font-size:15px;padding:8px 22px}nav.zalozky a{padding:7px 14px;border-radius:6px;color:var(--text);font-weight:600}
nav.zalozky a.on{background:var(--accent);color:#fff}nav.zalozky a:hover{text-decoration:none;background:var(--line)}nav.zalozky a.on:hover{background:var(--accent)}
header .vpravo{justify-self:end;display:flex;flex-direction:column;align-items:flex-end;gap:5px;font-size:12px;color:var(--muted)}
header .kdo{color:var(--text)}a.konfig{font-size:12px;font-weight:600}a.konfig.on{text-decoration:underline}
.export{display:flex;flex-direction:column;gap:3px;min-width:230px}.export b{color:var(--text)}.export .soubor{font-size:11px;color:var(--muted);max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{position:relative;align-self:stretch;width:100%;height:6px;border-radius:3px;margin-top:3px;background:linear-gradient(90deg,#2e9d4b 0%,#2e9d4b 20%,#e08a00 37%,#d32f2f 55%,#d32f2f 100%)}.bar span{position:absolute;top:-3px;width:4px;height:12px;margin-left:-2px;border-radius:2px;background:var(--text);box-shadow:0 0 0 2px var(--bg)}
.b-zel{background:#2e9d4b}.b-oranz{background:#e08a00}.b-cerv{background:#d32f2f}
.c-zel{color:#2e9d4b;font-weight:600}.c-oranz{color:#e08a00;font-weight:600}.c-cerv{color:#d32f2f;font-weight:600}
form.hledani{display:flex;gap:8px;padding:8px 20px;border-top:1px solid var(--line)}form.hledani .pole-hledani{flex:1;position:relative;display:flex}form.hledani input{flex:1;font-size:15px;padding:8px 36px 8px 10px}
form.hledani input::-webkit-search-cancel-button{display:none}
form.hledani .pole-hledani input:placeholder-shown~button.zrusit{display:none}form.hledani .zrusit{position:absolute;border:0;padding:0;cursor:pointer;right:6px;top:50%;transform:translateY(-50%);width:26px;height:26px;line-height:24px;text-align:center;border-radius:50%;font-size:20px;color:var(--muted);background:var(--panel)}form.hledani .zrusit:hover{text-decoration:none;color:var(--text);background:var(--line)}
.infra{display:inline-block;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px;border:1px solid currentColor;vertical-align:middle;white-space:nowrap}
.i-TMCZ{color:#d1006b}.i-CETIN{color:#1769c2}.i-VDF{color:#d10000}.i-jin{color:var(--muted)}

h2.sekce{font-size:17px;margin:22px 0 10px;padding-top:14px;border-top:2px solid var(--line)}
.card.scroll{max-height:360px;overflow:auto}
.tyden{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}
.tyden .card{padding:10px}.tyden h3{font-size:13px;margin:0 0 6px}
.ud{font-size:12px;padding:4px 0;border-top:1px solid var(--line)}.ud:first-of-type{border-top:0}.ud .cas{color:var(--muted);margin-right:4px}
a.volny{display:block;font-size:12px;padding:5px 8px;margin:4px 0;border-radius:6px;background:#e6f4ea;color:#1e5e2e;font-weight:600}
a.volny.vyb{outline:2px solid var(--accent)}
.vytizeni{display:flex;align-items:center;gap:6px;margin-top:4px;white-space:nowrap}.vytizeni .pruh{display:inline-flex;gap:2px}.vytizeni i{display:inline-block;width:14px;height:8px;border-radius:2px}
.vytizeni .d-volno{background:#2e9d4b}.vytizeni .d-obsazeno{background:#8a8a85}.vytizeni .d-blok{background:repeating-linear-gradient(45deg,#8a8a85 0 2px,transparent 2px 4px)}.vytizeni .d-vyhrazeno{background:#2e9d4b;opacity:.35}
.vytizeni .d-navrh{outline:2px solid var(--accent);outline-offset:1px}.vytizeni small{font-size:11px;color:var(--muted)}.vytizeni small b{color:var(--text)}
.vyhrazeny{font-size:12px;padding:5px 8px;margin:4px 0;border-radius:6px;border:1px dashed var(--line);color:var(--muted)}
.card.kompakt{padding:8px 12px;font-size:12px;min-width:0;overflow:hidden}.posun{overflow-x:auto;max-height:210px;overflow-y:auto}.posun.zdroj{max-height:340px}.posun.maly{max-height:120px}.posun{overscroll-behavior:contain}.posun .plny{white-space:pre-line;overflow-wrap:anywhere}.posun table{min-width:max-content}
.notif dl{grid-template-columns:max-content 1fr}.notif .predpis{margin:0 0 6px;padding:0;list-style:none}.notif .predpis li{padding:1px 0;border-bottom:1px dotted var(--border, #e3e3e3)}.notif .predpis li:last-child{border:0}.notif h3{font-size:11px;margin:6px 0 2px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}
.grid>*{min-width:0}.grid.tretiny{grid-template-columns:1fr 1fr 1fr}.sloupec{display:flex;flex-direction:column;gap:12px;min-width:0}@media (max-width:900px){.grid.tretiny{grid-template-columns:1fr}}.card.kompakt h2{font-size:12px;margin-bottom:4px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}
.card.kompakt dl{gap:2px 10px}
.konec-detailu{margin:26px 0 18px;border-top:3px double var(--line)}
section.planovani{border:2px solid var(--accent);border-radius:10px;padding:14px 16px 6px;background:color-mix(in srgb,var(--accent) 6%,var(--panel));box-shadow:0 2px 10px rgba(0,0,0,.06)}
section.planovani>h2{font-size:20px;margin:0 0 12px;color:var(--accent)}section.planovani>h2 small{font-size:13px;color:var(--muted);font-weight:400}
section.planovani .tbl{border-color:var(--accent)}
iframe.mapa{width:100%;height:220px;border:1px solid var(--line);border-radius:6px;margin:8px 0}
table.male{font-size:12px}table.male th,table.male td{padding:3px 6px}details summary{cursor:pointer;margin-top:6px}
form.terminy{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px}form.terminy label{display:flex;gap:6px;align-items:center}
.jiny-cas{margin-top:6px;font-size:12px;color:var(--muted)}.jiny-cas a{font-weight:600}
.trasa{margin-top:6px;font-size:12px;border-left:2px solid var(--line);padding-left:8px}.soused{padding:1px 0;color:var(--muted)}
.soused .smer{display:inline-block;min-width:42px}.soused b{color:var(--text);font-weight:600}.soused .km{white-space:nowrap;font-weight:600;color:var(--text)}
.soused.zakl{font-style:italic}.soused .km.dlouhy{color:var(--p1)}.soused.tato{color:var(--accent);font-weight:600}
.mc{display:inline-block;font-size:11px;font-weight:600;padding:0 6px;margin-left:4px;border-radius:4px;background:var(--line);color:var(--text);white-space:nowrap}
.adr{color:var(--muted)}.pozn{font-size:12px;margin-top:4px;padding-left:6px;border-left:2px solid var(--line);color:var(--muted);max-width:520px}.pozn b{color:var(--text);font-weight:600}a.volny.radek{display:block;margin:3px 0}a.volny .cas{margin-right:4px}
form.vyber-tech{display:flex;gap:28px;align-items:flex-start;flex-wrap:wrap;margin-bottom:18px}
form.vyber-tech .pole{display:flex;flex-direction:column;gap:6px}
form.vyber-tech .pole label{display:flex;flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:12px;color:var(--muted);height:18px;line-height:18px}form.vyber-tech label b{color:var(--text)}
form.vyber-tech select,form.vyber-tech input,form.vyber-tech button{height:38px;box-sizing:border-box}form.vyber-tech select{min-width:320px}
form.vyber-tech label.chk{display:flex;align-items:center;gap:8px;height:38px;font-size:14px;color:var(--text);line-height:normal}form.vyber-tech .pole small{max-width:260px}form.vyber-tech .radek{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
${CSS_NAV}
form.filtr label b{color:var(--text);margin-left:4px}
.uvod{max-width:720px;margin:40px auto;text-align:center}.uvod p{color:var(--muted)}
/* tmavý režim: podle systému, nebo ručně přepínačem (atribut data-theme na <html>, cookie „tema“) */
:root{color-scheme:light dark}:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#161615;--panel:#1f1f1d;--text:#ecebe6;--muted:#a3a29c;--line:#34332f;
--accent:#7fa8ff;--p1:#ff6b6b;--p2:#ffab40;--p3:#9ccc65;--p0:#9a9993;--warn-bg:#3a2c12;--warn:#ffcc80}:root:not([data-theme=light]) .ok{background:#173322;color:#a5d6a7}:root:not([data-theme=light]) .err{background:#3b1717;color:#ff9e9e}:root:not([data-theme=light]) .i-TMCZ{color:#ff5fb0}:root:not([data-theme=light]) .i-CETIN{color:#6fb0ff}:root:not([data-theme=light]) .i-VDF{color:#ff6b6b}:root:not([data-theme=light]) a.volny{background:#173322;color:#a5d6a7}}
:root[data-theme=dark]{--bg:#161615;--panel:#1f1f1d;--text:#ecebe6;--muted:#a3a29c;--line:#34332f;
--accent:#7fa8ff;--p1:#ff6b6b;--p2:#ffab40;--p3:#9ccc65;--p0:#9a9993;--warn-bg:#3a2c12;--warn:#ffcc80}:root[data-theme=dark] .ok{background:#173322;color:#a5d6a7}:root[data-theme=dark] .err{background:#3b1717;color:#ff9e9e}:root[data-theme=dark] .i-TMCZ{color:#ff5fb0}:root[data-theme=dark] .i-CETIN{color:#6fb0ff}:root[data-theme=dark] .i-VDF{color:#ff6b6b}:root[data-theme=dark] a.volny{background:#173322;color:#a5d6a7}
.tema{display:flex;border:1px solid var(--line);border-radius:999px;overflow:hidden}.tema a{padding:3px 9px;color:var(--muted);font-size:12px}.tema a:hover{text-decoration:none;background:var(--line)}:root:not([data-theme]) .tema .t-auto,:root[data-theme=light] .tema .t-light,:root[data-theme=dark] .tema .t-dark{background:var(--accent);color:#fff}

/* ── Jednotný vzhled (11/2026) ─────────────────────────────────────────────────────────────────
   Pult dispečinku: klidná plocha, co nejvíc místa na data. Plná modrá patří jediné hlavní akci na
   stránce; „vybráno“ (záložka, den, vzhled) je jen podbarvené. Čísla mají stejnou šířku, aby se
   O-ID, časy a km daly číst ve sloupci pod sebou. */
:root{--sel-bg:#dfe9f9;--sel-fg:#123c7c;--r:6px}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--sel-bg:#2a3b63;--sel-fg:#dbe7ff}}
:root[data-theme=dark]{--sel-bg:#2a3b63;--sel-fg:#dbe7ff}
body{font-variant-numeric:tabular-nums}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
h1{font-size:20px;line-height:1.25;letter-spacing:-.01em}h1 small{font-size:14px;font-weight:400;letter-spacing:0;color:var(--muted)}
nav.zalozky a.on,nav.zalozky a.on:hover{background:var(--sel-bg);color:var(--sel-fg)}
.rychle a.on{background:var(--sel-bg);color:var(--sel-fg);border-color:transparent;font-weight:600}
:root:not([data-theme]) .tema .t-auto,:root[data-theme=light] .tema .t-light,:root[data-theme=dark] .tema .t-dark{background:var(--sel-bg);color:var(--sel-fg)}
/* vedlejší tlačítka (filtry, „Zobrazit“) jsou obrysová – plná zůstává hlavní akce */
form.vyber-tech button,form.filtr button{background:var(--panel);color:var(--text);border-color:var(--line);font-weight:600}
form.vyber-tech button:hover,form.filtr button:hover{background:var(--line)}
form.hledani>button{font-weight:600}
th{letter-spacing:0}.card.kompakt h2,.notif h3{text-transform:none;letter-spacing:0}
@media (min-width:761px){
header .lista{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:20px;padding:6px 20px}
header .vlevo{display:flex;align-items:center;gap:16px;flex:1 1 auto;min-width:0}
header .logo{font-size:18px;letter-spacing:-.01em}
header nav.zalozky{padding:0;gap:4px;flex-wrap:nowrap}header nav.zalozky a{padding:7px 12px;font-size:14px;white-space:nowrap}
header .stred{flex:0 1 auto;min-width:0}header .stred .export{min-width:0;gap:4px;white-space:nowrap}
header .export .soubor{display:none}header .bar{height:4px;margin-top:0}header .bar span{top:-3px;height:10px}
header .vpravo{flex-direction:row;align-items:center;justify-content:flex-end;justify-self:end;gap:12px;min-width:0}header .stred{justify-self:center}header .vpravo>*{white-space:nowrap}header .tema a{white-space:nowrap}
form.hledani{padding:6px 20px}
}
/* užší okno: stav exportu má vlastní řádek, pořád uprostřed */
@media (min-width:761px) and (max-width:1400px){header .lista{grid-template-columns:1fr auto;row-gap:4px}header .stred{grid-column:1 / -1;grid-row:2}}
/* ── Formulář zápisu a Konfigurace: klidná plocha, jednotná pole, popisky v jednom sloupci ──────────
   Povinné pole značí tečka u popisku; oranžový rámeček má jen dokud je prázdné (po vyplnění zmizí). */
section.planovani{border:1px solid color-mix(in srgb,var(--accent) 40%,var(--line));border-radius:12px;box-shadow:none}
section.planovani>h2{font-size:18px;letter-spacing:-.01em}
.zapis-slot{border-radius:10px;padding:10px 14px}
.zapis-sekce .gc-karta,.zapis-sekce .gc-den,.gc-karta,.gc-den{border-radius:12px;box-shadow:none}
.gc-karta{padding:20px 24px 18px}.zapis-sekce .gc-nadpis{font-size:17px;font-weight:600;letter-spacing:-.01em}
.gc-barva{margin-top:4px;border-radius:5px}.gc-blok{padding:14px 0}
.gc-popis{line-height:1.45}
.gc-radek{position:relative;padding:5px 0 5px 300px;margin:0;border:0;border-radius:0;border-bottom:1px solid var(--line);min-height:42px;gap:6px 8px;background:none}
.gc-popis>.gc-radek:last-child,.gc-nestd .gc-radek{border-bottom:0}
.gc-radek>.gc-stitek{position:absolute;left:0;top:0;width:288px;min-height:41px;display:flex;align-items:center;font-weight:500;letter-spacing:0;color:var(--muted)}
.gc-povinne{background:none}.gc-povinne>.gc-stitek{color:var(--text);font-weight:600;padding-left:14px}
.gc-povinne>.gc-stitek::before{content:"";position:absolute;left:0;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:#e65100}
.gc-volitelne{color:var(--text)}.gc-volitelne>.gc-stitek{color:var(--muted);font-weight:400}
.gcal input:not([type=checkbox]):not([type=radio]):not([type=hidden]),.gcal select,.gcal input.gc-ram,.gc-povinne input,.gc-povinne select,.gc-volitelne input,.gc-volitelne select{height:32px;box-sizing:border-box;padding:0 10px;font-size:13px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text)}
.gcal select{padding-right:6px}
.gcal input:hover,.gcal select:hover{border-color:var(--muted)}
.gcal input:focus,.gcal select:focus,.gcal textarea:focus{outline:2px solid var(--accent);outline-offset:0;border-color:var(--accent)}
.gcal .gc-popis input[name=patro]:placeholder-shown:not(:focus),.gcal .gc-popis input[name=byt]:placeholder-shown:not(:focus),.gcal .gc-popis input[name=umisteni]:placeholder-shown:not(:focus),.gcal .gc-popis input.gc-ram:placeholder-shown:not(:focus),.gcal .gc-popis .gc-povinne select:has(option[value=""]:checked):not(:focus){border-color:#e65100}
.gcal input,.gcal select{max-width:100%}
.gc-flex label.volba{position:relative;height:32px;box-sizing:border-box;padding:0 12px;border-radius:8px;gap:6px}
.gc-flex label.volba input{position:absolute;opacity:0;pointer-events:none}
.gc-flex label.volba:has(input:checked){background:var(--sel-bg);border-color:transparent;color:var(--sel-fg);font-weight:600}
.gc-flex label.volba:has(input:checked) small{color:inherit;opacity:.75;font-weight:400}
.gc-flex label.volba:has(input:focus-visible){outline:2px solid var(--accent);outline-offset:1px}
.gc-predpis{padding-left:0;min-height:0;padding-top:12px}.gc-predpis>.gc-stitek{position:static;width:auto;min-height:0;color:var(--text);font-weight:600;margin-bottom:6px}
.gc-predpis textarea{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:var(--panel);color:var(--text)}
.gc-nestd{border:0;padding:0;margin:0 0 12px}.gc-nestd>label{color:var(--muted);font-size:13px}
.gc-nestd:has(input[name=nestandard]:checked){border:1px solid #c62828;border-radius:10px;padding:10px 12px}
.gc-nestd .gc-radek{padding-left:0;min-height:0}.gc-nestd .gc-radek>.gc-stitek{position:static;width:auto;min-height:0}
.gcal label.check{display:flex;align-items:flex-start;gap:8px;padding:5px 0;line-height:1.4}.gcal label.check input{margin-top:3px;flex:none}
.gc-pata{padding-top:16px}.gc-pata .btn{min-height:40px;padding:0 20px;font-size:14px;font-weight:700;border-radius:8px}
.gc-legenda{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin:0 0 4px}.gc-legenda i{width:7px;height:7px;border-radius:50%;background:#e65100}
@media (max-width:900px){.gc-radek{padding-left:0;min-height:0;padding-top:8px;padding-bottom:8px}.gc-radek>.gc-stitek{position:static;width:100%;min-height:0}}
/* karty detailu: hodnota se smí zalomit (dlouhé P9, cesta ke složce), doplňující údaj jde na druhý řádek */
dl{grid-template-columns:max-content minmax(0,1fr)}dd{min-width:0;overflow-wrap:anywhere}
dd .pod{display:block;font-size:12px;line-height:1.35;color:var(--muted);font-weight:400}
/* Konfigurace */
.uzky{max-width:1180px}
.btn.maly{padding:4px 10px;font-size:12.5px}
td.akce{text-align:right;white-space:nowrap;vertical-align:middle}td.akce .btn{margin-left:6px}
.odkazy{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin:16px 0}
.odkazy a{display:block;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--text)}
.odkazy a:hover{border-color:var(--accent);text-decoration:none}.odkazy b{display:block;color:var(--accent);margin-bottom:2px}.odkazy span{color:var(--muted);font-size:13px}
ol.postup{margin:0;padding-left:20px;color:var(--muted);font-size:13px;line-height:1.7}
input[type=file]{font:inherit;font-size:13px;color:var(--muted);max-width:100%;border:0;padding:0;background:none}
input[type=file]::file-selector-button{font:inherit;font-weight:600;margin-right:10px;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text);cursor:pointer}
input[type=file]::file-selector-button:hover{background:var(--line)}
.radek-akci{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
@media (max-width:760px){header .vlevo{display:contents}header nav.zalozky{grid-column:1 / -1;order:2;padding:0;flex-wrap:nowrap;overflow-x:auto}header nav.zalozky a{white-space:nowrap;padding:7px 10px}}

/* ---- UX: kontrast, přístupnost, dotyk, drobnosti prohlížeče ---- */
:root{--on-accent:#fff;--ok-t:#1a7f37;--warn-t:#8f5400;--err-t:#c62828}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--on-accent:#0b1730;--ok-t:#4cc26b;--warn-t:#f0a53a;--err-t:#ff7b72}}
:root[data-theme=dark]{--on-accent:#0b1730;--ok-t:#4cc26b;--warn-t:#f0a53a;--err-t:#ff7b72}
.c-zel{color:var(--ok-t)}.c-oranz{color:var(--warn-t)}.c-cerv{color:var(--err-t)}
::selection{background:var(--sel-bg,#dfe9f9);color:var(--sel-fg,#123c7c)}
input,textarea{caret-color:var(--accent)}
a{text-underline-offset:2px}
.skip{position:absolute;left:8px;top:-80px;z-index:1000;padding:9px 14px;border-radius:8px;background:var(--accent);color:var(--on-accent);font-weight:600;text-decoration:none}
.skip:focus{top:8px}
.vh{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
main:focus{outline:none}
@media (prefers-reduced-motion:no-preference){button,.btn,a,input,select,textarea,summary{transition:background-color .15s ease-out,border-color .15s ease-out,box-shadow .15s ease-out,color .15s ease-out}button:active,.btn:active{transform:translateY(1px)}}
button,.btn{color:var(--on-accent)}
button:disabled{opacity:.55;cursor:not-allowed}
h2.s-ikonou{flex-wrap:wrap;row-gap:4px}
h1 .skok{font-size:13px;font-weight:600;letter-spacing:0;margin-left:10px;padding:4px 10px;border:1px solid var(--line);border-radius:999px;white-space:nowrap;vertical-align:middle}
h1 .skok:hover{text-decoration:none;background:var(--sel-bg);color:var(--sel-fg)}
html{scroll-behavior:smooth;scroll-padding-top:120px}@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
.planovani:target{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 35%,transparent)}
input[type=checkbox],input[type=radio]{accent-color:var(--accent)}
input,select,textarea{max-width:100%;min-width:0}
dl{grid-template-columns:max-content minmax(0,1fr)}dd{min-width:0;overflow-wrap:anywhere}
.tema a,a.konfig{display:inline-flex;align-items:center;min-height:24px}
.btn.maly,button.maly{min-height:24px}
.gc-radek.gc-dulezite{box-shadow:inset 0 0 0 1.5px #f59e0b;border-radius:8px;border-bottom-color:transparent}
.gc-radek.gc-dulezite>.gc-stitek{padding-left:12px;width:276px}
.gc-radek.gc-dulezite textarea{margin-right:10px}
@media (max-width:900px){.gc-radek.gc-dulezite{padding-left:10px;padding-right:10px}.gc-radek.gc-dulezite>.gc-stitek{padding-left:0;width:100%}.gc-radek.gc-dulezite textarea{margin-right:0}}
@media (max-width:760px){.gc-karta{max-width:100%}.gc-radek input:not([type=radio]):not([type=checkbox]),.gc-radek select,.gc-radek textarea{flex:1 1 100%;width:100%}.gc-radek input[size="5"],.gc-radek input[size="6"],.gc-radek input[size="14"]{flex:0 1 7em;width:7em}.volba{white-space:normal}.volba small{white-space:normal}.gc-hlava,.gc-blok{flex-wrap:wrap}.gc-nadpis,.gc-kdy{min-width:0;overflow-wrap:anywhere}}
/* ---- telefon (iOS / Android): dotykové cíle, písmo polí bez přiblížení, bezpečné okraje displeje ---- */
@media (pointer:coarse),(max-width:760px){button,.btn,select,input:not([type=checkbox]):not([type=radio]):not([type=hidden]),header nav.zalozky a,.tema a,a.konfig,.dn-tl,.dn-sipka,.rychle a{min-height:44px}.btn,button.btn,a.btn,.btn.maly,button.maly,header nav.zalozky a,.rychle a{display:inline-flex;align-items:center;justify-content:center;min-height:44px}input[type=checkbox],input[type=radio]{width:20px;height:20px}a.zrusit{min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center}}
@media (max-width:760px){input:not([type=checkbox]):not([type=radio]),select,textarea{font-size:16px!important}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}body{overscroll-behavior-y:none}main{padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));padding-bottom:max(16px,env(safe-area-inset-bottom))}header .lista{padding-top:max(8px,env(safe-area-inset-top));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}header nav.zalozky{scrollbar-width:none;-webkit-overflow-scrolling:touch}header nav.zalozky::-webkit-scrollbar{display:none}.rychle{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.rychle::-webkit-scrollbar{display:none}.rychle a{flex:none}table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}.card{padding-left:14px;padding-right:14px}}
a,button,summary,label{-webkit-tap-highlight-color:color-mix(in srgb,var(--accent) 18%,transparent)}
/* zápis po krocích: čtyři pojmenované kroky, tečka = stav (oranžová chybí povinný údaj, zelená hotovo) – čistě CSS */
.gc-krok{scroll-margin-top:12px}.gc-krok+.gc-krok{margin-top:14px}
.gc-krok>h3{display:flex;align-items:center;gap:8px;margin:0 0 2px;padding:6px 0;font-size:13px;font-weight:700;color:var(--text);border-bottom:1px solid var(--line)}
.gc-krok>h3>i,.gc-kroky a::before{content:"";flex:none;width:9px;height:9px;border-radius:50%;background:#15803d}
.gc-krok>h3>i{margin-left:auto}
.gc-krok:has(:is(.gc-povinne input[name=patro]:placeholder-shown,.gc-povinne input[name=byt]:placeholder-shown,.gc-povinne input[name=umisteni]:placeholder-shown,input.gc-ram:placeholder-shown,.gc-povinne option[value=""]:checked,input[type=checkbox]:not(:checked):not([name=nestandard])))>h3>i{background:#e65100}
.gc-kroky{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 2px}
.gc-kroky a{display:inline-flex;align-items:center;gap:7px;min-height:32px;padding:0 12px;border:1px solid var(--line);border-radius:999px;font-size:12.5px;font-weight:600;color:var(--text);text-decoration:none;background:var(--panel)}
.gc-kroky a:hover{border-color:var(--accent)}
.gcal:has(:is(#krok-1 .gc-povinne input[name=patro]:placeholder-shown,#krok-1 .gc-povinne input[name=byt]:placeholder-shown,#krok-1 .gc-povinne input[name=umisteni]:placeholder-shown,#krok-1 input.gc-ram:placeholder-shown,#krok-1 .gc-povinne option[value=""]:checked,#krok-1 input[type=checkbox]:not(:checked):not([name=nestandard]))) .gc-kroky a[href="#krok-1"]::before{background:#e65100}
.gcal:has(:is(#krok-2 .gc-povinne input[name=patro]:placeholder-shown,#krok-2 .gc-povinne input[name=byt]:placeholder-shown,#krok-2 .gc-povinne input[name=umisteni]:placeholder-shown,#krok-2 input.gc-ram:placeholder-shown,#krok-2 .gc-povinne option[value=""]:checked,#krok-2 input[type=checkbox]:not(:checked):not([name=nestandard]))) .gc-kroky a[href="#krok-2"]::before{background:#e65100}
.gcal:has(:is(#krok-3 .gc-povinne input[name=patro]:placeholder-shown,#krok-3 .gc-povinne input[name=byt]:placeholder-shown,#krok-3 .gc-povinne input[name=umisteni]:placeholder-shown,#krok-3 input.gc-ram:placeholder-shown,#krok-3 .gc-povinne option[value=""]:checked,#krok-3 input[type=checkbox]:not(:checked):not([name=nestandard]))) .gc-kroky a[href="#krok-3"]::before{background:#e65100}
.gcal:has(:is(#krok-4 .gc-povinne input[name=patro]:placeholder-shown,#krok-4 .gc-povinne input[name=byt]:placeholder-shown,#krok-4 .gc-povinne input[name=umisteni]:placeholder-shown,#krok-4 input.gc-ram:placeholder-shown,#krok-4 .gc-povinne option[value=""]:checked,#krok-4 input[type=checkbox]:not(:checked):not([name=nestandard]))) .gc-kroky a[href="#krok-4"]::before{background:#e65100}
.err-kam a{font-weight:700}
@media (max-width:760px){.gc-kroky a{min-height:44px}}
@media (pointer:coarse){.gc-kroky a{min-height:44px}}

/* Můj den – obrazovka technika (telefon) */
.md{max-width:720px;margin:0 auto}
.md-hl{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px}
.md-hl h1{margin:0;font-size:20px}
.md-stav{font-size:12.5px;color:var(--muted);margin:8px 0 14px}
.md-vyber{display:flex;gap:8px;align-items:center;margin:0 0 12px}.md-vyber select{min-height:40px;font-size:16px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text)}
.md-seznam{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.md-k{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.md-k.volno,.md-k.blok{padding:10px 16px;background:none;border-style:dashed;color:var(--muted)}
.md-cas{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.md-k.volno .md-cas,.md-k.blok .md-cas{font-size:15px;font-weight:600}
.md-r1{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.md-typ{font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;border:1px solid var(--line)}
.md-flex{font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;background:#15803d;color:#fff}
.md-naz{margin:6px 0 0;font-size:15px;font-weight:600;overflow-wrap:anywhere}
.md-adr{margin:4px 0 0;font-size:15px;overflow-wrap:anywhere}
.md-dul{margin:10px 0 0;padding:8px 10px;border-radius:8px;font-weight:700;background:color-mix(in srgb,#f59e0b 20%,transparent);box-shadow:inset 0 0 0 1.5px #f59e0b;overflow-wrap:anywhere}
.md-akce{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.md-akce a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:10px;font-weight:700;font-size:15px;text-decoration:none;border:1px solid var(--line);color:var(--text);background:var(--panel)}
.md-akce a.hlavni{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#fff)}
.md-pop{margin:10px 0 0}.md-pop summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600;color:var(--muted)}
.md-pop pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:14px;line-height:1.5}
.md-nic{padding:28px 16px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:12px}
@media (max-width:760px){.md-hl h1{font-size:18px}.md-k{padding:12px 14px}}
/* Nesoulady MWF ↔ kalendář */
.ns-stav{margin:0 0 14px}.ns-den{font-size:15px;margin:18px 0 6px}.ns-den small{font-weight:400;color:var(--muted)}
table.ns{width:100%}table.ns td{vertical-align:top}table.ns th:nth-child(1){width:64px}table.ns th:nth-child(2){width:150px}table.ns th:nth-child(3){width:140px}table.ns th:nth-child(5){width:80px}.ns-druh{display:inline-block;font-size:12px;font-weight:700;padding:1px 8px;border-radius:999px;margin-right:4px;background:color-mix(in srgb,#d93025 16%,transparent);color:var(--err-t,#8a1c1c)}
.ns-druh.chybi{background:color-mix(in srgb,#f59e0b 22%,transparent);color:var(--warn-t,#7a4a00)}.ns-pozn{margin-top:16px;font-size:12.5px}
`;
const STYL = odkazStylu("app", CSS);


export type Zalozka = "zakazka" | "technik" | "konfigurace" | "mujden" | "nesoulady";

/** Stáří posledního exportu MWF: do 1 h zelená, do 2 h oranžová, déle červená */
const ZDROJ_EXPORTU: Record<string, string> = { email: "e-mail", drive: "Google Drive", upload: "nahráno v aplikaci", cli: "ruční import" };

export function cerstvost(stav: StavImportu): string {
  const h = stav.stariHodin;
  const trida = h === null || h > 2 ? "cerv" : h > 1 ? "oranz" : "zel";
  // ukazatel na škále 0–4 h: zelená do 1 h, oranžová do 2 h, pak červená
  const sirka = h === null ? 98 : Math.min(98, Math.max(2, (h / 4) * 100));
  const popis = h === null ? "zatím žádný export" : `před ${String(h).replace(".", ",")} h`;
  const zdroj = stav.zdroj ? `${ZDROJ_EXPORTU[stav.zdroj] ?? stav.zdroj}${stav.odesilatel ? ` (${stav.odesilatel})` : ""}` : "";
  const nazev = stav.soubor?.replace(/^.*[\\/]/, "") ?? "";
  return `<div class="export"${nazev || zdroj ? ` title="${esc([nazev, zdroj ? `zdroj: ${zdroj}` : ""].filter(Boolean).join(" · "))}"` : ""}><div>Export MWF <b>${esc(dt(stav.posledniExport) || "–")}</b> · <span class="c-${trida}">${esc(popis)}</span></div>${
    nazev || zdroj ? `<div class="soubor" title="${esc(nazev)}">${esc(nazev)}${nazev && zdroj ? " · " : ""}${zdroj ? `zdroj: ${esc(zdroj)}` : ""}</div>` : ""
  }<div class="bar" title="do 1 h zelená, do 2 h oranžová, přes 2 h červená"><span class="b-${trida}" style="left:${sirka.toFixed(0)}%"></span></div></div>`;
}

/** Městská část k adrese („Praha 4 – Krč“) – mapa adresa → část připravená serverem */
export type Casti = Map<string, string>;
const mc = (adresa: string | undefined | null, casti?: Casti) => {
  const c = adresa ? casti?.get(adresa) : undefined;
  return c ? ` <span class="mc">${esc(c)}</span>` : "";
};
const adresaZakazky = (z: { adresa: string; psc: string }) => [z.adresa, bezRovna(z.psc)].filter(Boolean).join(", ");

/** Vlastník infrastruktury (TMCZ / CETIN / VDF) – štítek všude, kde je zakázka */
/** ID S7 obj.; předobjednávka ho nemá – místo něj typ aktivity (Predobjednavka_FTTH) */
const s7 = (z: { idS7: string; predobjednavka?: boolean; typAktivity: string }) => bezRovna(z.idS7) || (z.predobjednavka ? z.typAktivity || "Predobjednavka_FTTH" : "");

/** Předobjednávka (Typ aktivity Predobjednavka_*) – realizovat až po změně na standardní zakázku */
export const predobjStitek = (z: { predobjednavka?: boolean }) =>
  z.predobjednavka ? ` <span class="predobj" title="Předobjednávka – instalace před datem RFS není možná; termíny až ode dne po RFS, realizace po změně na standardní zakázku v MWF">PŘEDOBJEDNÁVKA</span>` : "";
/** Zakázka z webového kalendáře – přišla už s termínem, který si zákazník vybral sám */
export const webcalStitek = (z: { zaznamy?: Zaznam[] }) =>
  webcalendar(z) ? ` <span class="webcal" title="Webcalendar – zakázka byla přidělena s dohodnutým termínem (zákazník si ho vybral sám)">WEBCALENDAR</span>` : "";
/** SWAP / FIS MOP – migrace s tvrdým pravidlem termínu (zlatá pravidla 4 a 5) */
export const migraceStitek = (z: Parameters<typeof migrace>[0]) => {
  const m = migrace(z);
  return m ? ` <span class="migrace" title="${m.typ === "SWAP" ? "SWAP migrace – instalace do 7 dní od CASEID, jinak zákazník bez internetu" : "FIS MOP – termín instalace nesmí být před datem portace"}">${m.typ}</span>` : "";
};
/** Instalace před RFS (TMCZ): termín lze domluvit hned, služba běží až od RFS */
const predRfsStitek = (p: InstalacePredRfs | null) =>
  p ? ` <span class="pred-rfs" title="Instalace před RFS ${esc(p.rfsText)} – lze instalovat, služba bude aktivní od data RFS (postup TMCZ)">PŘED RFS ${esc(p.rfsText)}</span>` : "";
function pruhPredRfs(p: InstalacePredRfs, technik: boolean): string {
  const koordinace = `<b>Koordinace:</b> termín lze domluvit hned. Zákazníkovi říkat: <i>službu instalujeme v předstihu, abyste po uvolnění lokality nečekal na technika a měl ji hned k dispozici; o spuštění přijde SMS</i>. Nepoužívat „zatím nebude fungovat“ / „bude fungovat až“.`;
  const technikKroky = `<b>Technik:</b> standardní instalace vlákna a zásuvky, měření útlumu, aktivace ONT – svítí aspoň Power a PON – pak <b>vytáhnout napájecí zdroj</b>, zbytek nechat zapojený. Do PP, Výhrady technika: <b>„Aktivace služby: ${esc(p.rfsText)}“</b>. Zákazníkovi: v den RFS zapojit ONT (přijde SMS) a nechat zapnuté, proběhne natažení FW a restarty.`;
  return `<div class="warn pred-rfs-pruh"><b>Instalace před RFS ${esc(p.rfsText)}</b> (postup TMCZ v1.0)<br>${technik ? technikKroky : `${koordinace}<br>${technikKroky}`}</div>`;
}

/** Kombinovaná objednávka: FTTH + IPTV (set-top box) / FTTH + MESH – výrazně žlutý štítek všude, kde je zakázka vidět */
export const kombiStitek = (z: Parameters<typeof kombinaceZakazky>[0], n?: NotifikaceProKombinaci | null, kal?: { idAktivity: string; kal?: PlanovaniZakazky["kombinace"] }) => {
  const k = kombinaceZakazky(z, n);
  if (!k) return "";
  const tip = [
    `Kombinovaná objednávka ${popisKombinace(k)} – víc zařízení, delší pracnost (zdroj: ${k.zdroj.map((s) => (s === "pdf" ? "notifikační PDF" : "export MWF")).join(" + ")})`,
    ...(k.iptv ? [`Set-top box: ${privezeTechnik(k.doruceni.stb) ? "přiveze technik (vzít ze skladu)" : "ověřit doručení zákazníkovi před termínem"}; zapojit a ověřit i TV`] : []),
    ...(k.mesh ? [`Mesh: ${privezeTechnik(k.doruceni.mesh) ? "jednotky přiveze technik" : "ověřit doručení min. 2 dny před termínem"}; aktivace pouze z MWF app`] : []),
  ].join("\n");
  // koordinátorka: stav propsání do události v kalendáři technika (job to dělá sám, tlačítko = hned)
  const c = kal?.kal;
  const kalendar = !kal || !c ? "" : c.vysledek
    ? ` <small class="ok-text">${esc(c.vysledek)}</small>`
    : c.vKalendari ? ` <small class="muted" title="název události technika už má ${esc(zkratkaKombinace(k))}">✓ kalendář</small>`
    : c.smiPropsat && c.vKalendari === false ? ` <form method="post" action="/zakazka/${encodeURIComponent(kal.idAktivity)}/kombinace-kalendar" class="inline"><button type="submit" class="mala" title="doplní „${esc(zkratkaKombinace(k))}“ do názvu a řádek KOMBINOVANÁ OBJEDNÁVKA do popisu události v kalendáři technika">→ do kalendáře technika</button></form>` : "";
  return ` <span class="kombi" title="${esc(tip)}">${esc(popisKombinace(k))}</span>${kalendar}`;
};

/** Obsazená zásuvka (USED) – neplánovat, čeká se na PEP */
export const usedStitek = (z: Parameters<typeof zasuvkaUsed>[0]) =>
  zasuvkaUsed(z) ? ` <span class="used" title="Zásuvka USED / obsazená – termín neplánovat, dokud PEP nepotvrdí uvolnění">ZÁSUVKA USED</span>` : "";
function pruhUsed(u: NonNullable<ReturnType<typeof zasuvkaUsed>>): string {
  return `<div class="warn used-pruh"><b>Zásuvka USED / obsazená</b>${u.at ? ` (zápis ${esc(fmtDate(u.at))})` : ""} – <b>termín neplánovat</b>, dokud PEP nepotvrdí datum uvolnění (parkování r_2 / r_3, PEP linka 4000 volba 6).<br><span class="muted">${esc(u.text)}</span></div>`;
}
function pruhMigrace(m: Migrace, now: Date): string {
  const caseId = m.caseId ? ` CASEID <b>${esc(m.caseId)}</b>` : "";
  if (m.typ === "SWAP") {
    const lhuta = m.nejpozdeji
      ? ` – CASEID z ${esc(fmtDate(m.od!))}, instalace <b>nejpozději ${esc(fmtDate(m.nejpozdeji))}</b>${m.nejpozdeji.getTime() < now.getTime() ? ` <b class="c-cerv">(lhůta uplynula)</b>` : ""}`
      : "";
    return `<div class="err migrace-pruh"><b>SWAP migrace</b>${caseId}${lhuta}. Instalace <b>do 7 dní od CASEID</b>, jinak je zákazník bez internetu. (Hnízdilovej 603 602 634)</div>`;
  }
  const portace = m.portace ? ` Datum portace <b>${esc(fmtDate(m.portace))}</b> – termín <b>až po něm</b>.` : ` Datum portace v poznámce nenalezeno – ověřte v ticketu.`;
  return `<div class="err migrace-pruh"><b>FIS MOP</b>${caseId} – termín instalace <b>nesmí být před datem portace</b>.${portace}</div>`;
}
/** Výrazný pruh u zakázky z webcalendar: termín si vybral zákazník, je jen v MWF – je potřeba ho zapsat do GCAL */
function pruhWebcal(w: NonNullable<PlanovaniZakazky["webcal"]>, idAktivity: string, bezTlacitka = false): string {
  const kdy = `${fmtDate(w.at)} ${fmtTime(w.at)}`;
  const termin = w.termin ? ` <b>${esc(w.termin)}</b>` : "";
  if (w.vKalendari) {
    return `<div class="warn webcal-pruh"><b>WEBCALENDAR</b> – zakázka byla přidělena s dohodnutým termínem${termin} (${esc(kdy)}). V kalendáři je zapsaná u <b>${esc(w.vKalendari.technik)}</b> ${esc(`${fmtDate(w.vKalendari.od)} ${fmtTime(w.vKalendari.od)}–${fmtTime(w.vKalendari.do)}`)}.</div>`;
  }
  return `<div class="warn webcal-pruh"><b>WEBCALENDAR</b> – zakázka byla <b>přidělena s dohodnutým termínem</b>${termin} (zákazník si ho vybral sám, ${esc(kdy)}). V kalendáři technika zatím není – plánuje se stejně jako ostatní zakázky.${bezTlacitka ? "" : `<a class="btn" href="/zakazka/${encodeURIComponent(idAktivity)}#planovani">Naplánovat ↓</a>`}</div>`;
}

/** Sloupec P17: vlastník sítě a pod ním štítky předobjednávky / webcalendar */
const p17Bunka = (z: { infrastruktura: string; predobjednavka?: boolean; zaznamy?: Zaznam[]; poznamka?: string; uvodPoznamky?: string; zakladniProdukt?: string; kategorieTt?: string; produkt?: string }) =>
  `${infraStitek(z.infrastruktura)}${z.predobjednavka ? `<br>${predobjStitek(z).trim()}` : ""}${webcalendar(z) ? `<br>${webcalStitek(z).trim()}` : ""}${migrace(z) ? `<br>${migraceStitek(z).trim()}` : ""}${zasuvkaUsed(z) ? `<br>${usedStitek(z).trim()}` : ""}${kombiStitek(z) ? `<br>${kombiStitek(z).trim()}` : ""}`;

/** Buňka ID v seznamech: O-ID (+ předobjednávka), pod tím malým písmem ID S7 obj. a u předobjednávky RFS */
const idBunka = (z: { idAktivity: string; idObjednavky: string; idS7: string; predobjednavka?: boolean; typAktivity: string; rfs?: Date | null }) =>
  `<a href="/zakazka/${encodeURIComponent(z.idAktivity)}">${esc(z.idObjednavky || z.idAktivity)}</a>${s7(z) ? `<br><small>${esc(s7(z))}</small>` : ""}${
    z.predobjednavka && z.rfs ? `<br><small>RFS ${esc(den(z.rfs))}</small>` : ""
  }`;

/** Priority P1–P0 v UI: vypnuté do odvolání (Nastavení plánování → pouzivatPriority); nastavuje server při každém požadavku */
let prioritySvisible = false;
export function nastavZobrazeniPriorit(zap: boolean) {
  prioritySvisible = zap;
}
const prio = (p: string) => (prioritySvisible ? `<span class="prio ${esc(p)}">${esc(p)}</span>` : "");
const prioTh = () => (prioritySvisible ? "<th>Priorita</th>" : "");
const prioTd = (p: string) => (prioritySvisible ? `<td>${prio(p)}</td>` : "");

/** Vytížení technika v den: proužek slotů podle času (zelená = volno, šedá = obsazeno) a % obsazení */
export function barVytizeni(v: VytizeniDne, zvyraznit?: string): string {
  if (!v.dilky.length) return `<div class="vytizeni"><span class="muted">bez slotů</span></div>`;
  const POPIS = { volno: "volno", obsazeno: "obsazeno", blok: "blokováno", vyhrazeno: "VOLNY sz – vyhrazeno" } as const;
  const dilky = v.dilky
    .map((d) => `<i class="d-${d.stav}${d.id === zvyraznit ? " d-navrh" : ""}" title="${esc(`${fmtTime(d.od)}–${fmtTime(d.do)} ${POPIS[d.stav]}${d.id === zvyraznit ? " · navržený slot" : ""}`)}"></i>`)
    .join("");
  const pct = v.procento === null ? "" : `<b>${v.procento} %</b> obsazeno · ${v.obsazenych}/${v.obsazenych + v.volnych}`;
  return `<div class="vytizeni"><span class="pruh">${dilky}</span><small>${pct}</small></div>`;
}

export const infraStitek = (i: string) => `<span class="infra i-${esc(/^(TMCZ|CETIN|VDF)$/.test(i) ? i : "jin")}" title="P17: Vlastník sítě">${esc(i || "?")}</span>`;

/** Štítek „zdroj: …“ u nadpisu – odkud informace v kartě pochází (MWF, notifikační PDF, Google Kalendář, …) */
export const zdr = (zdroj: string) => `<span class="zdr" title="Zdroj informace">zdroj: ${esc(zdroj)}</span>`;
export const ZDROJ = {
  mwf: "MWF export",
  poznamka: "MWF export",
  pdf: "notifikační PDF (MWF)",
  gcal: "Google Kalendář tmcz01",
  gmail: "Gmail tmcz01",
  chat: "Google Chat",
  disk: "Google Disk",
  appkoo: "výpočet AppKoo",
} as const;

export function stranka(titulek: string, uzivatel: string, stav: StavImportu, telo: string, o: { zalozka?: Zalozka; dotaz?: string; fokus?: boolean } = {}): string {
  const zal = o.zalozka ?? "zakazka";
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8">${HLAVA_MOBIL}
<title>${esc(titulek)} – AppKoo</title>${STYL}</head><body>
<a class="skip" href="#obsah">Přeskočit na obsah</a>
<header><div class="lista">
<div class="vlevo"><a class="logo" href="/">AppKoo</a><nav class="zalozky"><a href="/" class="${zal === "zakazka" ? "on" : ""}">Plánovat zakázku</a><!--doplnit:${zal === "technik" ? "on" : zal === "nesoulady" ? "ns" : "off"}--><!--mujden:${zal === "mujden" ? "on" : "off"}--></nav></div>
<div class="stred">${cerstvost(stav)}</div>
<div class="vpravo"><nav class="tema" aria-label="Vzhled"><a class="t-light" href="/tema?t=light" title="Světlý">☀ Světlý</a><a class="t-auto" href="/tema?t=auto" title="Podle systému">Auto</a><a class="t-dark" href="/tema?t=dark" title="Tmavý">☾ Tmavý</a></nav>
<div class="kdo">${esc(uzivatel)}<!--role--></div><!--konfigurace:${zal === "konfigurace" ? "on" : "off"}--></div></div>
<form class="hledani" action="/" method="get"><span class="pole-hledani"><input type="search" name="q" value="${esc(o.dotaz ?? "")}" placeholder="O-ID, S7, telefon, příjmení nebo adresa zakázky" aria-label="Najít zakázku" autocomplete="off"${o.fokus ? " autofocus" : ""}>${
    o.dotaz
      ? `<a class="zrusit" href="/" title="Zrušit hledání" aria-label="Zrušit hledání">×</a>`
      : `<button type="reset" class="zrusit" title="Vymazat" aria-label="Vymazat hledání">×</button>`
  }</span><button>Najít<span class="jen-siroke"> a plánovat</span></button></form></header>
<main id="obsah" tabindex="-1">${/<h1[\s>]/.test(telo) ? "" : `<h1 class="vh">${esc(titulek)}</h1>`}${telo}</main></body></html>`;
}

export function strankaUvod(stav: StavImportu, uzivatel: string): string {
  const telo = `<div class="uvod"><h1>Plánovat zakázku</h1>
<p>Zadejte nahoře O-ID zakázky (nebo S7, telefon, příjmení). Nahoře uvidíte detail zakázky se všemi podklady – MWF, e-mail, kalendáře, chat –
a dole nabídku, kam ji ideálně naplánovat.</p>
<p>Chcete naopak doplnit volný čas technika? Přepněte na <a href="/technik">Doplnit technika</a>.</p></div>`;
  // úvod: kurzor rovnou ve vyhledávání – stačí začít psát O-ID
  return stranka("Plánovat zakázku", uzivatel, stav, telo, { fokus: true });
}

export function strankaVysledku(
  dotaz: string,
  polozky: { z: PolozkaFronty["z"]; priorita: Priorita; uzavreno?: Date | null }[],
  zdroje: VysledekZdroje[] | null,
  stav: StavImportu,
  uzivatel: string,
  casti?: Casti,
  strankovani?: { celkem: number; strana: number; stran: number; naStranku: number },
): string {
  const radky = polozky.map(
    ({ z, priorita, uzavreno }) => `<tr${uzavreno ? ` class="muted"` : ""}><td class="oid">${idBunka(z)}</td>
<td>${p17Bunka(z)}</td><td>${esc(z.zakaznik)}<br><small>${esc(adresaZakazky(z))}</small>${mc(adresaZakazky(z), casti)}</td>
<td>${esc(z.typAktivity)}</td><td>${uzavreno ? `<b>uzavřená</b> ${esc(dt(uzavreno))}<br>` : ""}${esc(z.stavMwf)}${z.termin ? `<br><small>termín ${esc(dt(z.termin.od))}</small>` : ""}</td>${prioTd(priorita)}</tr>`,
  );
  const sp = strankovani ?? { celkem: polozky.length, strana: 1, stran: 1, naStranku: polozky.length || 1 };
  const od = sp.celkem ? (sp.strana - 1) * sp.naStranku + 1 : 0;
  const doN = Math.min(sp.celkem, sp.strana * sp.naStranku);
  const pocet = sp.stran > 1 ? `${od}–${doN} z ${sp.celkem} zakázek` : `${sp.celkem} zakázek`;
  const telo = `<h1>Hledání „${esc(dotaz)}“ <small>${pocet}</small>${zdr(ZDROJ.mwf)}</h1>
<div class="tbl"><table><thead><tr><th>ID obj. v ext. systému / ID S7 obj.</th><th>P17: Vlastník sítě</th><th>Zákazník / Adresa</th><th>Typ aktivity</th><th>Stav</th>${prioTh()}</tr></thead>
<tbody>${radky.join("") || `<tr><td colspan="6" class="muted">V zakázkách MWF (otevřených i uzavřených) nic. Zkuste celé O-ID (O-8553361721), S7, telefon nebo příjmení.</td></tr>`}</tbody></table></div>
${strankovaniNav(dotaz, sp.strana, sp.stran)}
${sekceZdroju(zdroje)}`;
  return stranka("Hledání", uzivatel, stav, telo, { dotaz });
}

/** Stránkování výsledků: ‹ Předchozí · 1 2 … 5 · Další › (čísla kolem aktuální strany, první a poslední vždy) */
export function strankovaniNav(dotaz: string, strana: number, stran: number): string {
  if (stran <= 1) return "";
  const odkaz = (n: number) => `/?q=${encodeURIComponent(dotaz)}${n > 1 ? `&strana=${n}` : ""}`;
  const cisla: (number | null)[] = [];
  for (let n = 1; n <= stran; n++) {
    if (n === 1 || n === stran || Math.abs(n - strana) <= 2) cisla.push(n);
    else if (cisla.at(-1) !== null) cisla.push(null);
  }
  return `<nav class="strankovani" aria-label="Stránky výsledků">${
    strana > 1 ? `<a href="${odkaz(strana - 1)}">‹ Předchozí</a>` : `<span class="muted">‹ Předchozí</span>`
  }${cisla.map((n) => (n === null ? `<span class="muted">…</span>` : n === strana ? `<b aria-current="page">${n}</b>` : `<a href="${odkaz(n)}">${n}</a>`)).join("")}${
    strana < stran ? `<a href="${odkaz(strana + 1)}">Další ›</a>` : `<span class="muted">Další ›</span>`
  }</nav>`;
}

/** „Inštalačný predpis k“ – u kombinované objednávky zvlášť za FTTH (nadřazená služba, první) a za IPTV (její část) */
function predpisyNotifikace(n: NonNullable<Detail["notifikace"]>): string {
  const seznam = (p: string[]) => (p.length ? `<ul class="predpis">${p.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : `<span class="muted">v PDF chybí</span>`);
  const oddily = n.oddily ?? [];
  if (oddily.length < 2) return `<h3>Inštalačný predpis k</h3>\n${seznam(n.predpis)}`;
  const poradi = [...oddily].sort((a, b) => (a.sluzba === "FTTH" ? 0 : 1) - (b.sluzba === "FTTH" ? 0 : 1));
  return poradi.map((o) => `<h3>Inštalačný predpis k – ${esc(o.sluzba)}${o.sluzba !== "FTTH" ? " <small class=\"muted\">(část kombinované objednávky)</small>" : ""} <small class="muted">prac. požadavek ${esc(o.pozadavek)}</small></h3>
${o.tv ? `<p>IPTV účet <b>${esc(o.tv.ucet)}</b>${o.tv.balicek ? `, balíček <b>${esc(o.tv.balicek)}</b>` : ""} <span class="muted">(heslo je v PDF)</span></p>` : ""}${seznam(o.predpis)}`).join("\n");
}

/** Řádky Zoznamu KZ sečtené podle typu: „2× AP – Access Point (Mesh) · Sercomm RP562BDT · přiveze technik“ */
function zarizeniNotifikace(z: NonNullable<Detail["notifikace"]>["zariadenia"]): string {
  if (!z) return `<span class="muted">přečte se při příštím běhu importu</span>`;
  if (!z.length) return `<span class="muted">v PDF nenalezeno</span>`;
  const skupiny = new Map<string, { n: number; x: (typeof z)[number] }>();
  for (const x of z) {
    const k = [x.aktivita, x.typ, x.subtyp, x.model, x.doruceni].join("|");
    const g = skupiny.get(k);
    if (g) g.n++;
    else skupiny.set(k, { n: 1, x });
  }
  return `<ul class="predpis">${[...skupiny.values()].map(({ n, x }) => `<li>${n > 1 ? `<b>${n}×</b> ` : ""}${x.druh === "mesh" || x.druh === "stb" ? `<b>${esc(x.typ)}</b>` : esc(x.typ)}${x.subtyp ? ` (${esc(x.subtyp)})` : ""}${x.model ? ` · ${esc(x.model)}` : ""}${x.aktivita && !/^add$/i.test(x.aktivita) ? ` · ${esc(x.aktivita)}` : ""}${x.doruceni ? ` · ${privezeTechnik(x.doruceni) ? "přiveze technik" : `doručení: ${esc(x.doruceni)}`}` : ""}</li>`).join("")}</ul>`;
}

/**
 * Tytéž údaje jako karta Notifikační PDF, jen jako prostý text – předvyplní „Instalační předpis“ ve formuláři zápisu
 * (a odtud jde do popisu události v kalendáři). Heslo k IPTV účtu se nepřenáší, zůstává jen v PDF.
 */
export function textNotifikace(n: NonNullable<Detail["notifikace"]>): string {
  const casti: string[] = [];
  if (n.priebeh?.length) {
    const v = kVytvoreni(n.priebeh);
    casti.push(`Priebeh optický – akce technika:\n${v.length ? v.map(radekPriebehu).join("\n") : `vše Ponechať (${n.priebeh.length} linek, žádná akce NEW / Vytvoriť)`}`);
  }
  const oddily = n.oddily ?? [];
  if (oddily.length < 2) {
    if (n.predpis.length) casti.push(`Inštalačný predpis k:\n${n.predpis.join("\n")}`);
  } else {
    for (const o of [...oddily].sort((a, b) => (a.sluzba === "FTTH" ? 0 : 1) - (b.sluzba === "FTTH" ? 0 : 1))) {
      const tv = o.tv ? `IPTV účet ${o.tv.ucet}${o.tv.balicek ? `, balíček ${o.tv.balicek}` : ""} (heslo je v PDF)\n` : "";
      casti.push(`Inštalačný predpis k – ${o.sluzba}${o.sluzba !== "FTTH" ? " (část kombinované objednávky)" : ""}, prac. požadavek ${o.pozadavek}:\n${tv}${o.predpis.length ? o.predpis.join("\n") : "v PDF chybí"}`);
    }
  }
  const kz: string[] = [];
  if (n.zariadenia?.length) {
    const skupiny = new Map<string, { n: number; x: NonNullable<typeof n.zariadenia>[number] }>();
    for (const x of n.zariadenia) {
      const k = [x.aktivita, x.typ, x.subtyp, x.model, x.doruceni].join("|");
      const g = skupiny.get(k);
      if (g) g.n++;
      else skupiny.set(k, { n: 1, x });
    }
    for (const { n: pocet, x } of skupiny.values())
      kz.push(`${pocet > 1 ? `${pocet}× ` : ""}${x.typ}${x.subtyp ? ` (${x.subtyp})` : ""}${x.model ? ` · ${x.model}` : ""}${x.aktivita && !/^add$/i.test(x.aktivita) ? ` · ${x.aktivita}` : ""}${x.doruceni ? ` · ${privezeTechnik(x.doruceni) ? "přiveze technik" : `doručení: ${x.doruceni}`}` : ""}`);
  }
  if (n.cpeMode) kz.push(`CPE Mode: ${n.cpeMode}`);
  if (!n.zariadenia?.length && n.zoznam) kz.push(`Zoznam kompatibilných zariadení: ${n.zoznam}`);
  if (kz.length) casti.push(`Zoznam KZ:\n${kz.join("\n")}`);
  return casti.join("\n\n");
}

/** Výpis z notifikačního PDF z MWF: „Inštalačný predpis k“ celý, ze „Zoznam KZ“ jen CPE Mode a kompatibilní zařízení */
export function sekceNotifikace(n: Detail["notifikace"]): string {
  const odkaz = n ? `<a href="https://drive.google.com/file/d/${encodeURIComponent(n.souborId)}/view" target="_blank" rel="noopener">PDF</a>` : "";
  const radek = (k: string, v: string) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
  const priebeh = () => {
    if (!n!.priebeh) return `<span class="muted">tabulka se přečte při příštím běhu importu</span>`;
    if (!n!.priebeh.length) return `<span class="muted">tabulka v PDF nenalezena</span>`;
    const v = kVytvoreni(n!.priebeh);
    if (!v.length) return `<span class="muted">vše Ponechať (${n!.priebeh.length} linek, žádná akce NEW / Vytvoriť)</span>`;
    return `<ul class="predpis">${v.map((r) => `<li>${esc(radekPriebehu(r))}</li>`).join("")}</ul>`;
  };
  // pořadí oddílů jako v PDF: Priebeh optický → Inštalačný predpis → Zoznam KZ
  const telo = !n
    ? `<span class="muted">Notifikační PDF k této aktivitě zatím nedorazilo.</span>`
    : `<h3>Priebeh optický – akce technika <small class="muted">Názov linky / A uzol / Akcia na linke / Z akcia / Typ linky</small></h3>
${priebeh()}
${predpisyNotifikace(n)}
<h3>Zoznam KZ</h3>
<dl>${radek("Zařízení", zarizeniNotifikace(n.zariadenia))}${radek("CPE Mode", esc(n.cpeMode ?? "") || `<span class="muted">neuvedeno</span>`)}${n.zariadenia?.length ? "" : radek("Zoznam kompatibilných zariadení", esc(n.zoznam ?? "") || `<span class="muted">neuvedeno</span>`)}</dl>`;
  return `<div class="card kompakt notif"><h2 class="s-ikonou"><span class="i-drive">${IKONA.drive}</span>Notifikační PDF${zdr(ZDROJ.pdf)}${n ? ` <small class="muted">${esc(n.nazev)} · ${esc(fmtDate(n.vznik))} · ${odkaz}</small>` : ""}</h2><div class="posun">${telo}</div></div>`;
}

/** Instalovali jsme v lokalitě: null nalezy = adresa bez ulice a čísla popisného */
export interface Lokalita {
  nalezy: NalezLokality[] | null;
  chyba?: string;
}

export interface PlanovaniZakazky {
  lokalita?: Lokalita | null;
  /** přílohy zpráv → složka zakázky (kdo smí, co už je uložené) */
  prilohy?: UkladaniPriloh;
  /** hlášení po uložení příloh („3 soubory uloženy do složky“) */
  zprava?: string | null;
  /** kombinovaná objednávka: tlačítko „propsat do kalendáře“ (kdo smí) a výsledek po propsání */
  kombinace?: { smiPropsat: boolean; vysledek?: string | null; vKalendari?: boolean | null };
  /** městské části adres na stránce */
  casti?: Casti;
  /** „jiné termíny“: hledá se od tohoto dne (YYYY-MM-DD) */
  odData?: string;
  brany: Brany;
  nabidka: Nabidka | null;
  zapis: { zapnuty: boolean; smiTechnik: (t: string) => boolean };
  /** plánovač není zapnutý (chybí kalendáře) */
  nedostupne?: boolean;
  /** role technik: jen detail se zdroji, bez „Kam naplánovat“ */
  jenNahled?: boolean;
  /** IRU lokalita z číselníku (město zakázky má nestandardní postup) */
  iru?: IruLokalita | null;
  /** složka zakázky na Disku: založená (zaznam), nebo tlačítko Založit složku */
  slozka?: { zaznam: SlozkaZakazky | null; zapnuto: boolean; smiZalozit: boolean };
  /** zakázka z webcalendar: termín si vybral zákazník; vKalendari = našla se událost u technika */
  webcal?: (Webcalendar & { vKalendari: { technik: string; od: Date; do: Date } | null }) | null;
  /** režim „Přeplánovat zakázku“ */
  preplanovat?: boolean;
  /** termín zatím není v kalendáři → zapsat jako nový (pp=1) */
  doplnit?: boolean;
  /** přeplánování: původní událost, která se po zápisu vrátí na VOLNY */
  presun?: { kalendar: string; eventId: string; technik: string; od: Date; do: Date } | null;
}

/** Zakázka: nahoře detail se všemi podklady, dole kam ji naplánovat */
export function strankaZakazky(d: Detail, stav: StavImportu, uzivatel: string, now: Date, zdroje: VysledekZdroje[] | null, plan: PlanovaniZakazky): string {
  const z = d.z;
  const pokusy = pokusyZakazky(z);
  const radek = (k: string, v: string) => (v ? `<dt>${esc(k)}</dt><dd>${v}</dd>` : "");
  /** poslední řádek karty, lehce oddělený od předchozích (složka zakázky) */
  const radekOddeleny = (k: string, v: string) => (v ? `<dt class="oddel">${esc(k)}</dt><dd class="oddel">${v}</dd>` : "");

  const zaznamy = [...z.zaznamy]
    .reverse()
    .map(
      (x) => `<div class="zaznam${x.vegacom ? " veg" : ""}"><div class="hl"><b>${esc(x.typ)}</b> · ${esc(dt(x.at))} · ${esc(x.autor)}${
        x.kody.length ? ` · ${esc(x.kody.join(", "))}` : ""
      }</div>${esc(x.text)}</div>`,
    )
    .join("");

  // SLA jako konkrétní čas: čas exportu + „Do splnění“ z MWF
  const sla = z.doSplneniMin !== null && stav.posledniExport ? new Date(stav.posledniExport.getTime() + z.doSplneniMin * 60_000) : null;
  const slaText = (() => {
    if (!sla) return "";
    const h = Math.round((sla.getTime() - now.getTime()) / 3_600_000);
    const kdy = `${denTydne(sla)} ${dt(sla)}`;
    return h < 0
      ? `<b class="c-cerv">${esc(kdy)} · po SLA ${esc(String(-h))} h</b>`
      : `<b class="${h <= 24 ? "c-oranz" : ""}">${esc(kdy)}</b> · zbývá ${esc(h >= 48 ? `${Math.round(h / 24)} dní` : `${h} h`)}`;
  })();

  const adresa = [z.adresa, bezRovna(z.psc)].filter(Boolean).join(", ");
  // Záfuk: místo bodu adresy trasa chůzí ZB → adresa zákazníka (stejné dva body jako u orientační vzdálenosti záfuku)
  const q = (t: string) => esc(encodeURIComponent(t));
  const zf = d.zafuk ?? null;
  const mapa = adresa
    ? `<div class="card"><h2>${zf ? "Adresa a mapa – trasa záfuku" : "Adresa a mapa"}${zdr(zf ? "MWF export · notifikační PDF (MWF) · Google Mapy" : "MWF export · Google Mapy")}</h2><div>${esc(adresa)}${mc(adresa, plan.casti)}</div>
${zf ? `<div class="trasa-zafuk"><b>A</b> ZB ${esc(zf.kod)}: ${esc(zf.adresa)} → <b>B</b> adresa zákazníka${zf.metry != null ? ` · <b>cca ${zf.metry} m</b> ${zf.zpusob === "chuze" ? "chůzí" : "(odhad vzdušnou čarou × 1,3)"}` : ""}</div>
<iframe class="mapa trasa-mapa" title="Trasa záfuku: ZB → adresa zákazníka" loading="lazy" referrerpolicy="no-referrer" src="https://www.google.com/maps?saddr=${q(zf.adresa)}&amp;daddr=${q(adresa)}&amp;dirflg=w&amp;output=embed"></iframe>
<div><a href="https://www.google.com/maps/dir/?api=1&amp;origin=${q(zf.adresa)}&amp;destination=${q(adresa)}&amp;travelmode=walking" target="_blank" rel="noopener">Trasa v Google Mapách</a> · <a href="https://www.google.com/maps/search/?api=1&amp;query=${q(adresa)}" target="_blank" rel="noopener">Adresa v Google Mapách</a> · <a href="https://mapy.cz/zakladni?q=${q(adresa)}" target="_blank" rel="noopener">Mapy.cz</a></div></div>`
      : `<iframe class="mapa" title="Mapa" loading="lazy" referrerpolicy="no-referrer" src="https://www.google.com/maps?q=${q(adresa)}&amp;z=15&amp;output=embed"></iframe>
<div><a href="https://www.google.com/maps/search/?api=1&amp;query=${q(adresa)}" target="_blank" rel="noopener">Google Mapy</a> · <a href="https://mapy.cz/zakladni?q=${q(adresa)}" target="_blank" rel="noopener">Mapy.cz</a></div></div>`}`
    : "";

  const POSLEDNI = 5;
  const radkyHistorie = (rows: typeof d.historie) =>
    rows
      .map(
        (h) => `<tr><td class="nowrap">${esc(dt(h.export_at))}</td><td>${esc(h.stav_mwf)}</td><td>${esc(h.parkovani ?? "")}</td><td>${esc(h.vysledek ?? "")}</td><td>${esc(dt(h.termin_od))}</td><td>${esc(h.technik ?? "")}</td></tr>`,
      )
      .join("");
  const hlavicka = `<thead><tr><th>Export</th><th>Stav</th><th>Důvod parkování</th><th>Výsledek dojednávání</th><th>Dohodnutý termín</th><th>Pracovní zdroj</th></tr></thead>`;
  const historieHtml = d.historie.length
    ? `<table class="male">${hlavicka}<tbody>${radkyHistorie(d.historie.slice(0, POSLEDNI))}</tbody></table>${
        d.historie.length > POSLEDNI
          ? `<details><summary class="muted">všech ${d.historie.length} změn</summary><table class="male">${hlavicka}<tbody>${radkyHistorie(d.historie.slice(POSLEDNI))}</tbody></table></details>`
          : ""
      }`
    : `<span class="muted">bez historie</span>`;

  const telo = `<h1>${esc(z.idObjednavky || z.idAktivity)} ${infraStitek(z.infrastruktura)}${kombiStitek(z, d.notifikace, { idAktivity: z.idAktivity, kal: plan.kombinace })}${predobjStitek(z)}${webcalStitek(z)}${migraceStitek(z)}${usedStitek(z)}${predRfsStitek(instalacePredRfs(z, now))} ${prio(d.priorita)} <small>${esc(z.zakaznik)}${s7(z) ? ` · ID S7 obj. ${esc(s7(z))}` : ""} · ID aktivity ${esc(z.idAktivity)}</small>${plan.jenNahled ? "" : `<a class="skok" href="#planovani">Naplánovat ↓</a>`}</h1>
${z.predobjednavka ? `<div class="warn predobj-pruh"><b>Předobjednávka</b> (${esc(z.typAktivity)}) – instalace před datem RFS není možná, termíny se nabízejí až ode dne po RFS; realizace až po změně na standardní zakázku v MWF${z.rfs ? ` (RFS ${esc(den(z.rfs))})` : ""}.</div>` : ""}
${plan.webcal ? pruhWebcal(plan.webcal, z.idAktivity, !!plan.jenNahled) : ""}
${(() => { const m = migrace(z); return m ? pruhMigrace(m, now) : ""; })()}
${(() => { const u = zasuvkaUsed(z); return u ? pruhUsed(u) : ""; })()}
${(() => { const p = instalacePredRfs(z, now); return p ? pruhPredRfs(p, false) : ""; })()}
${d.uzavreno ? `<div class="warn">Zakázka už v exportu MWF není (uzavřená ${esc(dt(d.uzavreno))}).</div>` : ""}
${plan.zprava ? `<div class="ok">${esc(plan.zprava)}</div>` : ""}
<div class="grid">
<div class="card"><h2>Zákazník${zdr(ZDROJ.mwf)}</h2><dl>
${radek("Zákazník", esc(z.zakaznik))}
${radek("Kontakt", z.telefony.map((t) => `<a href="tel:${esc(t.replace(/\s/g, ""))}">${esc(t)}</a>`).join(", "))}
${radek("Adresa / PSČ", esc(adresa) + mc(adresa, plan.casti))}
${radek("Subregion", esc(z.subregion))}
${radek("Produkt", esc(z.produkt))}
</dl></div>
<div class="card"><h2>Zakázka${zdr(ZDROJ.mwf)}</h2><dl>
${radek("Stav MWF", esc(z.stavMwf))}
${radek("Pracovní zdroj", esc(z.technik))}
${radek("Čas postoupení dod.", esc(dt(z.prideleno)))}
${radek("Výsledek dojednávání", esc(z.vysledek ?? ""))}
${radek("Do splnění", slaText)}
${radek("Dohodnutý termín", esc(z.termin ? `${dt(z.termin.od)} – ${fmtTime(z.termin.do)}` : ""))}
${radek("Důvod parkování", esc([z.parkovani, z.parkovaniSkupina, z.parkovaniNestandardni && `nestandardní: ${z.parkovaniNestandardni}`].filter(Boolean).join(" · ")))}
${radek("P17: Vlastník sítě", infraStitek(z.infrastruktura))}
${plan.iru ? radek("IRU lokalita", `<span class="iru"><small class="muted">číselník AppKoo ·</small> <b>${esc(plan.iru.mesto)}</b> – ${esc(plan.iru.popis)}${plan.iru.odkaz && /^https?:\/\//.test(plan.iru.odkaz) ? ` · <a href="${esc(plan.iru.odkaz)}" target="_blank" rel="noopener">dokument</a>` : ""}</span>`) : ""}
${radek("Typ aktivity", `${esc(z.typAktivity)}${predobjStitek(z)}`)}
${d.zafuk ? radek("ZB", `${esc(d.zafuk.adresa)}<span class="pod">ZB ${esc(d.zafuk.kod)}, z notifikačního PDF</span>`) : ""}
${d.zafuk ? radek("Vzdálenost záfuku", d.zafuk.metry === null ? `<span class="muted">nepodařilo se spočítat</span>` : `<b>cca ${d.zafuk.metry} m</b><span class="pod">${d.zafuk.zpusob === "chuze" ? "orientačně, chůzí ze ZB na adresu instalace (Google)" : "orientačně, odhad vzdušnou čarou × 1,3"}</span>`) : /zafuk/i.test(z.typAktivity) ? radek("ZB", `<span class="muted">v notifikačním PDF není</span>`) : ""}
${radek("P3: Typ balíčku", esc(z.balik) || `<span class="muted">neuvedeno</span>`)}
${radek("P8: Základní produkt", esc(z.zakladniProdukt) || `<span class="muted">neuvedeno</span>`)}
${z.kategorieTt ? radek("P9: Kategorie TT", `<small>${esc(z.kategorieTt)}</small>`) : ""}
${prioritySvisible ? radek("Priorita", `${prio(d.priorita)} ${esc(d.duvod)}`) : ""}
${radek("Preferované datum", esc(den(z.preferovanyDatum)))}
${radek("Datum RFS", esc(den(z.rfs)))}
${plan.slozka?.zapnuto ? radekOddeleny("Složka zakázky (Disk)", plan.slozka.zaznam
    ? `<a href="${esc(plan.slozka.zaznam.odkaz)}" target="_blank" rel="noopener">otevřít složku na Disku</a> <small class="muted">${esc(plan.slozka.zaznam.cesta)}${plan.prilohy?.ulozene.size ? ` · ${plan.prilohy.ulozene.size} ${plan.prilohy.ulozene.size === 1 ? "soubor" : plan.prilohy.ulozene.size < 5 ? "soubory" : "souborů"} z AppKoo` : ""}</small>`
    : plan.slozka.smiZalozit
      ? `<form method="post" action="/zakazka/${encodeURIComponent(z.idAktivity)}/slozka" class="inline"><button class="btn maly">Založit složku</button> <small class="muted">${esc(`${slozkaTyden(z.termin?.od ?? new Date())} / APPKOO / ${nazevSlozkyZakazky(z.idObjednavkyZaklad)}`)}</small></form>`
      : `<span class="muted">složka zatím není založená</span>`) : ""}
${radek("Marné výjezdy", z.pocetMv ? esc(String(z.pocetMv)) : "")}
</dl></div>
${mapa}
</div>
${d.souvisejici.length ? `<div class="card" style="margin-top:12px"><h2>Další aktivity zakázky <small class="muted">stejné ID obj. v ext. systému</small>${zdr(ZDROJ.mwf)}</h2>${d.souvisejici
    .map((s) => `<div>ID aktivity <a href="/zakazka/${encodeURIComponent(s.id_aktivity)}">${esc(s.id_aktivity)}</a> · ${esc(s.typ_aktivity)} · ${esc(s.stav_mwf)}${s.uzavreno ? " · uzavřeno" : ""}</div>`)
    .join("")}</div>` : ""}
<div class="card scroll" style="margin-top:12px"><h2>Poznámka MWF <small class="muted">nejnovější nahoře</small>${zdr(ZDROJ.poznamka)}</h2>${zaznamy || `<span class="muted">bez záznamů</span>`}${z.uvodPoznamky ? `<div class="zaznam"><div class="hl"><b>Úvod poznámky</b></div>${esc(z.uvodPoznamky)}</div>` : ""}</div>
${sekceZdroju(zdroje, plan.prilohy, odkazMailPep(z))}
<div class="grid tretiny" style="margin-top:12px">
${sekceNotifikace(d.notifikace)}
<div class="card kompakt"><h2 class="s-ikonou"><span class="i-kalendar">${IKONA.kalendar}</span>Instalovali jsme v lokalitě${zdr(ZDROJ.gcal)}</h2><div class="posun">${sekceLokality(plan.lokalita)}</div></div>
<div class="sloupec">
<div class="card kompakt"><h2>Kontaktování${zdr("MWF export · vyhodnocení AppKoo")}</h2><div class="posun maly"><dl>
${radek("Stav kontaktování", esc(stavKontaktu(d, now)))}
${radek("Další kontakt", esc(denIso(d.dalsiKontakt)))}
${radek("Navolané dny", esc(`${d.plan.navolaneDny} (cíl ${d.plan.pokusuDenne} pokus/y denně)`))}
${radek("SMS", esc(`odesláno ${d.plan.sms.odeslano}${d.plan.sms.doporucena ? " · doporučena další" : ""}${d.plan.sms.nejdrive ? ` · nejdřív ${dt(d.plan.sms.nejdrive)}` : ""}`))}
${radek("Pokusy", esc(pokusy.map((p) => `${dt(p.at)} ${p.dovolano ? "dovoláno" : "nedovoláno"}${p.sms ? " + SMS" : ""}`).join("; ")))}
${radek("Upozornění", esc(d.plan.varovani.join("; ")))}
</dl></div></div>
<div class="card kompakt"><h2>Historie změn <small class="muted">mezi exporty</small>${zdr("MWF exporty")}</h2><div class="posun maly">${historieHtml}</div></div>
</div>
</div>
${plan.jenNahled ? "" : `<div class="konec-detailu"></div>
<section class="planovani" id="planovani"><h2>Kam naplánovat <small>${esc(z.idObjednavky || z.idAktivity)} · ${esc(z.zakaznik)}</small>${zdr(ZDROJ.gcal)}</h2>
${sekcePlanovani(d, plan)}</section>`}`;

  // Technik v terénu: zákazník, adresa, telefon, patro/byt, předpis – to vše má v události v kalendáři.
  // Tady jen to, co tam není: upozornění, poznámky MWF, Chat a e-mail s přílohami, akce z notifikačního PDF, lokalita.
  const teloTechnik = `<h1>${esc(z.idObjednavky || z.idAktivity)} ${infraStitek(z.infrastruktura)}${kombiStitek(z, d.notifikace)}${predobjStitek(z)}${migraceStitek(z)}${usedStitek(z)}${predRfsStitek(instalacePredRfs(z, now))} <small>${esc(z.zakaznik)}</small></h1>
${z.predobjednavka ? `<div class="warn predobj-pruh"><b>Předobjednávka</b> (${esc(z.typAktivity)}) – realizace až po změně na standardní zakázku v MWF${z.rfs ? ` (RFS ${esc(den(z.rfs))})` : ""}.</div>` : ""}
${(() => { const m = migrace(z); return m ? pruhMigrace(m, now) : ""; })()}
${(() => { const u = zasuvkaUsed(z); return u ? pruhUsed(u) : ""; })()}
${(() => { const p = instalacePredRfs(z, now); return p ? pruhPredRfs(p, true) : ""; })()}
${d.uzavreno ? `<div class="warn">Zakázka už v exportu MWF není (uzavřená ${esc(dt(d.uzavreno))}).</div>` : ""}
<div class="card"><h2>Zakázka${zdr(ZDROJ.mwf)}</h2><dl>
${radek("Stav MWF", esc(z.stavMwf))}
${radek("Dohodnutý termín", esc(z.termin ? `${dt(z.termin.od)} – ${fmtTime(z.termin.do)}` : ""))}
${radek("Důvod parkování", esc([z.parkovani, z.parkovaniSkupina, z.parkovaniNestandardni && `nestandardní: ${z.parkovaniNestandardni}`].filter(Boolean).join(" · ")))}
${plan.iru ? radek("IRU lokalita", `<span class="iru"><small class="muted">číselník AppKoo ·</small> <b>${esc(plan.iru.mesto)}</b> – ${esc(plan.iru.popis)}${plan.iru.odkaz && /^https?:\/\//.test(plan.iru.odkaz) ? ` · <a href="${esc(plan.iru.odkaz)}" target="_blank" rel="noopener">dokument</a>` : ""}</span>`) : ""}
${radek("Marné výjezdy", z.pocetMv ? esc(String(z.pocetMv)) : "")}
${plan.slozka?.zaznam ? radek("Složka zakázky (Disk)", `<a href="${esc(plan.slozka.zaznam.odkaz)}" target="_blank" rel="noopener">otevřít složku na Disku</a>`) : ""}
${d.souvisejici.length ? radek("Další aktivity", d.souvisejici.map((s) => `<a href="/zakazka/${encodeURIComponent(s.id_aktivity)}">${esc(s.id_aktivity)}</a> ${esc(s.typ_aktivity)}${s.uzavreno ? " (uzavřeno)" : ""}`).join("<br>")) : ""}
</dl></div>
<div class="card scroll" style="margin-top:12px"><h2>Poznámka MWF <small class="muted">nejnovější nahoře</small>${zdr(ZDROJ.poznamka)}</h2>${zaznamy || `<span class="muted">bez záznamů</span>`}${z.uvodPoznamky ? `<div class="zaznam"><div class="hl"><b>Úvod poznámky</b></div>${esc(z.uvodPoznamky)}</div>` : ""}</div>
${sekceZdroju(zdroje ? [...zdroje].sort((a, b) => PORADI_TECHNIK[a.zdroj] - PORADI_TECHNIK[b.zdroj]) : zdroje, plan.prilohy)}
<div class="grid" style="margin-top:12px">
${sekceNotifikace(d.notifikace)}
<div class="card kompakt"><h2 class="s-ikonou"><span class="i-kalendar">${IKONA.kalendar}</span>Instalovali jsme v lokalitě${zdr(ZDROJ.gcal)}</h2><div class="posun">${sekceLokality(plan.lokalita)}</div></div>
</div>`;

  return stranka(z.idObjednavky || z.idAktivity, uzivatel, stav, plan.jenNahled ? teloTechnik : telo, { dotaz: z.idObjednavky || z.idAktivity });
}

/** Technik v terénu čte nejdřív Chat (hlášení kolegů a koordinace), pak e-mail; kalendář má v telefonu */
const PORADI_TECHNIK: Record<Zdroj, number> = { chat: 0, email: 1, kalendar: 2 };

/** Ikony služeb Google Workspace (obecné, bez log): obálka = e-mail, kalendář, bublina = chat */
const svg = (cesta: string) =>
  `<svg class="ikona" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${cesta}</svg>`;
const IKONA: Record<Zdroj | "drive", string> = {
  drive: svg('<path d="M8 3h8l5 11-4 7H7l-4-7z"/><path d="M8 3l4 7h9M3 14h9l4-11M12 10l-5 11"/>'),
  email: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'),
  kalendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
};

const NAZEV_ZDROJE: Record<Zdroj, string> = { email: "E-mail", kalendar: "Události v kalendářích techniků", chat: "Chat" };
const ZDROJ_NALEZU: Record<Zdroj, string> = { email: ZDROJ.gmail, kalendar: ZDROJ.gcal, chat: ZDROJ.chat };

function nalez(n: Nalez, u?: UkladaniPriloh): string {
  return `<div class="zaznam${n.veVlakne ? " muted" : ""}"><div class="hl"><b>${odkazyOId(esc(n.titulek))}</b>${n.cas ? ` · ${esc(dt(n.cas))}` : ""}${
    n.kdo ? ` · ${esc(n.kdo)}` : ""
  }${n.kde && n.kde !== n.titulek ? ` · ${esc(n.kde)}` : ""}${n.veVlakne ? " · ve vlákně" : ""}${
    n.odkaz ? ` · <a href="${esc(n.odkaz)}" target="_blank" rel="noopener">otevřít</a>` : ""
  }</div><div class="plny">${odkazyOId(esc(n.text))}</div>${prilohyNalezu(n, u)}</div>`;
}

const velikost = (b: number | null) => (b == null ? "" : b < 1_000_000 ? ` (${Math.max(1, Math.round(b / 1000))} kB)` : ` (${(b / 1_000_000).toFixed(1)} MB)`);

/** Ukládání příloh do složky zakázky: kdo smí, co už na Disku je */
export interface UkladaniPriloh {
  idAktivity: string;
  /** klíč přílohy (klicPrilohy) → uložený soubor */
  ulozene: Map<string, UlozenySoubor>;
  smiUkladat: boolean;
}

/** Přílohy zprávy (fotky, PDF…): odkaz přes aplikaci, zaškrtnutí k uložení do složky zakázky, značka „na Disku“ */
function prilohyNalezu(n: Nalez, u?: UkladaniPriloh): string {
  if (!n.prilohy?.length) return "";
  const den = n.cas ? n.cas.toISOString().slice(0, 10) : null;
  return `<div class="prilohy">📎 ${n.prilohy
    .map((p) => {
      const kod = kodujVyber({ priloha: p, den, kdo: n.kdo ?? null });
      const t = `${esc(p.nazev)}${velikost(p.velikost)}`;
      // soubor z Disku se otevře přímo; nahraný soubor a e-mailová příloha přes aplikaci (odkaz z Chat API platí jen pro tmcz01)
      const href = p.ref.zdroj === "chat" && !p.ref.media && p.ref.driveId ? p.odkaz : `/priloha?p=${kod}`;
      const odkaz = href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${t}</a>` : t;
      const ulozeny = u?.ulozene.get(klicPrilohy(p.ref));
      const stav = ulozeny
        ? ` <a class="na-disku" href="${esc(odkazSouboru(ulozeny.driveId))}" target="_blank" rel="noopener" title="uložil ${esc(ulozeny.ulozil)} ${esc(dt(ulozeny.ulozeno))}">✓ na Disku</a>`
        : u?.smiUkladat
          ? `<input type="checkbox" name="p" value="${kod}" form="ulozit-prilohy" title="uložit do složky zakázky"> `
          : "";
      return `<span class="priloha${jeObrazek(p) ? " obr" : ""}">${ulozeny || !u?.smiUkladat ? "" : stav}${odkaz}${ulozeny ? stav : ""}</span>`;
    })
    .join(" · ")}</div>`;
}

/** O-ID v textu (e-mail, kalendář, chat) jako odkaz na plánování zakázky */
const odkazyOId = (html: string) => html.replace(/O-\d{8,}/g, (o) => `<a href="/?q=${o}">${o}</a>`);

const PEP_KOMU = "pep@t-mobile.cz";
const PEP_KOPIE = ["koordinace@ictmount.com", "tmcz-vgc3200@vegacom.cz"];
/** Gmail odmítne příliš dlouhou adresu – tělo e-mailu se drží pod touto délkou (po zakódování do URL) */
const PEP_MAX_URL = 7000;

/**
 * Odkaz „poslat e-mail PEP“: otevře nový e-mail v Gmailu (adresát PEP, kopie koordinace + Vegacom) s šablonou –
 * pět prázdných řádků pro text koordinátorky a pod nimi kompletní poznámka z MWF. Předmět: O-ID · S7 – zákazník, adresa.
 */
export function odkazMailPep(z: Pick<Zakazka, "idObjednavkyZaklad" | "idAktivity" | "idS7" | "zakaznik" | "adresa" | "poznamka">): string {
  const oid = z.idObjednavkyZaklad || z.idAktivity;
  const s7 = z.idS7.replace(/^=+/, "").trim();
  const predmet = [[oid, s7 ? `S7 ${s7}` : ""].filter(Boolean).join(" · "), [z.zakaznik, z.adresa].filter(Boolean).join(", ")].filter(Boolean).join(" – ");
  const hlava = `${"\n".repeat(5)}\nPoznámky z MWF (${oid}):\n`;
  const pozn = z.poznamka.replace(/\r\n?/g, "\n").trim() || "(bez poznámek)";
  const zaklad = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(PEP_KOMU)}&cc=${encodeURIComponent(PEP_KOPIE.join(","))}&su=${encodeURIComponent(predmet)}&body=`;
  const konec = "\n… (zkráceno – zbytek poznámek zkopírujte z AppKoo / MWF)";
  let telo = hlava + pozn;
  if (encodeURIComponent(telo).length > PEP_MAX_URL) {
    let n = pozn.length;
    while (n > 0 && encodeURIComponent(hlava + pozn.slice(0, n) + konec).length > PEP_MAX_URL) n -= Math.max(1, Math.ceil(n / 20));
    telo = hlava + pozn.slice(0, n) + konec;
  }
  return zaklad + encodeURIComponent(telo);
}

/** Nálezy z e-mailu, kalendářů a chatu – každý zdroj vlastní karta, chyba zdroje nezablokuje ostatní; pep = odkaz tlačítka „poslat e-mail PEP“ */
export function sekceZdroju(zdroje: VysledekZdroje[] | null, u?: UkladaniPriloh, pep?: string): string {
  if (!zdroje) return `<div class="card" style="margin-top:12px"><h2>E-mail, kalendáře, Chat</h2><span class="muted">Hledání v e-mailu, kalendářích a chatu zatím není zapnuté (chybí delegace účtu tmcz01).</span></div>`;
  const kUlozeni = !!u?.smiUkladat && zdroje.some((v) => v.nalezy.slice(0, 30).some((n) => n.prilohy?.some((p) => !u.ulozene.has(klicPrilohy(p.ref)))));
  return `<div class="grid" style="margin-top:12px">${zdroje
    .map((v) => {
      const obsah = v.chyba
        ? `<div class="err">Zdroj nedostupný: ${esc(v.chyba)}</div>`
        : v.nalezy.length
          ? v.nalezy.slice(0, 30).map((n) => nalez(n, u)).join("") + (v.nalezy.length > 30 ? `<p class="muted">… a dalších ${v.nalezy.length - 30}</p>` : "")
          : `<span class="muted">nic nenalezeno</span>`;
      // dlouhý seznam (hlavně e-mail) se neroztahuje přes celou stránku – roluje uvnitř karty
      return `<div class="card kompakt"><h2 class="s-ikonou"><span class="i-${v.zdroj}">${IKONA[v.zdroj]}</span>${esc(NAZEV_ZDROJE[v.zdroj])}${v.nalezy.length ? ` <small class="muted">${v.nalezy.length}</small>` : ""}${zdr(ZDROJ_NALEZU[v.zdroj])}${v.zdroj === "email" && pep ? `<a class="btn maly pep" href="${esc(pep)}" target="_blank" rel="noopener" title="Nový e-mail v Gmailu: PEP, v kopii koordinace a Vegacom, v těle poznámky z MWF">Poslat e-mail na PEP</a>` : ""}</h2><div class="posun zdroj">${obsah}</div></div>`;
    })
    .join("")}</div>${
    kUlozeni
      ? `<form id="ulozit-prilohy" method="post" action="/zakazka/${encodeURIComponent(u!.idAktivity)}/prilohy" class="ulozit-prilohy"><button class="btn maly">Uložit zaškrtnuté přílohy do složky zakázky</button> <small class="muted">složka se založí, pokud ještě není; už uložené soubory mají značku ✓ na Disku</small></form>`
      : ""
  }`;
}

export function strankaChyby(kod: number, zprava: string): string {
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8">${HLAVA_MOBIL}<title>${kod} – AppKoo</title>${STYL}</head>
<body><main><h1>${kod}</h1><p>${esc(zprava)}</p><p><a href="/">Zpět na frontu</a></p></main></body></html>`;
}

// ---------- Plánování termínu ----------


const DNY = ["ne", "po", "út", "st", "čt", "pá", "so"];
const denTydne = (d: Date) => DNY[d.getUTCDay()]!;
const slot = (od: Date, do_: Date) => `${denTydne(od)} ${fmtDate(od)} ${fmtTime(od)}–${fmtTime(do_)}`;

function hlavickaZakazky(d: Detail): string {
  const z = d.z;
  return `<p><a href="/zakazka/${encodeURIComponent(z.idAktivity)}">← ${esc(z.idObjednavky || z.idAktivity)}</a></p>
<h1>Termín zapsán – ${esc(z.idObjednavky || z.idAktivity)} ${infraStitek(z.infrastruktura)}${kombiStitek(z, d.notifikace)}${predobjStitek(z)} <small>${esc(z.zakaznik)} · ${esc([z.adresa, bezRovna(z.psc)].filter(Boolean).join(", "))} · ${esc(z.typAktivity)}</small></h1>`;
}


function sekceLokality(l: Lokalita | null | undefined): string {
  if (!l) return `<span class="muted">Kalendáře techniků nejsou zapnuté (chybí delegace účtu tmcz01).</span>`;
  if (l.chyba) return `<div class="err">Kalendáře nedostupné: ${esc(l.chyba)}</div>`;
  if (!l.nalezy) return `<span class="muted">Adresa nemá ulici a číslo popisné – nelze hledat.</span>`;
  if (!l.nalezy.length) return `<span class="muted">Na této adrese jsme v posledních 2 letech nic nerealizovali.</span>`;
  return `<table class="male"><tbody>${l.nalezy
    .map(
      (n) => `<tr${n.budouci ? ` class="muted"` : ""}><td class="nowrap">${esc(n.cas ? fmtDate(n.cas) : "")}${n.budouci ? "<br><small>plán</small>" : ""}</td>
<td>${odkazyOId(esc(n.titulek.replace(/^[^-]+-\s*/, "")))}<br><small class="muted">${esc(n.kde ?? "")}${n.text ? ` · ${esc(n.text)}` : ""}</small></td>
<td class="nowrap">${n.odkaz ? `<a href="${esc(n.odkaz)}" target="_blank" rel="noopener">v kalendáři →</a>` : ""}</td></tr>`,
    )
    .join("")}</tbody></table>`;
}

function sekcePlanovani(d: Detail, plan: PlanovaniZakazky): string {
  const z = d.z;
  const { brany, nabidka, zapis } = plan;
  // zakázka s dohodnutým termínem: místo chyby výrazné tlačítko „Přeplánovat zakázku“
  const zakl0 = `/zakazka/${encodeURIComponent(z.idAktivity)}`;
  const jeTermin = (b: string) => b.startsWith("Zakázka už má dohodnutý termín");
  const ostatni = brany.blokace.filter((b) => !jeTermin(b));
  const blok = ostatni.length
    ? `<div class="err"><b>Termín teď nelze naplánovat:</b><ul>${ostatni.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>`
    : "";
  const upoz = brany.upozorneni.length ? `<div class="warn">${brany.upozorneni.map(esc).join("<br>")}</div>` : "";
  if (blok) return blok + upoz;
  const kalendar = `/kalendar?z=${encodeURIComponent(z.idAktivity)}`;
  if (z.termin && brany.blokace.some(jeTermin)) {
    return `<div class="err termin-box"><div><b>Zakázka už má dohodnutý termín</b> <b>${esc(slot(z.termin.od, z.termin.do))}</b>${z.technik ? ` · ${esc(z.technik)}` : ""}.</div>
<a class="btn velke" href="${esc(kalendar)}">Přeplánovat zakázku</a></div>${upoz}`;
  }
  if (d.uzavreno) return `<div class="warn">Uzavřená zakázka se neplánuje.</div>`;
  if (plan.nedostupne) return `${upoz}<div class="warn">Kalendáře techniků nejsou v této instalaci zapnuté.</div>`;
  void nabidka;
  // plánuje se v kalendáři techniků: klik na VOLNY → formulář zápisu; doporučené sloty tlačítkem „Vybrat nejoptimálnější VOLNY“
  return `${upoz}<div class="termin-box"><div>Termín se vybírá v kalendáři techniků: klik na <b>VOLNY</b> slot otevře formulář zápisu. Doporučené sloty ukáže tlačítko „Vybrat nejoptimálnější VOLNY“.</div>
<a class="btn velke" href="${esc(kalendar)}">${zapis.zapnuty ? "Naplánovat" : "Zobrazit kalendář techniků"}</a></div>`;
}

/** přejezd nad tento limit se v nabídce zvýrazní (červeně) – na první pohled vidět nesmyslnou cestu */
const DLOUHY_PREJEZD_KM = 30;

const vyber = (name: string, moznosti: [string, string][], vybrano = "") =>
  `<select name="${name}">${moznosti.map(([v, t]) => `<option value="${esc(v)}"${v === vybrano ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const ANO_NE: [string, string][] = [["", "?"], ["ano", "ANO"], ["ne", "NE"]];
const ANO_NE_NEVIM: [string, string][] = [["NEVÍM", "NEVÍM"], ["ANO", "ANO"], ["NE", "NE"]];

export interface Presun {
  /** kalendář, událost a technik současného termínu (zakázka s poznámkou „flex“) */
  pk: string;
  pe: string;
  pt: string;
}

const presunPole = (p?: Presun | null) =>
  p ? `<input type="hidden" name="pk" value="${esc(p.pk)}"><input type="hidden" name="pe" value="${esc(p.pe)}"><input type="hidden" name="pt" value="${esc(p.pt)}">` : "";

export function strankaZapisu(
  d: Detail,
  vyb: { k: string; e: string; t: string; od: Date; do: Date; presun?: Presun | null; pp?: boolean },
  brany: Brany,
  zapisPovolen: boolean,
  stav: StavImportu,
  uzivatel: string,
  chyby: string[] = [],
  hodnoty: URLSearchParams = new URLSearchParams(),
  nahled: { summary: string; location: string } | null = null,
  okoli: OkoliZapisu | null = null,
): string {
  const z = d.z;
  const h = (n: string) => esc(hodnoty.get(n) ?? "");
  const v = (n: string, moznosti: [string, string][], vychozi = "") => vyber(n, moznosti, hodnoty.get(n) ?? vychozi);
  // instalační předpis: předvyplnit stejnými údaji, jaké ukazuje karta Notifikační PDF v detailu zakázky
  const n = d.notifikace;
  const zPdf = n ? textNotifikace(n) : "";
  // prázdné pole se vždy doplní z PDF (i po návratu formuláře s chybou); ruční úpravy koordinátorky zůstávají
  const predpis = (hodnoty.get("predpis") ?? "").trim() ? hodnoty.get("predpis")! : zPdf;
  const flex = hodnoty.get("flex") ?? "ne";
  // předpojen: poslední řádek Priebeh optický (socket) se nepočítá; bez akce technika v řádcích před ním = předpojeno
  const predpojenZPdf = ((p) => (p === null ? "" : p ? "ano" : "ne"))(predpojenoZPriebehu(n?.priebeh));
  // KZ z notifikačního PDF: mode (ROUTE / BRIDGE), typ = modely zařízení mimo mesh a set-top boxy, STB = set-top boxy, Mesh = mesh jednotky
  const zar = n?.zariadenia ?? [];
  const modely = (druh: (d: string) => boolean) => [...new Set(zar.filter((x) => druh(x.druh ?? "")).map((x) => x.model || x.typ).filter(Boolean))].join(", ");
  const kzModeZPdf = /bridge/i.test(n?.cpeMode ?? "") ? "BRIDGE" : /rout/i.test(n?.cpeMode ?? "") ? "ROUTE" : "";
  const kzTypZPdf = modely((d) => d !== "mesh" && d !== "stb") || (zar.length ? "" : (n?.zoznam ?? ""));
  const stbZPdf = ((s) => (s.length ? `${s.length}× ${[...new Set(s.map((x) => x.model || x.typ))].join(", ")}` : ""))(zar.filter((x) => x.druh === "stb"));
  const meshZPdf = ((s) => (s.length ? `${s.length}× ${[...new Set(s.map((x) => x.model || x.typ))].join(", ")}` : ""))(zar.filter((x) => x.druh === "mesh"));
  const zafuk = /zafuk/i.test(z.typAktivity);
  // záfuk: ZB a vzdálenost předvyplněné z notifikačního PDF (dokud je koordinátorka nepřepíše)
  const zafukZPdf = hodnoty.get("zafukM") === null && d.zafuk?.metry != null;
  const zafukInfo = hodnoty.get("zafukInfo") ?? (zafukZPdf ? (d.zafuk!.zpusob === "chuze" ? "trasa chůzí, Google" : "odhad vzdušnou čarou × 1,3") : "");
  const infra = z.infrastruktura === "TMCZ" ? "" : ` ${z.infrastruktura}`;
  const nadpis = nahled?.summary ?? `${vyb.t} - ${z.typAktivity.includes("PIV") ? "PIV" : "FTTH"}${infra} ${z.idObjednavkyZaklad} ${z.zakaznik}`;
  const misto = nahled?.location ?? z.adresa;
  const nestd = hodnoty.get("nestandard") === "1";
  const casOd = hodnoty.get("casOd") || fmtTime(vyb.od);
  const casDo = hodnoty.get("casDo") || fmtTime(vyb.do);
  const kdy = `${DNY_CELE[vyb.od.getUTCDay()]} ${vyb.od.getUTCDate()}. ${MESICE[vyb.od.getUTCMonth()]} · ${nestd ? `${esc(casOd)}–${esc(casDo)}` : `${fmtTime(vyb.od)}–${fmtTime(vyb.do)}`}`;
  // řádek popisu události: ŠTÍTEK: hodnota – ve stejném pořadí, jak se zapíše do kalendáře
  // váha = povinne (musí být vyplněno – zvýrazněný řádek se štítkem) | volitelne (doplňkové, ztlumené) | "" (informace)
  // každý ovládací prvek dostane přístupný název: popisek řádku (+ nápověda pole, když je jich v řádku víc)
  const pojmenuj = (stitek: string, obsah: string) => {
    const zaklad = stitek.replace(/:\s*$/, "").trim();
    return obsah.replace(/<(input|select|textarea)\b(?![^>]*\baria-label=)([^>]*)>/g, (cele, tag: string, zbytek: string) => {
      if (/type="(radio|checkbox|hidden|submit)"/.test(zbytek)) return cele;
      const ph = /placeholder="([^"]*)"/.exec(zbytek)?.[1] ?? "";
      const nazev = [zaklad, ph && ph !== zaklad ? ph : ""].filter(Boolean).join(" – ");
      return nazev ? `<${tag} aria-label="${nazev}"${zbytek}>` : cele;
    });
  };
  const r = (stitek: string, obsah: string, vaha = "") => `<div class="gc-radek${vaha ? ` gc-${vaha}` : ""}"><span class="gc-stitek">${esc(stitek)}</span>${pojmenuj(esc(stitek), obsah)}</div>`;
  const form = `<form method="post" action="/zakazka/${encodeURIComponent(z.idAktivity)}/zapis" class="gcal">
<input type="hidden" name="k" value="${esc(vyb.k)}"><input type="hidden" name="e" value="${esc(vyb.e)}"><input type="hidden" name="t" value="${esc(vyb.t)}">
<input type="hidden" name="od" value="${esc(vyb.od.toISOString())}"><input type="hidden" name="do" value="${esc(vyb.do.toISOString())}">${presunPole(vyb.presun)}${vyb.pp && !vyb.presun ? `<input type="hidden" name="pp" value="1">` : ""}
<div class="gc-karta">
<div class="gc-hlava"><span class="gc-barva"></span><div><div class="gc-nadpis">${esc(nadpis)}</div><div class="gc-kdy">${kdy}</div></div></div>
<div class="gc-nestd">
<label class="check"><input type="checkbox" name="nestandard" value="1"${nestd ? " checked" : ""}> Editace úpravy názvu a času události <span class="muted">(nestandardní zásah)</span></label>
<div class="gc-nestd-pole">
<div class="err"><b>POZOR – nestandardní úprava zakázky.</b> Název a čas níže se zapíšou do Google Kalendáře přesně tak, jak jsou zde uvedené, místo standardní šablony. Slot VOLNY se přepíše celý; MWF upravte ručně na stejný čas.</div>
<label>Název události<input name="nadpis" value="${esc(hodnoty.get("nadpis") ?? nadpis)}" size="90"></label>
<div class="gc-radek"><span class="gc-stitek">Čas:</span> <input name="casOd" value="${esc(casOd)}" size="5" placeholder="HH:MM"> <span class="gc-mezi">–</span> <input name="casDo" value="${esc(casDo)}" size="5" placeholder="HH:MM"> <span class="muted">(den zůstává ${esc(fmtDate(vyb.od))})</span></div>
</div></div>
<nav class="gc-kroky" aria-label="Kroky zápisu"><a href="#krok-1">1. Zákazník a termín</a><a href="#krok-2">2. Byt a zásuvka</a><a href="#krok-3">3. Zařízení a předpis</a><a href="#krok-4">4. Potvrzení</a></nav>
<div class="gc-blok"><span class="gc-ikona">${IKONA_GC.misto}</span><div class="gc-misto">${esc(misto)}</div></div>
<div class="gc-blok"><span class="gc-ikona">${IKONA_GC.popis}</span><div class="gc-popis">
<div class="gc-legenda"><i></i> povinný údaj – oranžový rámeček zmizí po vyplnění; tečka u kroku zezelená, když je krok hotový</div>
<section class="gc-krok" id="krok-1"><h3><span class="vh">Krok </span>1. Zákazník a termín<i></i></h3>
${r("Zakázka:", `<span>${esc(z.idObjednavkyZaklad)}${z.idS7 ? ` · S7 ${esc(z.idS7)}` : ""}</span>${z.predobjednavka ? `${predobjStitek(z)} <span class="gc-mezi muted">– v kalendáři s předponou RFS${z.rfs ? `, RFS ${esc(den(z.rfs))}` : ""}</span>` : ""}`)}
${z.predobjednavka ? r("", `<input name="popisZakaznika" class="gc-ram" placeholder="Popis od zákazníka" value="${h("popisZakaznika")}" size="70">`, "povinne") : ""}
${r("Tel:", `<span>${esc(z.telefony.join(", ")) || "–"}</span> <input name="kontakt" placeholder="Pokud bude u instalace jiná osoba – telefon, vztah, jméno" value="${h("kontakt")}" size="54">`)}
<div class="gc-radek gc-povinne gc-flex" role="radiogroup" aria-label="Flex – časová flexibilita zákazníka"><span class="gc-stitek">Flex:</span>
<label class="volba"><input type="radio" name="flex" value="ne"${flex === "ne" ? " checked" : ""}> Pevný termín <small>(není FLEX)</small></label>
<label class="volba"><input type="radio" name="flex" value="den"${flex === "den" ? " checked" : ""}> FLEX ten den <small>(čas v rámci dne lze posunout)</small></label>
<label class="volba"><input type="radio" name="flex" value="obecne"${flex === "obecne" ? " checked" : ""}> FLEX obecně <small>(důchodce, rodičovská, často HO)</small></label>
<input name="flexPozn" aria-label="Flex – upřesnění" placeholder="upřesnění – např. jen do 14 h, odchod k lékaři" value="${h("flexPozn")}" size="36"></div>
${r("Důležité info pro technika:", `<textarea name="dulezite" rows="2" placeholder="např. zákazník požaduje invisible…">${h("dulezite")}</textarea>`, "dulezite")}
</section><section class="gc-krok" id="krok-2"><h3><span class="vh">Krok </span>2. Byt a zásuvka<i></i></h3>
${r("Zásuvka:", `${v("instalace", [["nova", "Nová instalace"], ["existujici", "Existující zásuvka"]], "nova")} <span class="gc-mezi">– číslo / foto</span> <input name="zasuvka" placeholder="číslo zásuvky" value="${h("zasuvka")}" size="14">`, "povinne")}
${r("Číslo patra a bytu:", `<input name="patro" placeholder="patro" value="${h("patro")}" size="6"> <span class="gc-mezi">/</span> <input name="byt" placeholder="byt" value="${h("byt")}" size="6">`, "povinne")}
${r("Patra volně přístupná:", v("patraPristupna", ANO_NE), "volitelne")}
${r("Stoupačka je zajištěna (nebo jen čtyřhran):", v("stoupacka", ANO_NE_NEVIM, "NEVÍM"), "volitelne")}
${r("Vzdálenost od stoupačky (řádově):", `<input name="vzdalenost" inputmode="numeric" value="${h("vzdalenost")}" size="5"> <span class="gc-mezi">metrů</span>`, "volitelne")}
${r("Stávající lišty / omezení v lištování od SVJ:", v("listy", ANO_NE_NEVIM, "NEVÍM"), "volitelne")}
${r("Souhlas s vrtáním:", `${v("vrtani", ANO_NE)} <span class="gc-mezi muted">(NE = vrátit na PEP, nebo STORNO)</span>`, "povinne")}
</section><section class="gc-krok" id="krok-3"><h3><span class="vh">Krok </span>3. Zařízení a předpis<i></i></h3>
${r("Koncové zařízení umístíme v:", `<input name="umisteni" placeholder="předsíň / obývací pokoj / dle konzultace" value="${h("umisteni")}" size="30"> <span class="gc-mezi">– el. zásuvka:</span> ${v("elZasuvka", ANO_NE)}`, "povinne")}
${r("KZ:", `<span class="gc-mezi">mode</span> ${v("kz", [["", "?"], ["ROUTE", "ROUTE"], ["BRIDGE", "BRIDGE"]], kzModeZPdf)} <span class="gc-mezi">typ</span> <input name="kzTyp" placeholder="typ KZ" value="${esc(hodnoty.get("kzTyp") ?? kzTypZPdf)}" size="13"> <span class="gc-mezi">STB</span> <input name="stb" placeholder="STB" value="${esc(hodnoty.get("stb") ?? stbZPdf)}" size="13"> <span class="gc-mezi">Mesh</span> <input name="mesh" placeholder="Mesh" value="${esc(hodnoty.get("mesh") ?? meshZPdf)}" size="13">${kzModeZPdf || kzTypZPdf || stbZPdf || meshZPdf ? ` <span class="gc-mezi muted">(předvyplněno z PDF)</span>` : ""}`, "povinne")}
${r("Předpojen:", `${v("predpojen", ANO_NE, predpojenZPdf)}${predpojenZPdf ? ` <span class="gc-mezi muted">(z PDF – Priebeh optický bez posledního řádku: ${predpojenZPdf === "ano" ? "vše Ponechať" : "technik má akci NEW / Vytvoriť"})</span>` : ""}`, "volitelne")}
${zafuk ? r("ZB (adresa nebo GPS):", `<input name="zb" placeholder="adresa ZB nebo souřadnice 50.0755, 14.4378" value="${esc(hodnoty.get("zb") ?? d.zafuk?.adresa ?? "")}" size="34"> <button class="btn sekundarni maly" type="submit" formmethod="get" formnovalidate name="spocitat" value="1">Spočítat vzdálenost</button>`, "volitelne") : ""}
${zafuk ? r("Odhad vzdálenosti záfuku:", `<input name="zafukM" inputmode="numeric" value="${esc(hodnoty.get("zafukM") ?? (zafukZPdf ? String(d.zafuk!.metry) : ""))}" size="6"> <span class="gc-mezi">metrů</span>${zafukInfo && (hodnoty.get("zafukM") || zafukZPdf) ? `<input type="hidden" name="zafukInfo" value="${esc(zafukInfo)}">` : ""}${zafukInfo ? ` <span class="gc-mezi muted">(${esc(zafukInfo)})</span>` : ` <span class="gc-mezi muted">(chůze ZB → adresa instalace; vyplňte ZB a Spočítat vzdálenost)</span>`}`, "volitelne") : ""}
${r("PODB (adresa):", `<input name="podb" value="${esc(hodnoty.get("podb") ?? n?.uzly?.podb?.adresa ?? "")}" size="30"> <span class="gc-mezi muted">(T-Mobile)</span>`, "volitelne")}
${r("CASEID:", `<input name="caseid" value="${h("caseid")}" size="16"> <span class="gc-mezi muted">(SWAP / FIS MOP)</span>`, "volitelne")}
<div class="gc-radek gc-predpis"><span class="gc-stitek">Instalační předpis:</span><textarea name="predpis" aria-label="Instalační předpis" placeholder="${n ? "v notifikačním PDF nejsou žádné údaje – zkopírovat z ticketu" : "notifikační PDF k této aktivitě zatím nedorazilo – zkopírovat z ticketu"}">${esc(predpis)}</textarea>${zPdf && predpis === zPdf ? `<span class="muted">předvyplněno z notifikačního PDF ${esc(n!.nazev)} – zkontrolujte a případně doplňte</span>` : ""}</div>
</section></div></div>
<div class="gc-blok"><span class="gc-ikona">${IKONA_GC.potvrzeni}</span><div class="gc-krok" id="krok-4"><h3><span class="vh">Krok </span>4. Potvrzení<i></i></h3>
${[...POVINNA_POTVRZENI, ...potvrzeniZakazky(z, vyb.od)].map((p) => `<label class="check"><input type="checkbox" name="${p.pole}" value="ano"${hodnoty.get(p.pole) === "ano" ? " checked" : ""}> ${esc(p.text)}</label>`).join("")}
</div></div>
<div class="gc-pata"><button class="btn"${zapisPovolen ? "" : " disabled"}>Uložit do kalendáře</button>
${zapisPovolen ? "" : `<span class="muted"> Zápis do kalendáře je vypnutý (pilotní režim) – formulář slouží jen k náhledu.</span>`}</div>
</div>
</form>`;

  // po neúspěšném odeslání: ve kterých krocích něco chybí (odkazy v hlášení chyby vedou přímo na krok)
  const prazdne = (pole: string[]) => pole.some((p) => !(hodnoty.get(p) ?? "").trim());
  const kdeChybi: [number, string][] = !chyby.length
    ? []
    : ([
        [1, "1. Zákazník a termín", prazdne(["flex"]) || (z.predobjednavka && prazdne(["popisZakaznika"]))],
        [2, "2. Byt a zásuvka", prazdne(["instalace", "patro", "byt", "vrtani"])],
        [3, "3. Zařízení a předpis", prazdne(["umisteni", "elZasuvka", "kz"])],
        [4, "4. Potvrzení", [...POVINNA_POTVRZENI, ...potvrzeniZakazky(z, vyb.od)].some((q) => hodnoty.get(q.pole) !== "ano")],
      ] as [number, string, boolean][]).filter((x) => x[2]).map(([k, t]) => [k, t]);

  // stejný rámeček „Kam naplánovat“ jako v detailu zakázky a v kalendáři techniků – jedna vizuální linka celého plánování
  const zpetKalendar = `/kalendar?${new URLSearchParams({ z: z.idAktivity, den: isoDate(vyb.od) })}`;
  const telo = `<section class="planovani zapis-sekce"><h2>Kam naplánovat <small><a href="/zakazka/${encodeURIComponent(z.idAktivity)}">${esc(z.idObjednavky || z.idAktivity)}</a> · ${esc(z.zakaznik)}</small>
<span class="zapis-zpet"><a class="btn sekundarni" href="${esc(zpetKalendar)}">← Kalendář techniků</a> <a class="btn sekundarni" href="/zakazka/${encodeURIComponent(z.idAktivity)}">← Detail zakázky</a></span></h2>
<div class="zapis-info">${infraStitek(z.infrastruktura)}${kombiStitek(z, d.notifikace)}${predobjStitek(z)} <span>${esc([z.adresa, bezRovna(z.psc)].filter(Boolean).join(", "))}</span> <span class="muted">${esc(z.typAktivity)}</span></div>
<div class="zapis-slot"><b>${esc(slot(vyb.od, vyb.do))}</b> · technik <b>${esc(vyb.t)}</b> · slot VOLNY se přepíše na zakázku${
    vyb.presun && z.termin ? `<br><b>Přesun</b> z ${esc(slot(z.termin.od, z.termin.do))} (${esc(vyb.presun.pt)}) – původní událost se vrátí na VOLNY` : ""
  }</div>
${chyby.length ? `<div class="err" role="alert">${chyby.map(esc).join("<br>")}${kdeChybi.length ? `<br><span class="err-kam">Doplnit: ${kdeChybi.map(([k, t]) => `<a href="#krok-${k}">${esc(t)}</a>`).join(" · ")}</span>` : ""}</div>` : ""}
${brany.upozorneni.length ? `<div class="warn">${brany.upozorneni.map(esc).join("<br>")}</div>` : ""}
<div class="zapis-dva">
<div>${form}</div>
<div>${okoli ? sekceOkoli(okoli, vyb, nadpis) : ""}</div>
</div></section>`;
  return stranka("Zápis termínu", uzivatel, stav, telo);
}

/** Pravý sloupec zápisu: den technika (vzhled Google Kalendáře) s vyznačeným slotem a zakázky v okolí */
export interface OkoliZapisu {
  den: string;
  denTechnika: UdalostTechnika[];
  slotId: string;
  okoli: { u: UdalostTechnika; km: number }[];
  bezAdresy: boolean;
  /** adresa plánované zakázky (do mapy trasy) */
  adresaZakazky: string;
}

function sekceOkoli(o: OkoliZapisu, vyb: { t: string; e: string; od: Date; do: Date }, nadpis: string): string {
  const titulek = (u: UdalostTechnika) => esc(u.summary.replace(/^[^-]+-\s*/, ""));
  // zastávky trasy: zakázky technika v den termínu podle času + tato zakázka na místě slotu; číslo pořadí = písmeno na mapě (1 = A, 2 = B…)
  const zastavky = o.denTechnika
    .filter((u) => u.id === vyb.e || (!jeVolneOkno(u) && u.location))
    .map((u) => (u.id === vyb.e ? { id: u.id, adresa: o.adresaZakazky, tato: true, od: u.od } : { id: u.id, adresa: u.location, tato: false, od: u.od }))
    .filter((z) => z.adresa);
  if (!zastavky.some((z) => z.tato) && o.adresaZakazky) zastavky.push({ id: vyb.e, adresa: o.adresaZakazky, tato: true, od: vyb.od });
  zastavky.sort((a, b) => a.od.getTime() - b.od.getTime());
  const poradi = new Map(zastavky.map((z, i) => [z.id, i + 1]));
  const pismeno = (i: number) => String.fromCharCode(64 + i);
  const cislo = (i: number | undefined, tato = false) => (i ? `<span class="poradi${tato ? " tato" : ""}" title="na mapě bod ${pismeno(i)}">${i}</span>` : "");
  const radek = (u: UdalostTechnika) => {
    const tato = u.id === vyb.e;
    const volny = jeVolneOkno(u);
    const trida = tato ? "gc-ud tato" : volny ? "gc-ud volny" : "gc-ud";
    const text = tato ? `<b>${esc(nadpis)}</b><div class="muted">← tato zakázka (přepíše slot ${titulek(u)})</div>` : `${titulek(u)}${u.location ? `<div class="muted">${esc(u.location)}</div>` : ""}`;
    return `<div class="${trida}"><div class="gc-cas">${fmtTime(u.od)}<br><span class="muted">${fmtTime(u.do)}</span></div><div class="gc-tel"><span class="gc-barva ${volny && !tato ? "b-vol" : ""}"></span>${cislo(poradi.get(u.id), tato)}<div>${text}</div></div></div>`;
  };
  const den = `${DNY_CELE[vyb.od.getUTCDay()]} ${fmtDate(vyb.od)}`;
  const udalosti = o.denTechnika.length ? o.denTechnika.map(radek).join("") : `<div class="muted">V kalendáři technika ten den nic není.</div>`;
  const okoli = o.bezAdresy
    ? `<div class="muted">Adresu zakázky se nepodařilo najít na mapě – okolí nelze spočítat.</div>`
    : o.okoli.length
      ? o.okoli.map(({ u, km }) => `<div class="gc-ud${isoDate(u.od) === o.den ? " stejny-den" : ""}"><div class="gc-cas"><b>${esc(`${DNY[u.od.getUTCDay()]} ${u.od.getUTCDate()}.${u.od.getUTCMonth() + 1}.`)}</b><br>${fmtTime(u.od)}–${fmtTime(u.do)}</div><div class="gc-tel"><span class="gc-barva"></span><div><b>${esc(u.technik)}</b> · ${titulek(u)}<div class="muted">${esc(u.location)} · <b>${km} km</b></div></div></div></div>`).join("")
      : `<div class="muted">±5 dní kolem termínu není do 30 km naplánovaná žádná jiná zakázka.</div>`;
  const mapa = (() => {
    if (zastavky.length < 2) return zastavky.length === 1 ? `<iframe class="mapa" title="Mapa" loading="lazy" referrerpolicy="no-referrer" src="https://www.google.com/maps?q=${esc(encodeURIComponent(zastavky[0]!.adresa))}&amp;z=12&amp;output=embed"></iframe>` : `<div class="muted">Bez adres – mapu nelze sestavit.</div>`;
    const [prvni, ...dalsi] = zastavky;
    const src = `https://www.google.com/maps?saddr=${encodeURIComponent(prvni!.adresa)}&daddr=${encodeURIComponent(dalsi.map((z) => z.adresa).join(" to:"))}&output=embed`;
    return `<iframe class="mapa trasa-mapa" title="Trasa technika" loading="lazy" referrerpolicy="no-referrer" src="${esc(src)}"></iframe>`;
  })();
  const legenda = zastavky.map((z, i) => `<div class="${z.tato ? "zast tato" : "zast"}">${cislo(i + 1, z.tato)} <b>${pismeno(i + 1)}</b> · ${fmtTime(z.od)} · ${esc(z.adresa)}</div>`).join("");
  return `<div class="gc-den"><h2>Den technika <small class="muted">${esc(vyb.t)} · ${esc(den)}</small>${zdr(ZDROJ.gcal)}</h2>${udalosti}</div>
<div class="gc-den"><h2>Trasa technika <small class="muted">${esc(den)}, orientačně podle času zakázek · číslo = pořadí, písmeno = bod na mapě</small>${zdr("Google Kalendář tmcz01 · Google Mapy")}</h2>${mapa}<div class="legenda">${legenda}</div></div>`;
  void okoli;
}

const MESICE = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];
const IKONA_GC = {
  misto: svg('<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  popis: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  potvrzeni: svg('<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>'),
};

export function strankaZapsano(
  d: Detail,
  technik: string,
  od: Date,
  do_: Date,
  mwf: string,
  odkaz: string | null,
  stav: StavImportu,
  uzivatel: string,
  presun: { ok: boolean; zprava: string } | null = null,
): string {
  const z = d.z;
  const telo = `${hlavickaZakazky(d)}
<div class="ok"><b>Termín zapsán do kalendáře:</b> ${esc(technik)} · ${esc(slot(od, do_))}${odkaz ? ` · <a href="${esc(odkaz)}" target="_blank" rel="noopener">otevřít v kalendáři</a>` : ""}</div>
${presun ? `<div class="${presun.ok ? "ok" : "err"}">${esc(presun.zprava)}</div>` : ""}
<div class="card"><h2>Zápis do MWF <small class="muted">Dojednávania – zkopírovat ručně</small></h2><p class="muted">MWF zůstává hlavní evidencí – zkopírujte řádek a uložte termín v MWF. Po dalším importu aplikace zkontroluje shodu MWF ↔ kalendář.</p>
<pre class="mwf">${esc(mwf)}</pre></div>
<p><a href="/zakazka/${encodeURIComponent(z.idAktivity)}">← Zpět na zakázku</a> · <a href="/technik">Doplnit technika</a></p>`;
  return stranka("Termín zapsán", uzivatel, stav, telo);
}


// ---------- Doplnit technika ----------

const hm = (d: Date) => fmtTime(d);
const DNY_DLOUHE = (iso: string) => DNY[new Date(`${iso}T00:00:00Z`).getUTCDay()]!;
const DNY_CELE = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
const MESICE_2P = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];
const datumSlovy = (iso: string) => { const t = new Date(`${iso}T00:00:00Z`); return `${DNY_CELE[t.getUTCDay()]} ${t.getUTCDate()}. ${MESICE_2P[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };

const odkazSlotu = (u: UdalostTechnika, den: string) =>
  `/technik?${new URLSearchParams({ t: u.technik, den, k: u.kalendar, e: u.id, od: u.od.toISOString(), do: u.do.toISOString() })}`;

/** Text události bez jména technika na začátku; O-ID jako odkaz na plánování zakázky; adresa (MWF, jinak z kalendáře) */
function textUdalosti(u: UdalostTechnika, adresy?: Map<string, string>, casti?: Casti): string {
  const t = esc(u.summary.replace(/^[^-]+-\s*/, "")).replace(/O-\d{6,}/g, (o) => `<a href="/?q=${o}">${o}</a>`);
  const o = u.summary.match(/O-\d{6,}/)?.[0];
  const adresa = (o && adresy?.get(o)) || u.location;
  return `${t}${adresa ? ` <span class="adr">· ${esc(adresa)}</span>${mc(adresa, casti)}` : ""}`;
}

export interface StrankaTechnika {
  technici: TechnikPlanu[];
  technik: TechnikPlanu | null;
  den: string;
  predchozi: string | null;
  dalsi: string;
  /** dnešní (nejbližší pracovní) den pro tlačítko „Dnes“ */
  dnes?: string;
  /** dny vybraného technika (nahoře) */
  dny: { datum: string; udalosti: UdalostTechnika[] }[];
  /** O-číslo → úplná adresa z MWF (jinak se bere místo z kalendáře) */
  adresy?: Map<string, string>;
  casti?: Casti;
  /** rychlá volba dne: nejbližší pracovní dny */
  rychleDny: string[];
  /** bez vybraného technika: přehled všech techniků pro den */
  prehled: { dny: DenPrehledu[]; nedostupne: string[] } | null;
  slot: VybranySlot | null;
  navrhy: NavrhySlotu | null;
  chyba?: string;
  zapis: { zapnuty: boolean; smiTechnik: (t: string) => boolean };
  /** „Zvýšit toleranci“ – rozšíří nabídku zakázek do slotu */
  tolerance?: boolean;
  tolerancePct?: number;
}

export function strankaTechnika(s: StrankaTechnika, stav: StavImportu, uzivatel: string): string {
  const volby = s.technici
    .map((t) => `<option value="${esc(t.jmeno)}"${s.technik?.jmeno === t.jmeno ? " selected" : ""}>${esc(t.jmeno)} – ${esc(t.skupiny.join(", "))} · ${esc(t.vyjezd)}</option>`)
    .join("");
  const navT = `${s.technik ? `&t=${encodeURIComponent(s.technik.jmeno)}` : ""}${s.tolerance ? "&tol=1" : ""}`;
  const slotOdkaz = (u: UdalostTechnika) => `${odkazSlotu(u, s.den)}${s.tolerance ? "&tol=1" : ""}`;
  const skryteSlotu = s.slot
    ? `<input type="hidden" name="k" value="${esc(s.slot.technik.kalendar)}"><input type="hidden" name="e" value="${esc(s.slot.eventId)}"><input type="hidden" name="od" value="${esc(s.slot.od.toISOString())}"><input type="hidden" name="do" value="${esc(s.slot.do.toISOString())}">`
    : "";
  const krok = s.technik ? "o týden" : "o den";
  // Technik vlevo, Den vpravo: popisky na stejné výšce, pod Dnem posun a rychlá volba dnů
  const formular = `<form class="vyber-tech" method="get" action="/technik">
<div class="pole"><label for="vt">Technik</label><select id="vt" name="t"><option value="">– všichni (přehled dne) –</option>${volby}</select></div>
<div class="pole"><label for="vd">${s.technik ? "Týden od dne" : "Den"}</label>
${navDne({ dnes: `/technik?den=${s.dnes ?? s.rychleDny[0] ?? s.den}${navT}`, zpet: s.predchozi ? `/technik?den=${s.predchozi}${navT}` : null, dal: `/technik?den=${s.dalsi}${navT}`, datum: datumSlovy(s.den), krok: s.technik ? "týden" : "den" })}
${rychleDny(s.rychleDny, s.den, (d) => `/technik?den=${d}${navT}`)}
<div class="radek"><input id="vd" type="date" name="den" value="${esc(s.den)}"><button>Zobrazit</button></div>
</div>
<div class="pole"><label>Doplnění slotu</label><label class="chk"><input type="checkbox" name="tol" value="1"${s.tolerance ? " checked" : ""}> Zvýšit toleranci o ${s.tolerancePct ?? 25} %</label>
<small class="muted">víc zakázek do slotu – pozdější příjezd na další zakázku o ${s.tolerancePct ?? 25} % slotu (2h slot = ${Math.round(120 * (s.tolerancePct ?? 25) / 100)} min) a delší zajížďka; potvrďte Zobrazit</small></div>${skryteSlotu}
</form>`;

  let horni = "";
  if (s.technik) {
    const t = s.technik;
    horni = `<h1>${esc(t.jmeno)} <small>${esc(t.skupiny.join(", "))} · výjezd ${esc(t.vyjezd)}${t.vyjezd2 ? ` / ${esc(t.vyjezd2)}` : ""}</small>${zdr(ZDROJ.gcal)}</h1>
${s.chyba ? `<div class="err">${esc(s.chyba)}</div>` : ""}
<div class="tyden">${s.dny
      .map((d) => {
        const zak = d.udalosti.filter((u) => !jeVolneOkno(u));
        const obsah = d.udalosti
          .map((u) =>
            jeVyhrazeneVolno(u)
              ? `<div class="vyhrazeny">${esc(hm(u.od))}–${esc(hm(u.do))} ${VYHRAZENY}</div>`
              : jeVolneOkno(u)
              ? `<a class="volny${s.slot?.eventId === u.id ? " vyb" : ""}" href="${esc(slotOdkaz(u))}">${esc(hm(u.od))}–${esc(hm(u.do))} volno → doplnit</a>`
              : `<div class="ud"><span class="cas">${esc(hm(u.od))}–${esc(hm(u.do))}</span>${textUdalosti(u, s.adresy, s.casti)}</div>`,
          )
          .join("");
        return `<div class="card"><h3>${esc(DNY_DLOUHE(d.datum))} ${esc(fmtDate(d.datum))} <small class="muted">· ${zak.length} ${zak.length === 1 ? "událost" : "událostí"}</small></h3>${barVytizeni(vytizeniDne(d.udalosti, t.jmeno, d.datum), s.slot?.eventId)}${obsah || `<span class="muted">prázdný den</span>`}</div>`;
      })
      .join("")}</div>`;
  } else if (s.prehled) {
    // den technika jako časová osa: zakázky a volné sloty VOLNY v pořadí podle času
    const radky = s.prehled.dny.map((d) => {
      const osa = [...d.zakazky, ...d.volne, ...d.vyhrazene]
        .sort((a, b) => a.od.getTime() - b.od.getTime())
        .map((u) =>
          d.vyhrazene.includes(u)
            ? `<div class="vyhrazeny"><span class="cas">${esc(hm(u.od))}–${esc(hm(u.do))}</span> ${VYHRAZENY}</div>`
            : d.volne.includes(u)
            ? `<a class="volny radek" href="${esc(slotOdkaz(u))}"><span class="cas">${esc(hm(u.od))}–${esc(hm(u.do))}</span> volno → doplnit</a>`
            : `<div class="ud"><span class="cas">${esc(hm(u.od))}–${esc(hm(u.do))}</span>${textUdalosti(u, s.adresy, s.casti)}</div>`,
        )
        .join("");
      return `<tr><td><a href="/technik?t=${encodeURIComponent(d.technik.jmeno)}&den=${esc(s.den)}"><b>${esc(d.technik.jmeno)}</b></a><br><small class="muted">${esc(d.technik.skupiny.join(", "))}</small>${barVytizeni(vytizeniDne([...d.zakazky, ...d.volne, ...d.vyhrazene], d.technik.jmeno, s.den))}</td>
<td class="nowrap">${d.zakazky.length}</td><td class="nowrap">${d.volne.length}</td><td>${osa || `<span class="muted">prázdný den</span>`}</td></tr>`;
    });
    horni = `<h1>Doplnit technika <small>přehled ${esc(DNY_DLOUHE(s.den))} ${esc(fmtDate(s.den))} – od nejméně vytížených</small>${zdr(ZDROJ.gcal)}</h1>
${s.prehled.nedostupne.length ? `<div class="warn">Kalendář nejde přečíst: ${esc(s.prehled.nedostupne.join(", "))}.</div>` : ""}
<div class="tbl"><table><thead><tr><th>Technik</th><th>Zakázek</th><th>Volných</th><th>Den – zakázky a volné sloty podle času</th></tr></thead>
<tbody>${radky.join("") || `<tr><td colspan="4" class="muted">Žádný technik s čitelným kalendářem (zkontrolujte číselník Technici).</td></tr>`}</tbody></table></div>`;
  }

  const dolni = s.slot && s.navrhy ? sekceNavrhu(s.slot, s.navrhy, s.zapis, s.casti) : s.technik ? `<p class="muted">Vyberte nahoře volný slot (zelený) – dole se nabídnou zakázky, které ho nejlépe doplní.</p>` : "";
  return stranka("Doplnit technika", uzivatel, stav, `${formular}${horni}${dolni}`, { zalozka: "technik" });
}

const VYHRAZENY = "VOLNY sz – zkrácený slot (změna smlouvy FTTH / servis PIV), nenabízí se";

/** Dvě poslední poznámky z MWF (nejnovější první), zkrácené – aby bylo vidět, co se se zakázkou naposledy dělo */
function posledniPoznamky(zaznamy: PolozkaFronty["z"]["zaznamy"], pocet = 2, delka = 180): string {
  const posledni = zaznamy.slice(-pocet).reverse();
  if (!posledni.length) return `<div class="pozn muted">bez poznámky v MWF</div>`;
  return posledni
    .map((x) => {
      const text = x.text.length > delka ? `${x.text.slice(0, delka - 1)}…` : x.text;
      return `<div class="pozn"><b>${esc(`${fmtDate(x.at).slice(0, 6)} ${fmtTime(x.at)}`)}</b> ${esc(x.autor.replace(/\s*\(Vegacom\)/i, ""))}${x.kody.length ? ` · ${esc(x.kody.join(", "))}` : ""}: ${esc(text)}</div>`;
    })
    .join("");
}

function sekceNavrhu(vyb: VybranySlot, v: NavrhySlotu, zapis: { zapnuty: boolean; smiTechnik: (t: string) => boolean }, casti?: Casti): string {
  const smi = zapis.zapnuty && zapis.smiTechnik(vyb.technik.jmeno);
  const radky = v.navrhy.map((n, i) => {
    const z = n.kandidat.z;
    const q = new URLSearchParams({ k: vyb.technik.kalendar, e: vyb.eventId, t: vyb.technik.jmeno, od: vyb.od.toISOString(), do: vyb.do.toISOString() });
    const p = n.kandidat.presun;
    if (p) {
      q.set("pk", p.kalendar);
      q.set("pe", p.eventId);
      q.set("pt", p.technik);
    }
    else if (n.kandidat.dohodnuty) q.set("pp", "1"); // termín je jen v MWF → zapsat jako novou událost
    const smiZde = smi && (!p || zapis.smiTechnik(p.technik));
    return `<tr><td>${i + 1}</td>
<td class="oid">${idBunka(z)}</td>
<td>${p17Bunka(z)}</td>
<td>${esc(z.zakaznik)}<br><small>${esc(adresaZakazky(z))}</small>${mc(adresaZakazky(z), casti)}${posledniPoznamky(z.zaznamy)}</td>
${prioTd(n.kandidat.priorita)}
<td class="nowrap">${n.kandidat.slaKonec ? esc(dt(n.kandidat.slaKonec)) : ""}${n.poSla ? `<br><span class="prio P1">po SLA</span>` : ""}</td>
<td class="nowrap">+${n.kmNavic.toFixed(1)} km<br><small>den ${n.kmDne.toFixed(0)} km</small></td>
<td>${esc(n.duvody.join(", "))}${p ? `<br><small>teď ${esc(`${denTydne(p.od)} ${fmtDate(p.od)} ${fmtTime(p.od)}`)} · ${esc(p.technik)}</small>` : ""}</td>
<td>${smiZde ? `<a class="btn" href="/zakazka/${encodeURIComponent(z.idAktivity)}/zapis?${esc(q.toString())}">Vybrat</a>` : `<small class="muted">${zapis.zapnuty ? "zápis pro technika vypnutý" : "zápis vypnutý"}</small>`}</td></tr>`;
  });
  const info = [
    v.nedostupne.length ? `Kalendář nejde přečíst (flex zakázky tam nejsou vidět): ${v.nedostupne.join(", ")}.` : "",
    v.bezPolohy ? `${v.bezPolohy} kandidátů nemá adresu dohledatelnou na mapě.` : "",
    v.bezPolohyVeDni ? `${v.bezPolohyVeDni} zakázek ve dni technika nemá dohledatelnou adresu – v trase chybí.` : "",
  ].filter(Boolean);
  return `<h2 class="sekce">Zakázky do slotu ${esc(slot(vyb.od, vyb.do))} · ${esc(vyb.technik.jmeno)}${zdr("MWF export · km odhad AppKoo")}</h2>
${v.den.length ? barVytizeni(vytizeniDne(v.den, vyb.technik.jmeno, isoDate(vyb.od)), vyb.eventId) : ""}
${v.chyba ? `<div class="err">${esc(v.chyba)}</div>` : ""}
${info.length ? `<div class="warn">${info.map(esc).join("<br>")}</div>` : ""}
<div class="tbl"><table><thead><tr><th>#</th><th>ID obj. v ext. systému / ID S7 obj.</th><th>P17: Vlastník sítě</th><th>Zákazník / Adresa</th>${prioTh()}<th>Do splnění</th><th>Km navíc</th><th>Proč</th><th></th></tr></thead>
<tbody>${radky.join("") || `<tr><td colspan="9" class="muted">${v.chyba ? "" : "Žádná vhodná zakázka v dosahu (max 75 km zajížďky)."}</td></tr>`}</tbody></table></div>
<p class="muted">Kandidátů ${v.kandidatu} (z toho flex k přesunu ${v.flex}${v.webcal ? `, přidělené s dohodnutým termínem (webcalendar) ${v.webcal}` : ""}). Pořadí: km navíc oproti trase dne, SLA jen jako doplňková váha; při shodě má nenaplánovaná zakázka přednost před přesunem flex. Zákazníkovi je vždy potřeba zavolat a termín potvrdit.</p>`;
}

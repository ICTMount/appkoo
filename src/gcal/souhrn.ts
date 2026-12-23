// Denní souhrn nesouladů MWF ↔ Google Kalendář: stejná kontrola jako kontrolky v Kalendáři techniků,
// ale za všechny techniky a dny dopředu naráz – aby se problémy řešily ráno, ne až když se někdo náhodou podívá.
//
// Do souhrnu patří: červené kontrolky (jiný den / čas o víc než 60 min / jiný technik / adresa nesedí / RFS bez ID S7 /
// zakázka z kalendáře není v exportu) a zakázky s termínem v MWF, které v kalendáři chybí. Oranžové se jen počítají.
// Souhrn nenese jména ani telefony zákazníků – zakázka je označená ID O-.

import type { Dotaz } from "../db/db.js";
import { addDays, isoDate, type IsoDate } from "../domain/time.js";
import { nactiProKontrolu } from "../web/data.js";
import { udalostiMrizky } from "../zdroje/sync.js";
import { kontrolkyUdalosti, oCislaUdalosti, type UdalostKontroly, type ZakazkaKontroly } from "./kontrola.js";

export interface Nesoulad {
  den: IsoDate;
  /** začátek „8:00“ (čas události v kalendáři, u chybějící termín z MWF) */
  cas: string;
  technik: string;
  /** ID O- zakázky; prázdné jen u události bez čísla */
  oid: string;
  druh: "nesedi" | "chybi";
  duvody: string[];
}

export interface Souhrn {
  od: IsoDate;
  /** poslední den období (včetně) */
  do: IsoDate;
  nesoulady: Nesoulad[];
  /** drobné nesoulady (oranžová kontrolka) – jen počet */
  oranzovych: number;
  /** kolik událostí se zakázkou se porovnávalo */
  porovnano: number;
}

const hhmm = (t: Date) => `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
const denText = (d: IsoDate) => {
  const t = new Date(`${d}T00:00:00Z`);
  return `${["ne", "po", "út", "st", "čt", "pá", "so"][t.getUTCDay()]} ${t.getUTCDate()}.${t.getUTCMonth() + 1}.`;
};

/** Souhrn z načtených dat (čistá funkce – testuje se bez databáze) */
export function sestavSouhrn(zakazky: ZakazkaKontroly[], udalosti: UdalostKontroly[], obdobi: { od: Date; do: Date }, ted: Date): Souhrn {
  const { kontrolky, chybi } = kontrolkyUdalosti(zakazky, udalosti, obdobi, ted);
  const nesoulady: Nesoulad[] = [];
  let oranzovych = 0;
  let porovnano = 0;
  for (const u of udalosti) {
    const k = kontrolky.get(`${u.kalendar}|${u.id}`);
    if (!k || k.stav === "uzavreno") continue;
    porovnano++;
    if (k.stav === "pozor") oranzovych++;
    if (k.stav !== "chyba") continue;
    nesoulady.push({ den: isoDate(u.od), cas: hhmm(u.od), technik: u.technik[0] ?? "", oid: oCislaUdalosti(u)[0] ?? "", druh: "nesedi", duvody: k.duvody });
  }
  for (const c of chybi) {
    nesoulady.push({ den: isoDate(c.termin), cas: hhmm(c.termin), technik: c.technik, oid: c.oid, druh: "chybi", duvody: ["Termín je v MWF, ale v kalendáři technika událost chybí."] });
  }
  nesoulady.sort((a, b) => a.den.localeCompare(b.den) || a.cas.padStart(5, "0").localeCompare(b.cas.padStart(5, "0")) || a.technik.localeCompare(b.technik, "cs"));
  return { od: isoDate(obdobi.od), do: isoDate(new Date(obdobi.do.getTime() - 1)), nesoulady, oranzovych, porovnano };
}

/** Souhrn ode dneška na `dni` dnů dopředu ze zrcadla kalendářů v databázi (plní ho job každých 15 min) */
export async function nactiSouhrn(db: Dotaz, technici: { jmeno: string; nazevVKalendari: string; kalendar: string }[], ted: Date, dni = 7): Promise<Souhrn> {
  const od = new Date(`${isoDate(ted)}T00:00:00Z`);
  const do_ = new Date(`${addDays(isoDate(ted), dni)}T00:00:00Z`);
  const jmena = new Map(technici.map((t) => [t.kalendar, [...new Set([t.jmeno, t.nazevVKalendari].filter(Boolean))]]));
  const udalosti: UdalostKontroly[] = (await udalostiMrizky(db, [...jmena.keys()], od, do_)).map((u) => ({
    kalendar: u.kalendar,
    id: u.id,
    summary: u.summary,
    description: u.description,
    location: u.location,
    od: u.od,
    ...(u.barvaId ? { barva: u.barvaId } : {}),
    technik: jmena.get(u.kalendar) ?? [],
  }));
  const oCisla = [...new Set(udalosti.flatMap((u) => oCislaUdalosti(u)))];
  return sestavSouhrn(await nactiProKontrolu(db, oCisla, od, do_), udalosti, { od, do: do_ }, ted);
}

/** Nejvíc řádků ve zprávě do Chatu (zpráva smí mít 4 096 znaků) – zbytek je v AppKoo */
const MAX_RADKU = 25;

/** Text zprávy do Google Chatu (formát Chatu: *tučně*, <adresa|text>) */
export function textSouhrnu(s: Souhrn, appkoo?: string | null): string {
  const zaklad = (appkoo ?? "").replace(/\/+$/, "");
  const obdobi = `${denText(s.od)} – ${denText(s.do)}`;
  const odkaz = zaklad ? `\n<${zaklad}/nesoulady|Otevřít přehled v AppKoo>` : "";
  if (!s.nesoulady.length) {
    return `*AppKoo – kontrola MWF ↔ kalendář (${obdobi})*\nBez nesouladů: ${s.porovnano} porovnaných událostí${s.oranzovych ? `, z toho ${s.oranzovych} s drobným rozdílem (oranžová)` : ""}.${odkaz}`;
  }
  const chybi = s.nesoulady.filter((n) => n.druh === "chybi").length;
  const radky = s.nesoulady.slice(0, MAX_RADKU).map((n) => {
    const o = n.oid ? (zaklad ? `<${zaklad}/o/${encodeURIComponent(n.oid)}|${n.oid}>` : n.oid) : "bez čísla zakázky";
    return `• ${denText(n.den)} ${n.cas} · ${n.technik || "?"} · ${o} – ${n.duvody.join(" ")}`;
  });
  const dalsi = s.nesoulady.length - radky.length;
  return [
    `*AppKoo – kontrola MWF ↔ kalendář (${obdobi})*`,
    `Nesouladů: *${s.nesoulady.length}*${chybi ? ` (z toho ${chybi} chybí v kalendáři)` : ""} · drobných rozdílů: ${s.oranzovych} · porovnáno ${s.porovnano} událostí`,
    ...radky,
    ...(dalsi > 0 ? [`… a dalších ${dalsi} – celý přehled v AppKoo`] : []),
  ].join("\n") + odkaz;
}

export interface NastaveniSouhrnu {
  /** adresa příchozího webhooku prostoru v Google Chatu (tajný údaj – jen v proměnné prostředí) */
  webhook: string;
  /** od které hodiny (Praha) se souhrn posílá; výchozí 7 */
  hodina?: number;
  dni?: number;
  appkoo?: string | null;
}

/**
 * Pošle souhrn jednou denně v pracovní den: první běh jobu po `hodina`:00. Značka v sync_stav zaručí,
 * že se neodešle dvakrát (ani při souběhu dvou běhů). Vrací null, když se dnes neposílá nebo už bylo posláno.
 */
export async function denniSouhrn(
  db: Dotaz,
  technici: { jmeno: string; nazevVKalendari: string; kalendar: string }[],
  n: NastaveniSouhrnu,
  ted: Date,
  fetchFn: typeof fetch = fetch,
): Promise<{ nesouladu: number; oranzovych: number; porovnano: number } | null> {
  const den = ted.getUTCDay();
  if (den === 0 || den === 6 || ted.getUTCHours() < (n.hodina ?? 7)) return null;
  const klic = `souhrn:${isoDate(ted)}`;
  const { rows } = await db.query<{ klic: string }>("INSERT INTO sync_stav (klic, kdy) VALUES ($1, now()) ON CONFLICT (klic) DO NOTHING RETURNING klic", [klic]);
  if (!rows.length) return null;
  try {
    const s = await nactiSouhrn(db, technici, ted, n.dni ?? 7);
    const r = await fetchFn(n.webhook, { method: "POST", headers: { "content-type": "application/json; charset=UTF-8" }, body: JSON.stringify({ text: textSouhrnu(s, n.appkoo) }) });
    if (!r.ok) throw new Error(`Google Chat odpověděl ${r.status}`);
    await db.query("DELETE FROM sync_stav WHERE klic LIKE 'souhrn:%' AND klic <> $1", [klic]);
    return { nesouladu: s.nesoulady.length, oranzovych: s.oranzovych, porovnano: s.porovnano };
  } catch (e) {
    // neodesláno → značku vrátit, další běh (za 15 min) to zkusí znovu
    await db.query("DELETE FROM sync_stav WHERE klic = $1", [klic]).catch(() => undefined);
    throw e;
  }
}

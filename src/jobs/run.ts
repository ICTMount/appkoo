// Spouštěcí skript Cloud Run jobu „appkoo-import“ – spouští ho Cloud Scheduler (každých 15 min).
//
// Proměnné prostředí:
//   DATABASE_URL          připojení k Cloud SQL (secret), např. postgresql://appkoo:…@/appkoo?host=/cloudsql/…
//   MWF_SLOZKA            ID složky s MWF exporty na Google Drive (nasdílená servisnímu účtu jako čtenáři)
//   NOTIFIKACE_SLOZKA     volitelně: ID složky s notifikačními PDF z MWF (<MWF ID aktivity>.pdf), nasdílená stejně
//   GMAIL_SCHRANKA        volitelně: schránka s exporty v příloze (vyžaduje delegaci v rámci domény)
//   POVOLENI_ODESILATELE  volitelně: povolení odesílatelé e-mailů, čárkami (výchozí @ictmount.com)
//   STARY_EXPORT_HODIN    volitelně: po kolika hodinách bez nového exportu zalogovat varování (výchozí 6)
//   SOUHRN_CHAT_WEBHOOK   volitelně (secret): příchozí webhook prostoru v Google Chatu – denní souhrn nesouladů MWF ↔ kalendář
//   SOUHRN_HODINA         volitelně: od které hodiny (Praha) se souhrn v pracovní den pošle (výchozí 7)
//   SOUHRN_DNI            volitelně: kolik dnů dopředu souhrn pokrývá (výchozí 7)
//   APPKOO_URL            volitelně: adresa aplikace do odkazů ve zprávě
//
// Výstup jsou řádky JSON pro Cloud Logging (pole „severity“). Když některý zdroj nejde načíst,
// job skončí s kódem 1 → Cloud Run ho označí jako neúspěšný a Monitoring pošle upozornění.

import { pathToFileURL } from "node:url";
import type { Db } from "../db/db.js";
import { pgDb, ts } from "../db/db.js";
import { tedPraha } from "../domain/time.js";
import { drive as driveApi } from "@googleapis/drive";
import { GoogleAuth } from "google-auth-library";
import { driveZdroj, gmailZdroj, type ZdrojExportu } from "../ingest/google.js";
import { importujNotifikace } from "../ingest/notifikace.js";
import { casExportu } from "../ingest/prijem.js";
import { spustImport, type ZaznamBehu } from "./importJob.js";
import { calendar as calendarApi } from "@googleapis/calendar";
import { delegace } from "../google/delegace.js";
import { odemkniSync, synchronizujChat, synchronizujKalendare, zamekSync } from "../zdroje/sync.js";
import { propisKombinaceVsem } from "../gcal/kombinaceKalendar.js";
import { kalendarApi } from "../gcal/kalendar.js";
import { denniSouhrn } from "../gcal/souhrn.js";
import { techniciZCiselniku } from "../plan/planovac.js";
import { nactiCiselnik } from "../db/ciselniky.js";

export type Zavaznost = "INFO" | "WARNING" | "ERROR";
export type Logger = (severity: Zavaznost, message: string, data?: Record<string, unknown>) => void;

export const jsonLog: Logger = (severity, message, data = {}) => {
  console.log(JSON.stringify({ severity, message, ...data }));
};

/**
 * Čitelný popis chyby. U chyb Google API (gaxios) přidá důvod z odpovědi a volanou adresu,
 * protože samotné „Request failed with status code 403“ neřekne, co je špatně.
 */
export function popisChyby(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const g = e as Error & {
    response?: { status?: number; data?: unknown };
    config?: { url?: unknown };
  };
  const casti = [e.message];
  const data = g.response?.data;
  let detail: unknown = data;
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) detail = Buffer.from(data as ArrayBuffer).toString("utf8");
  if (typeof detail === "string") {
    try { detail = JSON.parse(detail); } catch { /* text ponechat */ }
  }
  const err = (detail as { error?: { message?: string; errors?: { reason?: string }[] } } | undefined)?.error;
  if (err?.message) casti.push(`důvod: ${err.message}${err.errors?.[0]?.reason ? ` (${err.errors[0].reason})` : ""}`);
  else if (typeof detail === "string" && detail.trim()) casti.push(`odpověď: ${detail.trim().slice(0, 300)}`);
  const url = g.config?.url ? String(g.config.url).split("?")[0] : undefined;
  if (url) casti.push(`adresa: ${url}`);
  return casti.join(" | ");
}

/** Obalí zdroj, aby šlo poznat jeho výpadek – spustImport chybu jen zaloguje a pokračuje dál. */
export function sledovanyZdroj(nazev: string, z: ZdrojExportu, chyby: string[]): ZdrojExportu {
  return {
    async nacti(od, znama) {
      try {
        return await z.nacti(od, znama);
      } catch (e) {
        chyby.push(`${nazev}: ${popisChyby(e)}`);
        throw e;
      }
    },
    oznacZpracovano: (d) => z.oznacZpracovano(d),
  };
}

export interface VysledekBehu {
  vysledky: ZaznamBehu[];
  chyby: string[];
  /** stáří posledního importovaného exportu v hodinách (null = zatím žádný) */
  stariExportuHodin: number | null;
  /** návratový kód procesu: 0 = v pořádku, 1 = výpadek zdroje */
  kod: 0 | 1;
}

/**
 * Oprava času dřívějších importů: ranní exporty s jednocifernou hodinou v názvu („20261019 8_59.csv“)
 * se dřív uložily s časem přijetí v UTC (o 2 h dřív). Čas se přepočítá z názvu souboru; opravené řádky se zalogují.
 */
export async function opravCasyExportu(db: Db, log: Logger = jsonLog): Promise<number> {
  const { rows } = await db.query<{ id: number; soubor: string; export_at: Date | null }>(
    "SELECT id, soubor, export_at FROM import_run WHERE vysledek = 'importovano' AND soubor ~ '[ _-][0-9][_:.-][0-9]{2}[^0-9]'",
  );
  let opraveno = 0;
  for (const r of rows) {
    const { at, zNazvu } = casExportu(r.soubor, new Date(0));
    if (!zNazvu || !r.export_at) continue;
    // opravit jen přesně tu starou chybu: uložený čas = UTC, tj. o 1 h (zima) / 2 h (léto) dřív než v názvu
    const posun = at.getTime() - new Date(r.export_at).getTime();
    if (posun !== 3_600_000 && posun !== 7_200_000) continue;
    await db.query("UPDATE import_run SET export_at = $1 WHERE id = $2", [ts(at), r.id]);
    opraveno++;
    log("INFO", `Opraven čas exportu podle názvu: ${r.soubor}`, { soubor: r.soubor });
  }
  return opraveno;
}

/** Jeden běh importu: načte zdroje, uloží exporty, zkontroluje stáří posledního exportu. */
export async function behImportu(
  db: Db,
  zdroje: { nazev: string; zdroj: ZdrojExportu }[],
  opts: { povoleniOdesilatele?: string[]; staryExportHodin?: number; ted?: Date; log?: Logger } = {},
): Promise<VysledekBehu> {
  const log = opts.log ?? jsonLog;
  const chyby: string[] = [];
  const sledovane = zdroje.map(({ nazev, zdroj }) => sledovanyZdroj(nazev, zdroj, chyby));

  try {
    await opravCasyExportu(db, log);
  } catch (e) {
    log("WARNING", `Oprava časů exportů selhala: ${popisChyby(e)}`);
  }
  const vysledky = await spustImport(db, sledovane, opts.povoleniOdesilatele?.length ? opts.povoleniOdesilatele : undefined);
  for (const v of vysledky) {
    log(v.vysledek === "odmitnout" ? "WARNING" : "INFO", `${v.vysledek}: ${v.soubor}`, {
      soubor: v.soubor,
      zdroj: v.zdroj,
      vysledek: v.vysledek,
      ...(v.duvod ? { duvod: v.duvod } : {}),
      ...(v.ulozeno ? { ulozeno: v.ulozeno } : {}),
    });
  }
  for (const c of chyby) log("ERROR", `Zdroj exportu nedostupný – ${c}`, { vypadek_zdroje: true });

  // Hlídání „nový export nepřišel“: časy v DB jsou místní čas Praha uložený jako UTC (src/domain/time.ts)
  // (rozdíl se počítá v SQL, aby nezáleželo na tom, jak ovladač převádí timestamp bez zóny)
  const { rows } = await db.query<{ hodin: number | string | null }>(
    "SELECT extract(epoch FROM ($1::timestamp - max(export_at))) / 3600 AS hodin FROM import_run WHERE vysledek = 'importovano'",
    [ts(opts.ted ?? tedPraha())],
  );
  const hodin = rows[0]?.hodin;
  const stariExportuHodin = hodin === null || hodin === undefined ? null : Math.round(Number(hodin) * 10) / 10;
  const limit = opts.staryExportHodin ?? 6;
  if (stariExportuHodin !== null && stariExportuHodin > limit) {
    log("WARNING", `Poslední importovaný MWF export je starý ${stariExportuHodin} h (limit ${limit} h).`, { stary_export: true, stari_hodin: stariExportuHodin });
  }

  const souhrn = {
    importovano: vysledky.filter((v) => v.vysledek === "importovat").length,
    preskoceno: vysledky.filter((v) => v.vysledek === "preskocit").length,
    odmitnuto: vysledky.filter((v) => v.vysledek === "odmitnout").length,
    vypadky: chyby.length,
    stari_hodin: stariExportuHodin,
  };
  log(chyby.length ? "ERROR" : "INFO", "Běh importu dokončen", { souhrn });

  return { vysledky, chyby, stariExportuHodin, kod: chyby.length ? 1 : 0 };
}

async function main(): Promise<number> {
  const env = process.env;
  if (!env.DATABASE_URL) throw new Error("Chybí proměnná DATABASE_URL.");
  if (!env.MWF_SLOZKA) throw new Error("Chybí proměnná MWF_SLOZKA (ID složky s MWF exporty na Drive).");

  const zdroje = [{ nazev: "drive", zdroj: driveZdroj(env.MWF_SLOZKA) }];
  if (env.GMAIL_SCHRANKA) zdroje.push({ nazev: "email", zdroj: gmailZdroj({ schranka: env.GMAIL_SCHRANKA }) });

  const db = pgDb(env.DATABASE_URL);
  const { kod } = await behImportu(db, zdroje, {
    povoleniOdesilatele: env.POVOLENI_ODESILATELE?.split(",").map((s) => s.trim()).filter(Boolean),
    staryExportHodin: env.STARY_EXPORT_HODIN ? Number(env.STARY_EXPORT_HODIN) : undefined,
  });
  if (env.NOTIFIKACE_SLOZKA) {
    // notifikační PDF: chyba tu nesmí shodit import exportů – jen se zaloguje
    try {
      const api = driveApi({ version: "v3", auth: new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/drive.readonly"] }) });
      const v = await importujNotifikace(db, api, env.NOTIFIKACE_SLOZKA);
      jsonLog(v.chyb || !v.veSlozce ? "WARNING" : "INFO", `Notifikační PDF: ve složce ${v.veSlozce}, načteno ${v.nacteno}, chyb ${v.chyb}${v.zprávy.length ? ` – ${v.zprávy[0]}` : ""}`, { notifikace: v });
    } catch (e) {
      jsonLog("ERROR", `Notifikační PDF nejdou načíst: ${popisChyby(e)}`, { notifikace_vypadek: true });
    }
  }
  // kalendáře techniků a Chat do databáze – web pak nečeká na Google (stejná delegace jako web)
  if (env.DELEGACE_UZIVATEL && env.SERVISNI_UCET) {
    if (!(await zamekSync(db))) {
      jsonLog("WARNING", "Synchronizace kalendářů a Chatu přeskočena – předchozí běh ještě běží", { sync_preskoceno: true });
      return kod;
    }
    try {
      const d = delegace(env.SERVISNI_UCET, env.DELEGACE_UZIVATEL);
      try {
        const cal = calendarApi({ version: "v3", auth: (await d.klient()) as never });
        const k = await synchronizujKalendare(db, cal);
        jsonLog("INFO", `Kalendáře synchronizovány: ${k.kalendaru} kalendářů, ${k.udalosti} změněných událostí (${k.plne} plně) za ${Math.round(k.ms / 1000)} s`, { sync_kalendare: k });
        // kombinované objednávky (FTTH + IPTV / MESH) → do událostí techniků, které nevznikly v AppKoo
        try {
          const p = await propisKombinaceVsem(db, kalendarApi(), new Date());
          if (p.zakazek) jsonLog("INFO", `Kombinované objednávky v kalendářích: ${p.zakazek} zakázek, ${p.udalosti} událostí, ${p.upraveno} doplněno, ${p.chyby} chyb`, { kombinace_kalendar: p });
        } catch (e) {
          jsonLog("ERROR", `Propsání kombinovaných objednávek do kalendářů selhalo: ${popisChyby(e)}`, { sync_vypadek: "kombinace" });
        }
      } catch (e) {
        jsonLog("ERROR", `Synchronizace kalendářů selhala: ${popisChyby(e)}`, { sync_vypadek: "kalendare" });
      }
      // denní souhrn nesouladů MWF ↔ kalendář do Google Chatu: jednou za pracovní den, první běh po SOUHRN_HODINA
      if (env.SOUHRN_CHAT_WEBHOOK) {
        try {
          const v = await denniSouhrn(db, techniciZCiselniku(await nactiCiselnik(db, "technici")), {
            webhook: env.SOUHRN_CHAT_WEBHOOK,
            ...(env.SOUHRN_HODINA ? { hodina: Number(env.SOUHRN_HODINA) } : {}),
            ...(env.SOUHRN_DNI ? { dni: Number(env.SOUHRN_DNI) } : {}),
            appkoo: env.APPKOO_URL ?? null,
          }, tedPraha());
          if (v) jsonLog("INFO", `Denní souhrn nesouladů odeslán do Chatu: ${v.nesouladu} nesouladů, ${v.oranzovych} drobných rozdílů, porovnáno ${v.porovnano} událostí`, { souhrn: v });
        } catch (e) {
          // adresa webhooku je tajná – do logu jen text chyby
          jsonLog("ERROR", `Denní souhrn nesouladů se nepodařilo odeslat: ${e instanceof Error ? e.message : String(e)}`, { souhrn_vypadek: true });
        }
      }
      const prostory = (env.CHAT_PROSTORY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (prostory.length) {
        try {
          const c = await synchronizujChat(db, prostory, (await (await d.klient()).getAccessToken()).token ?? "");
          jsonLog("INFO", `Chat synchronizován: ${c.prostoru} prostorů, ${c.novych} nových zpráv za ${Math.round(c.ms / 1000)} s`, { sync_chat: c });
        } catch (e) {
          jsonLog("ERROR", `Synchronizace Chatu selhala: ${popisChyby(e)}`, { sync_vypadek: "chat" });
        }
      }
    } finally {
      await odemkniSync(db).catch(() => undefined);
    }
  }
  return kod;
}

// Spuštění jen při přímém volání (ne při importu z testů)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (kod) => process.exit(kod),
    (e) => {
      jsonLog("ERROR", `Import selhal: ${e instanceof Error ? e.message : String(e)}`, { stack: e instanceof Error ? e.stack : undefined });
      process.exit(1);
    },
  );
}

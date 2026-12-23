// Styly jako samostatné soubory: prohlížeč si je uloží a při dalším kliknutí je už nestahuje
// (dřív se 38–59 kB stylů posílalo v každé stránce). Adresa nese otisk obsahu, takže po nasazení
// nové verze se načte nový soubor sám.

import { createHash } from "node:crypto";

const STYLY = new Map<string, string>(); // cesta → obsah
const PODLE_NAZVU = new Map<string, string>(); // název → obsah (aktuální verze)

/** Zaregistruje styl a vrátí značku <link> do hlavičky stránky */
export function odkazStylu(nazev: string, css: string): string {
  const cesta = `/styl/${nazev}-${createHash("sha256").update(css).digest("hex").slice(0, 12)}.css`;
  STYLY.set(cesta, css);
  PODLE_NAZVU.set(nazev, css);
  return `<link rel="stylesheet" href="${cesta}">`;
}

/**
 * Soubor stylu podle cesty. Přesná shoda otisku = neměnný obsah (dlouhá mezipaměť).
 * Jiný otisk téhož názvu (stránka z novější/starší revize během nasazení) = aktuální styl bez ukládání,
 * aby stránka nikdy nezůstala bez stylů.
 */
export function souborStylu(cesta: string): { telo: string; trvale: boolean } | null {
  const presne = STYLY.get(cesta);
  if (presne !== undefined) return { telo: presne, trvale: true };
  const m = /^\/styl\/([a-z]+)-[0-9a-f]{12}\.css$/.exec(cesta);
  const nahrada = m && PODLE_NAZVU.get(m[1]!);
  return nahrada ? { telo: nahrada, trvale: false } : null;
}

// v54: ikony zamiast emotek – pliki w client/img/icons (rysunki Patryka: .png, dorysowane w tym samym stylu: .svg).
// W tekstach pisze się {nazwa}, np. „{alarm} POŚCIG”: rich() zamienia to na obrazek w HTML, a textSprite (signs.js) rysuje
// go na tabliczce w świecie gry. Podmiana ikony = wrzucenie nowego pliku i ewentualnie zmiana rozszerzenia poniżej.
export const ICONS = {
  alarm: 'png', 'klodka-zamknieta': 'png', 'klodka-otwarta': 'png', pieniadze: 'png', paczka: 'png', ostrzezenie: 'png', lotnia: 'png', winda: 'png', deszcz: 'png',
  diamenty: 'svg', zloto: 'svg', zegarki: 'svg', pierscionki: 'svg', perly: 'svg', naszyjniki: 'svg', cel: 'svg', klucz: 'svg',
};
export const iconUrl = (n) => `img/icons/${n}.${ICONS[n]}`;
const TOKEN = /\{([a-z-]+)\}/g;
export const iconHtml = (n) => (ICONS[n] ? `<img class="icn" src="${iconUrl(n)}" alt="">` : '');
export const rich = (html) => html.replace(TOKEN, (_, n) => iconHtml(n));
// Tekst pocięty na kawałki dla płótna: napisy i { icon: nazwa }.
export function parts(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(TOKEN)) { if (m.index > at) out.push(text.slice(at, m.index)); if (ICONS[m[1]]) out.push({ icon: m[1] }); at = m.index + m[0].length; }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
const IMG = {};
export function iconImage(n) { if (!IMG[n]) { IMG[n] = new Image(); IMG[n].src = iconUrl(n); } return IMG[n]; }

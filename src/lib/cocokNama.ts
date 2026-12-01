/* Pencocokan nama untuk impor data dari Excel HRD (ejaan berbeda, disingkat, urutan kata). Hasil < 1 selalu perlu dikonfirmasi HC. */
export const tokenNama = (t: unknown) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
export const namaSama = (a: unknown, b: unknown) => tokenNama(a).join(' ') === tokenNama(b).join(' ');

function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/* 0..1: rata-rata kemiripan kata nama yang lebih pendek terhadap nama yang lebih panjang (singkatan "S" = "Saragih" dianggap mirip) */
export function miripNama(a: string, b: string): number {
  const ta = tokenNama(a), tb = tokenNama(b);
  if (!ta.length || !tb.length) return 0;
  if (ta.join('') === tb.join('')) return 0.98;                       // beda spasi saja: "SERLI YANTI" = "Serliyanti"
  const [pendek, panjang] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const sim = (x: string, y: string) => (x === y ? 1 : (x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y)) ? 0.9 : 1 - lev(x, y) / Math.max(x.length, y.length));
  const skor = pendek.reduce((t, x) => t + Math.max(...panjang.map((y) => sim(x, y))), 0) / pendek.length;
  return skor * (0.85 + 0.15 * pendek.length / panjang.length);
}
/* kandidat terbaik (skor dalam persen) */
export function kandidatNama<T extends { nama: string }>(nama: string, daftar: T[], min = 0.6, n = 3) {
  return daftar.map((x) => ({ x, skor: miripNama(nama, x.nama) })).filter((k) => k.skor >= min).sort((a, z) => z.skor - a.skor).slice(0, n)
    .map((k) => ({ ...k.x, skor: Math.round(k.skor * 100) }));
}
/* "FAHRUROJI PANJAITAN" -> "Fahruroji Panjaitan", "M. ABDUL" -> "M. Abdul", "BR. BANGUN" -> "Br. Bangun" */
export const namaRapi = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_m, a, b) => a + b.toUpperCase());

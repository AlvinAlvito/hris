/* Unduh tabel rekap sebagai gambar JPG (untuk diteruskan ke grup WhatsApp), digambar langsung di canvas
   tanpa pustaka tambahan. Tampilan selalu terang agar terbaca jelas di HP siapa pun. */

export type KolomGambar = { judul: string; lebar: number; rata?: 'kiri' | 'tengah' };
export type SelGambar = string | { teks: string; warna: string; latar: string };   // warna = badge
export type OpsiGambarTabel = { judul: string; subjudul?: string; kolom: KolomGambar[]; baris: SelGambar[][]; namaFile: string; catatan?: string };

const HURUF = '"Jakarta", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const C = { latar: '#ffffff', ink: '#0f172a', mut: '#64748b', garis: '#e2e8f0', kepala: '#b91c1c', kepalaInk: '#ffffff', zebra: '#f8fafc' };

function muatGambar(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => { const g = new Image(); g.onload = () => ok(g); g.onerror = () => ok(null); g.src = src; });
}
/* potong teks agar muat dalam lebar tertentu, maksimal sejumlah baris */
function bungkus(ctx: CanvasRenderingContext2D, teks: string, lebar: number, maks = 2): string[] {
  const kata = teks.split(/\s+/).filter(Boolean), hasil: string[] = [];
  let baris = '';
  for (const k of kata) {
    const coba = baris ? baris + ' ' + k : k;
    if (ctx.measureText(coba).width <= lebar) { baris = coba; continue; }
    if (baris) hasil.push(baris);
    baris = k;
    if (hasil.length === maks) break;
  }
  if (hasil.length < maks && baris) hasil.push(baris);
  if (hasil.length > maks) hasil.length = maks;
  const sisa = kata.join(' ') !== hasil.join(' ');
  if (sisa && hasil.length) {
    let akhir = hasil[hasil.length - 1];
    while (akhir && ctx.measureText(akhir + '…').width > lebar) akhir = akhir.slice(0, -1);
    hasil[hasil.length - 1] = akhir + '…';
  }
  return hasil.length ? hasil : [''];
}

export async function buatGambarTabel(o: OpsiGambarTabel): Promise<Blob> {
  try { await document.fonts?.ready; } catch { /* font bawaan */ }
  const S = 2, PAD = 36, lebarTabel = o.kolom.reduce((a, k) => a + k.lebar, 0), W = lebarTabel + PAD * 2;
  const ukur = document.createElement('canvas').getContext('2d')!;
  ukur.font = `500 15px ${HURUF}`;
  // tinggi tiap baris mengikuti teks terpanjang (maks 2 baris per sel)
  const isi = o.baris.map((r) => r.map((sel, i) => typeof sel === 'string' ? bungkus(ukur, sel || '—', o.kolom[i].lebar - 24) : [sel.teks]));
  const tinggi = isi.map((r) => Math.max(44, 20 + Math.max(...r.map((l) => l.length)) * 21));
  const KEPALA = 96, HEAD = 42, KAKI = 56;
  const H = KEPALA + HEAD + tinggi.reduce((a, b) => a + b, 0) + (o.baris.length ? 0 : 60) + KAKI + PAD;
  const cv = document.createElement('canvas');
  cv.width = W * S; cv.height = H * S;
  const ctx = cv.getContext('2d')!;
  ctx.scale(S, S);
  ctx.fillStyle = C.latar; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';

  // kop: logo + judul + tanggal
  const logo = await muatGambar('/logo-posi.png');
  let x = PAD;
  if (logo) { const t = 44, l = (logo.width / logo.height) * t; ctx.drawImage(logo, PAD, 26, l, t); x = PAD + l + 16; }
  ctx.fillStyle = C.ink; ctx.font = `800 24px ${HURUF}`; ctx.fillText(o.judul, x, 40);
  if (o.subjudul) { ctx.fillStyle = C.mut; ctx.font = `500 15px ${HURUF}`; ctx.fillText(o.subjudul, x, 66); }

  // kepala tabel
  let y = KEPALA;
  ctx.fillStyle = C.kepala;
  ctx.beginPath(); ctx.roundRect(PAD, y, lebarTabel, HEAD, [10, 10, 0, 0]); ctx.fill();
  ctx.fillStyle = C.kepalaInk; ctx.font = `700 14px ${HURUF}`;
  let cx = PAD;
  for (const k of o.kolom) {
    ctx.textAlign = k.rata === 'tengah' ? 'center' : 'left';
    ctx.fillText(k.judul.toUpperCase(), k.rata === 'tengah' ? cx + k.lebar / 2 : cx + 12, y + HEAD / 2);
    cx += k.lebar;
  }
  y += HEAD;

  // baris data
  ctx.font = `500 15px ${HURUF}`;
  o.baris.forEach((r, bi) => {
    const h = tinggi[bi];
    if (bi % 2) { ctx.fillStyle = C.zebra; ctx.fillRect(PAD, y, lebarTabel, h); }
    let cx2 = PAD;
    r.forEach((sel, i) => {
      const k = o.kolom[i], tengah = k.rata === 'tengah';
      if (typeof sel === 'string') {
        ctx.fillStyle = i === 1 ? C.ink : '#334155'; ctx.font = `${i === 1 ? 700 : 500} 15px ${HURUF}`;
        ctx.textAlign = tengah ? 'center' : 'left';
        const l = isi[bi][i], awal = y + h / 2 - ((l.length - 1) * 21) / 2;
        l.forEach((t, j) => ctx.fillText(t, tengah ? cx2 + k.lebar / 2 : cx2 + 12, awal + j * 21));
      } else {
        ctx.font = `700 13px ${HURUF}`;
        const lb = Math.min(ctx.measureText(sel.teks).width + 22, k.lebar - 16), bx = tengah ? cx2 + (k.lebar - lb) / 2 : cx2 + 10;
        ctx.fillStyle = sel.latar; ctx.beginPath(); ctx.roundRect(bx, y + h / 2 - 13, lb, 26, 13); ctx.fill();
        ctx.fillStyle = sel.warna; ctx.textAlign = 'center'; ctx.fillText(sel.teks, bx + lb / 2, y + h / 2 + 1);
      }
      cx2 += k.lebar;
    });
    y += h;
    ctx.strokeStyle = C.garis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, y - 0.5); ctx.lineTo(PAD + lebarTabel, y - 0.5); ctx.stroke();
  });
  if (!o.baris.length) { ctx.fillStyle = C.mut; ctx.textAlign = 'center'; ctx.fillText('Tidak ada data.', W / 2, y + 30); y += 60; }
  // bingkai tabel
  ctx.strokeStyle = C.garis; ctx.beginPath(); ctx.roundRect(PAD + 0.5, KEPALA + 0.5, lebarTabel - 1, y - KEPALA - 1, [10, 10, 10, 10]); ctx.stroke();

  // kaki: sumber & waktu unduh
  ctx.textAlign = 'left'; ctx.fillStyle = C.mut; ctx.font = `500 13px ${HURUF}`;
  const kini = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  ctx.fillText(o.catatan ?? `Sumber: HRIS POSI · diunduh ${kini} WIB`, PAD, y + 30);

  const blob: Blob | null = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Gambar gagal dibuat');
  return blob;
}
export const namaFileGambar = (nama: string) => nama.replace(/[^\w.-]+/g, '-') + '.jpg';
export async function unduhGambarTabel(o: OpsiGambarTabel): Promise<void> {
  const blob = await buatGambarTabel(o);
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = namaFileGambar(o.namaFile);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

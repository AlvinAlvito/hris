/* Grafik & persentase Laporan Absensi per kategori (Hadir, Terlambat, WFH, …) untuk rentang tanggal terpilih.
   Dihitung di klien dari baris lap_harian (semua karyawan), lalu digambar sebagai dua halaman JPG:
   halaman 1 grafik, halaman 2 persentase. Tampilan selalu terang agar jelas dibaca / dicetak. */

export type BarisAbs = { tanggal: string; userId: number; nama: string; nik: string; divisi: string; kategori: string; status: string; menitTelat: number };
type Basis = 'kerja' | 'hadir' | 'semua';
export type InfoKat = { judul: string; satuan: string; warna: string; muda: string; basis: Basis };

/* basis persentase: hari kerja (hadir + cuti + izin + tanpa keterangan), hari hadir (untuk terlambat / WFH / dinas), atau semua hari */
export const INFO_KAT: Record<string, InfoKat> = {
  hadir: { judul: 'Kehadiran', satuan: 'hari hadir', warna: '#15803d', muda: '#dcfce7', basis: 'kerja' },
  telat: { judul: 'Keterlambatan', satuan: 'kali terlambat', warna: '#c2410c', muda: '#ffedd5', basis: 'hadir' },
  wfh: { judul: 'WFH', satuan: 'hari WFH', warna: '#1d4ed8', muda: '#dbeafe', basis: 'hadir' },
  dlk: { judul: 'Dinas Luar Kota', satuan: 'hari dinas', warna: '#0f766e', muda: '#ccfbf1', basis: 'hadir' },
  cuti: { judul: 'Cuti', satuan: 'hari cuti', warna: '#7e22ce', muda: '#f3e8ff', basis: 'kerja' },
  izin: { judul: 'Izin / Sakit', satuan: 'hari izin / sakit', warna: '#b45309', muda: '#fef3c7', basis: 'kerja' },
  alpa: { judul: 'Tanpa Keterangan', satuan: 'hari tanpa keterangan', warna: '#b91c1c', muda: '#fee2e2', basis: 'kerja' },
  libur: { judul: 'Libur', satuan: 'hari libur', warna: '#475569', muda: '#e2e8f0', basis: 'semua' },
};
const LABEL_BASIS: Record<Basis, string> = { kerja: 'hari kerja', hadir: 'hari hadir', semua: 'hari' };

/* sama dengan filter kategori di server (lap_harian) agar angka cocok dengan tabel */
export function cocokKat(k: string, b: BarisAbs) {
  if (k === 'telat') return Number(b.menitTelat) > 0 && b.kategori === 'hadir';
  if (k === 'wfh') return b.status === 'WFH';
  if (k === 'dlk') return b.status === 'Dinas Luar Kota';
  return b.kategori === k;
}
function masukBasis(basis: Basis, b: BarisAbs) {
  if (b.kategori === 'belum') return false;
  if (basis === 'hadir') return b.kategori === 'hadir';
  if (basis === 'kerja') return ['hadir', 'cuti', 'izin', 'alpa'].includes(b.kategori);
  return true;
}

type Kelompok = { nama: string; n: number; basis: number; orang: number; menit: number; divisi?: string; karyawan?: number };
export type Analisis = {
  kat: string; info: InfoKat; dari: string; sampai: string; total: number; basis: number; menit: number;
  orangKena: number; orangTotal: number; perTanggal: { t: string; n: number }[]; perDivisi: Kelompok[]; perOrang: Kelompok[];
};
export function analisis(baris: BarisAbs[], kat: string, dari: string, sampai: string): Analisis {
  const info = INFO_KAT[kat];
  const tgl = new Map<string, number>(), div = new Map<string, Kelompok & { ids: Set<number>; kena: Set<number> }>(), org = new Map<number, Kelompok>();
  for (let t = dari; t <= sampai; t = geser(t)) tgl.set(t, 0);
  let total = 0, basis = 0, menit = 0;
  for (const b of baris) {
    const kena = cocokKat(kat, b), dasar = masukBasis(info.basis, b) || kena;
    const nd = b.divisi || 'Tanpa divisi';
    const d = div.get(nd) ?? { nama: nd, n: 0, basis: 0, orang: 0, menit: 0, ids: new Set(), kena: new Set() };
    const o = org.get(b.userId) ?? { nama: b.nama, divisi: nd, n: 0, basis: 0, orang: 1, menit: 0 };
    d.ids.add(b.userId); div.set(nd, d); org.set(b.userId, o);
    if (dasar) { basis++; d.basis++; o.basis++; }
    if (!kena) continue;
    const m = kat === 'telat' ? Number(b.menitTelat) || 0 : 0;
    total++; menit += m; d.n++; d.menit += m; d.kena.add(b.userId); o.n++; o.menit += m;
    tgl.set(b.tanggal, (tgl.get(b.tanggal) ?? 0) + 1);
  }
  const pr = (x: Kelompok) => (x.basis ? x.n / x.basis : 0);
  const urut = (a: Kelompok, b: Kelompok) => pr(b) - pr(a) || b.n - a.n || a.nama.localeCompare(b.nama, 'id');
  const perOrang = [...org.values()].sort(urut);
  return {
    kat, info, dari, sampai, total, basis, menit, orangKena: perOrang.filter((o) => o.n > 0).length, orangTotal: org.size,
    perTanggal: [...tgl.entries()].map(([t, n]) => ({ t, n })),
    perDivisi: [...div.values()].map(({ ids, kena, ...d }) => ({ ...d, orang: kena.size, karyawan: ids.size })).sort(urut),
    perOrang,
  };
}

/* ---------- gambar ---------- */
const HURUF = '"Jakarta", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const C = { latar: '#ffffff', ink: '#0f172a', mut: '#64748b', garis: '#e2e8f0', grid: '#eef2f7', merah: '#b91c1c', kotak: '#f8fafc', jalur: '#f1f5f9' };
const W = 1240, PAD = 56, SKALA = 2;
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function geser(t: string) { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
const tglPanjang = (t: string) => `${Number(t.slice(8, 10))} ${BULAN_PANJANG[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
const angka = (n: number) => n.toLocaleString('id-ID');
export const persen = (n: number, d: number) => (d ? ((n / d) * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0,0') + '%';
const teksPeriode = (a: Analisis) => (a.dari === a.sampai ? tglPanjang(a.dari) : `${tglPanjang(a.dari)} – ${tglPanjang(a.sampai)}`);

function muatGambar(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => { const g = new Image(); g.onload = () => ok(g); g.onerror = () => ok(null); g.src = src; });
}
function potong(ctx: CanvasRenderingContext2D, teks: string, lebar: number) {
  if (ctx.measureText(teks).width <= lebar) return teks;
  let t = teks;
  while (t && ctx.measureText(t + '…').width > lebar) t = t.slice(0, -1);
  return t + '…';
}
function kotak(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
function teks(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, warna: string, rata: CanvasTextAlign = 'left') {
  ctx.font = `${font} ${HURUF}`; ctx.fillStyle = warna; ctx.textAlign = rata; ctx.fillText(s, x, y);
}

/* kanvas berukuran tetap lebar, tinggi sesuai isi; kop berlogo + garis merah, kaki sumber */
async function kanvas(tinggi: number, judul: string, sub: string) {
  const cv = document.createElement('canvas');
  cv.width = W * SKALA; cv.height = tinggi * SKALA;
  const ctx = cv.getContext('2d')!;
  ctx.scale(SKALA, SKALA); ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.latar; ctx.fillRect(0, 0, W, tinggi);
  ctx.fillStyle = C.merah; ctx.fillRect(0, 0, W, 6);
  const logo = await muatGambar('/logo-posi.png');
  let x = PAD;
  if (logo) { const t = 48, l = (logo.width / logo.height) * t; ctx.drawImage(logo, PAD, 34, l, t); x = PAD + l + 18; }
  teks(ctx, judul, x, 62, '800 26px', C.ink);
  teks(ctx, sub, x, 88, '500 15px', C.mut);
  ctx.fillStyle = C.garis; ctx.fillRect(PAD, 112, W - PAD * 2, 1);
  const kini = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  teks(ctx, `Sumber: HRIS POSI · Laporan Absensi · diunduh ${kini} WIB`, PAD, tinggi - 28, '500 13px', C.mut);
  return { cv, ctx };
}
async function keBlob(cv: HTMLCanvasElement) {
  const blob: Blob | null = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Gambar gagal dibuat');
  return blob;
}
const judulSeksi = (ctx: CanvasRenderingContext2D, s: string, x: number, y: number, ket = '') => {
  teks(ctx, s, x, y, '800 18px', C.ink);
  if (ket) teks(ctx, ket, x, y + 22, '500 13px', C.mut);
};

/* batang mendatar: label kiri, batang, angka di ujung (jumlah · persen) */
function batangMendatar(ctx: CanvasRenderingContext2D, a: Analisis, x: number, y: number, lebar: number, data: Kelompok[], labelW: number, sub = false) {
  const rowH = sub ? 40 : 32, maks = Math.max(1, ...data.map((d) => d.n)), batasW = lebar - labelW - 120;
  data.forEach((d, n) => {
    const yy = y + n * rowH;
    ctx.font = `600 14px ${HURUF}`; teks(ctx, potong(ctx, d.nama, labelW - 12), x, yy + 17, '600 14px', C.ink);
    if (sub && d.divisi) { ctx.font = `500 12px ${HURUF}`; teks(ctx, potong(ctx, d.divisi, labelW - 12), x, yy + 33, '500 12px', C.mut); }
    ctx.fillStyle = C.jalur; kotak(ctx, x + labelW, yy + 6, batasW, 16, 4);
    const w = d.n ? Math.max(4, (d.n / maks) * batasW) : 0;
    if (w) { ctx.fillStyle = a.info.warna; kotak(ctx, x + labelW, yy + 6, w, 16, 4); }
    teks(ctx, `${angka(d.n)}`, x + labelW + batasW + 12, yy + 19, '800 14px', C.ink);
    teks(ctx, persen(d.n, d.basis), x + lebar, yy + 19, '600 13px', C.mut, 'right');
  });
  return data.length * rowH;
}

/* Halaman 1: angka utama, tren harian, per divisi, karyawan terbanyak */
export async function gambarGrafik(a: Analisis): Promise<Blob> {
  const { info } = a, divisi = a.perDivisi.filter((d) => d.basis > 0).sort((x, y) => y.n - x.n || x.nama.localeCompare(y.nama, 'id'));
  const top = [...a.perOrang].filter((o) => o.n > 0).sort((x, y) => y.n - x.n || x.nama.localeCompare(y.nama, 'id')).slice(0, 12);
  const yTren = 270, hTren = 260, yBawah = yTren + hTren + 110;
  const hBawah = Math.max(divisi.length * 32, top.length * 40, 60);
  const tinggi = yBawah + 56 + hBawah + 80;
  const { cv, ctx } = await kanvas(tinggi, `Laporan ${info.judul} Karyawan`, `Grafik · Periode ${teksPeriode(a)} · Yayasan Pendidikan POSI`);

  // angka utama
  const kartu: [string, string, string][] = [
    [`Jumlah ${info.satuan}`, angka(a.total), a.kat === 'telat' ? `total ${angka(a.menit)} menit` : `dalam ${a.perTanggal.length} hari`],
    ['Persentase', persen(a.total, a.basis), `dari ${angka(a.basis)} ${LABEL_BASIS[info.basis]}`],
    ['Karyawan', `${angka(a.orangKena)} orang`, `dari ${angka(a.orangTotal)} karyawan (${persen(a.orangKena, a.orangTotal)})`],
    a.kat === 'telat' ? ['Rata-rata terlambat', `${a.total ? Math.round(a.menit / a.total) : 0} menit`, 'per kejadian']
      : ['Rata-rata per hari', (a.total / Math.max(1, a.perTanggal.length)).toLocaleString('id-ID', { maximumFractionDigits: 1 }), 'orang per hari'],
  ];
  const kw = (W - PAD * 2 - 16 * 3) / 4;
  kartu.forEach(([k, v, s], n) => {
    const x = PAD + n * (kw + 16), y = 136;
    ctx.fillStyle = n === 1 ? info.muda : C.kotak; kotak(ctx, x, y, kw, 100, 14);
    teks(ctx, k, x + 18, y + 28, '600 13px', C.mut);
    teks(ctx, v, x + 18, y + 64, '800 30px', C.ink);
    ctx.font = `500 12px ${HURUF}`; teks(ctx, potong(ctx, s, kw - 36), x + 18, y + 86, '500 12px', C.mut);
  });

  // tren harian (kolom per tanggal)
  judulSeksi(ctx, 'Tren harian', PAD, yTren + 8, `Jumlah ${info.satuan} per tanggal`);
  const gx = PAD + 40, gy = yTren + 46, gw = W - PAD * 2 - 40, gh = hTren - 40;
  const maks = Math.max(1, ...a.perTanggal.map((d) => d.n)), nTik = Math.min(4, maks), langkah = Math.ceil(maks / nTik), atas = langkah * nTik;
  for (let i = 0; i <= nTik; i++) {
    const y = gy + gh - (i / nTik) * gh;
    ctx.fillStyle = i ? C.grid : C.garis; ctx.fillRect(gx, y, gw, 1);
    teks(ctx, angka(langkah * i), gx - 10, y + 4, '500 12px', C.mut, 'right');
  }
  const slot = gw / Math.max(1, a.perTanggal.length), bw = Math.min(28, slot * 0.62);
  const iMaks = a.perTanggal.findIndex((d) => d.n === maks);
  a.perTanggal.forEach((d, n) => {
    const cx = gx + slot * n + slot / 2, h = (d.n / atas) * gh;
    if (d.n) { ctx.fillStyle = info.warna; ctx.beginPath(); ctx.roundRect(cx - bw / 2, gy + gh - h, bw, h, [4, 4, 0, 0]); ctx.fill(); }
    const tgl = Number(d.t.slice(8, 10)), awalBulan = n === 0 || tgl === 1;
    teks(ctx, String(tgl), cx, gy + gh + 18, awalBulan ? '700 12px' : '500 12px', awalBulan ? C.ink : C.mut, 'center');
    if (awalBulan) teks(ctx, BULAN[Number(d.t.slice(5, 7)) - 1], cx, gy + gh + 34, '600 11px', C.mut, 'center');
    if (n === iMaks && d.n) teks(ctx, `${angka(d.n)} (tertinggi)`, Math.min(Math.max(cx, gx + 60), gx + gw - 60), gy + gh - h - 8, '700 12px', C.ink, 'center');
  });

  // per divisi & karyawan terbanyak, berdampingan
  const kolW = (W - PAD * 2 - 48) / 2, x2 = PAD + kolW + 48;
  judulSeksi(ctx, 'Per divisi', PAD, yBawah, `Jumlah · persentase dari ${LABEL_BASIS[info.basis]} divisi`);
  batangMendatar(ctx, a, PAD, yBawah + 40, kolW, divisi, 190);
  judulSeksi(ctx, top.length ? `${top.length} karyawan terbanyak` : 'Karyawan', x2, yBawah, `Jumlah · persentase dari ${LABEL_BASIS[info.basis]} karyawan`);
  if (top.length) batangMendatar(ctx, a, x2, yBawah + 40, kolW, top, 200, true);
  else teks(ctx, `Tidak ada ${info.satuan} pada periode ini.`, x2, yBawah + 64, '500 14px', C.mut);
  return keBlob(cv);
}

/* Halaman 2: tabel persentase per divisi dan per karyawan (dua kolom bila panjang) */
export async function gambarPersen(a: Analisis): Promise<Blob> {
  const { info } = a, telat = a.kat === 'telat';
  const divisi = a.perDivisi.filter((d) => d.basis > 0), orang = a.perOrang.filter((o) => o.basis > 0 || o.n > 0);
  const rowH = 27, duaKolom = orang.length > 22, perKolom = duaKolom ? Math.ceil(orang.length / 2) : orang.length;
  const yDiv = 140, hDiv = 34 + 30 + divisi.length * rowH + 30, yOrg = yDiv + hDiv + 30;
  const tinggi = yOrg + 70 + perKolom * rowH + 90;
  const { cv, ctx } = await kanvas(tinggi, `Persentase ${info.judul} Karyawan`, `Periode ${teksPeriode(a)} · Yayasan Pendidikan POSI`);
  const bawah = `${LABEL_BASIS[info.basis][0].toUpperCase()}${LABEL_BASIS[info.basis].slice(1)}`;

  const kepala = (x: number, y: number, w: number, kol: [string, number, CanvasTextAlign][]) => {
    ctx.fillStyle = C.merah; kotak(ctx, x, y, w, 30, 8);
    for (const [s, cx, r] of kol) teks(ctx, s, cx, y + 20, '700 13px', '#ffffff', r);
  };
  const barisPersen = (x: number, y: number, w: number, n: number, d: number) => {
    const p = d ? n / d : 0;
    ctx.fillStyle = C.jalur; kotak(ctx, x, y + 9, w - 64, 10, 5);
    if (p) { ctx.fillStyle = info.warna; kotak(ctx, x, y + 9, Math.max(4, p * (w - 64)), 10, 5); }
    teks(ctx, persen(n, d), x + w, y + 19, '700 13px', C.ink, 'right');
  };

  // per divisi
  judulSeksi(ctx, 'Per divisi', PAD, yDiv, `Persentase = jumlah ${info.satuan} ÷ ${LABEL_BASIS[info.basis]} seluruh karyawan di divisi itu`);
  const tw = W - PAD * 2, ty = yDiv + 34;
  const kD: [string, number, CanvasTextAlign][] = [['Divisi', PAD + 14, 'left'], ['Karyawan', PAD + 400, 'right'], ['Terkena', PAD + 500, 'right'],
    [bawah, PAD + 610, 'right'], ['Jumlah', PAD + 720, 'right'], ['Persentase', PAD + 760, 'left']];
  kepala(PAD, ty, tw, kD);
  divisi.forEach((d, n) => {
    const y = ty + 30 + n * rowH;
    if (n % 2) { ctx.fillStyle = C.kotak; ctx.fillRect(PAD, y, tw, rowH); }
    ctx.font = `600 13px ${HURUF}`; teks(ctx, potong(ctx, d.nama, 300), PAD + 14, y + 18, '600 13px', C.ink);
    teks(ctx, angka(d.karyawan ?? 0), PAD + 400, y + 18, '500 13px', C.ink, 'right');
    teks(ctx, angka(d.orang), PAD + 500, y + 18, '500 13px', C.ink, 'right');
    teks(ctx, angka(d.basis), PAD + 610, y + 18, '500 13px', C.ink, 'right');
    teks(ctx, angka(d.n), PAD + 720, y + 18, '700 13px', C.ink, 'right');
    barisPersen(PAD + 760, y, tw - 760 - 14, d.n, d.basis);
  });
  const yTot = ty + 30 + divisi.length * rowH;
  ctx.fillStyle = info.muda; ctx.fillRect(PAD, yTot, tw, rowH);
  teks(ctx, 'Seluruh karyawan', PAD + 14, yTot + 18, '800 13px', C.ink);
  teks(ctx, angka(a.orangTotal), PAD + 400, yTot + 18, '700 13px', C.ink, 'right');
  teks(ctx, angka(a.orangKena), PAD + 500, yTot + 18, '700 13px', C.ink, 'right');
  teks(ctx, angka(a.basis), PAD + 610, yTot + 18, '700 13px', C.ink, 'right');
  teks(ctx, angka(a.total), PAD + 720, yTot + 18, '800 13px', C.ink, 'right');
  barisPersen(PAD + 760, yTot, tw - 760 - 14, a.total, a.basis);

  // per karyawan
  judulSeksi(ctx, 'Per karyawan', PAD, yOrg, `Diurutkan dari persentase tertinggi · ${bawah.toLowerCase()} = ${LABEL_BASIS[info.basis]} karyawan itu pada periode ini`);
  const kw = duaKolom ? (tw - 32) / 2 : tw;
  for (let k = 0; k < (duaKolom ? 2 : 1); k++) {
    const x = PAD + k * (kw + 32), y0 = yOrg + 34;
    const cNo = x + 30, cNama = x + 44, cHari = x + kw * 0.56, cN = cHari + 62, cMenit = cN + 62, cP = (telat ? cMenit : cN) + 18;
    const kol: [string, number, CanvasTextAlign][] = [['No', cNo, 'right'], ['Nama', cNama, 'left'], [bawah.replace(/^Hari /, 'Hr '), cHari, 'right'], ['Jml', cN, 'right'], ['Persentase', cP, 'left']];
    if (telat) kol.splice(4, 0, ['Menit', cMenit, 'right']);
    kepala(x, y0, kw, kol);
    orang.slice(k * perKolom, (k + 1) * perKolom).forEach((o, n) => {
      const y = y0 + 30 + n * rowH, no = k * perKolom + n + 1;
      if (n % 2) { ctx.fillStyle = C.kotak; ctx.fillRect(x, y, kw, rowH); }
      teks(ctx, String(no), cNo, y + 18, '500 12px', C.mut, 'right');
      ctx.font = `600 13px ${HURUF}`; teks(ctx, potong(ctx, o.nama, cHari - cNama - 50), cNama, y + 18, '600 13px', C.ink);
      teks(ctx, angka(o.basis), cHari, y + 18, '500 13px', C.ink, 'right');
      teks(ctx, angka(o.n), cN, y + 18, '700 13px', C.ink, 'right');
      if (telat) teks(ctx, angka(o.menit), cMenit, y + 18, '500 13px', C.ink, 'right');
      barisPersen(cP, y, x + kw - 12 - cP, o.n, o.basis);
    });
  }
  return keBlob(cv);
}

export const namaFileLaporan = (a: Analisis, hal: string) =>
  `laporan-${a.info.judul.toLowerCase().replace(/[^a-z]+/g, '-')}-${a.dari}${a.dari !== a.sampai ? '_sd_' + a.sampai : ''}-${hal}.jpg`.replace(/-+/g, '-');

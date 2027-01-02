'use client';
/* Foto aset & label QR (menu Aset, untuk HC / Super Admin / akun GA).
   QR mengarah ke halaman publik /a/<kode> yang bisa dibuka siapa pun tanpa login; label dicetak dan ditempel di perangkat. */
import { useEffect, useRef, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { siapkanLampiran } from '@/lib/klien/berkas';

export type AsetQr = { jenis: 'kendaraan' | 'barang'; id: number; kode: string; foto: string; judul: string; sub: string };
export const tautanAset = (kode: string) => `${typeof window === 'undefined' ? '' : window.location.origin}/a/${kode}`;

const HURUF = '"Jakarta", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const muat = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const g = new Image(); g.onload = () => ok(g); g.onerror = () => ok(null); g.src = src; });
function potong(ctx: CanvasRenderingContext2D, t: string, w: number) {
  if (ctx.measureText(t).width <= w) return t;
  while (t && ctx.measureText(t + '…').width > w) t = t.slice(0, -1);
  return t + '…';
}
/* label 9 x 4,5 cm (1063 x 531 px ≈ 300 dpi): QR kiri, identitas aset kanan */
export async function buatLabelQr(a: AsetQr, perusahaan: string): Promise<string> {
  const Q = await import('qrcode');
  const W = 1063, H = 531, P = 34;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
  ctx.fillStyle = '#b91c1c'; ctx.fillRect(0, 0, W, 14);
  const sisi = H - 14 - P * 2;
  const qr = await muat(await Q.toDataURL(tautanAset(a.kode), { margin: 0, width: sisi, errorCorrectionLevel: 'M' }));
  if (qr) ctx.drawImage(qr, P, 14 + P, sisi, sisi);
  const x = P * 2 + sisi, lebar = W - x - P;
  const logo = await muat('/logo-posi.png');
  let y = 14 + P + 6;
  if (logo) { const t = 62, l = (logo.width / logo.height) * t; ctx.drawImage(logo, x, y, l, t); y += t + 26; }
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#64748b'; ctx.font = `600 24px ${HURUF}`;
  ctx.fillText(potong(ctx, `Aset ${perusahaan}`, lebar), x, y + 10); y += 58;
  ctx.fillStyle = '#0f172a'; ctx.font = `800 40px ${HURUF}`;
  ctx.fillText(potong(ctx, a.judul, lebar), x, y); y += 46;
  if (a.sub) { ctx.font = `600 30px ${HURUF}`; ctx.fillStyle = '#334155'; ctx.fillText(potong(ctx, a.sub, lebar), x, y); }
  ctx.fillStyle = '#0f172a'; ctx.font = `800 30px ${HURUF}`;
  ctx.fillText('KODE ' + a.kode.toUpperCase(), x, H - P - 44);
  ctx.fillStyle = '#64748b'; ctx.font = `500 22px ${HURUF}`;
  ctx.fillText(potong(ctx, 'Pindai QR untuk melihat data aset', lebar), x, H - P - 8);
  return cv.toDataURL('image/png');
}
const namaFile = (a: AsetQr) => `label-qr-${(a.sub || a.judul).replace(/[^\w]+/g, '-').toLowerCase()}-${a.kode}.png`.replace(/-+/g, '-');
function unduh(url: string, nama: string) {
  const el = document.createElement('a'); el.href = url; el.download = nama; document.body.appendChild(el); el.click(); el.remove();
}

/* cetak banyak label sekaligus: jendela baru berisi label 9 x 4,5 cm berjajar, lalu dialog cetak */
export async function cetakLabelQr(daftar: AsetQr[], perusahaan: string) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Jendela cetak diblokir browser. Izinkan pop-up untuk situs ini.');
  w.document.write('<p style="font-family:sans-serif">Menyiapkan label QR…</p>');
  const gambar: string[] = [];
  for (const a of daftar.filter((x) => x.kode)) gambar.push(await buatLabelQr(a, perusahaan));
  w.document.open();
  w.document.write(`<!doctype html><html><head><title>Label QR Aset</title><style>
    @page{size:A4;margin:10mm}body{margin:0;font-family:sans-serif}
    .grid{display:flex;flex-wrap:wrap;gap:4mm}.grid img{width:90mm;height:45mm;display:block;break-inside:avoid}
    .info{padding:8px 0 12px;font-size:13px;color:#475569}@media print{.info{display:none}}</style></head><body>
    <div class="info">${gambar.length} label · ukuran 9 × 4,5 cm · cetak di kertas A4 / stiker, skala 100% (jangan “Fit to page”).</div>
    <div class="grid">${gambar.map((g) => `<img src="${g}">`).join('')}</div>
    <script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`);
  w.document.close();
}

/* input foto di form tambah / ubah aset: pilih (kamera atau galeri) + pratinjau; diunggah setelah data aset tersimpan */
export function InputFotoAset({ foto, pilih }: { foto?: string; pilih: (f: File | null) => void }) {
  const [pratinjau, setPratinjau] = useState(foto ?? ''), input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (pratinjau.startsWith('blob:')) URL.revokeObjectURL(pratinjau); }, [pratinjau]);
  const ganti = (f?: File) => { if (!f) return; setPratinjau(URL.createObjectURL(f)); pilih(f); };
  return (<>
    <label>Foto aset <span className="tiny muted">(opsional, tampil di halaman QR)</span></label>
    <div className="as-input-foto">
      {pratinjau ? <img src={pratinjau} alt="Foto aset" /> : <span className="as-input-kosong"><Ikon n="camera" /></span>}
      <div>
        <input ref={input} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => ganti(e.target.files?.[0])} />
        <button type="button" className="btn soft sm auto" onClick={() => input.current?.click()}><Ikon n="upload" />{pratinjau ? 'Ganti foto' : 'Unggah / ambil foto'}</button>
        {pratinjau && pratinjau.startsWith('blob:') && <button type="button" className="btn ghost sm auto" onClick={() => { setPratinjau(foto ?? ''); pilih(null); if (input.current) input.current.value = ''; }}>Batal</button>}
        <div className="tiny muted">JPG / PNG dari kamera atau galeri, otomatis dikecilkan.</div>
      </div>
    </div>
  </>);
}
/* unggah foto untuk aset yang baru disimpan */
export async function unggahFotoAset(jenis: AsetQr['jenis'], id: number, f: File) {
  const l = await siapkanLampiran(f);
  return api<{ pesan: string; foto: string }>('aset_foto', { jenis, id, gambar: l.data });
}

/* sheet per aset: foto (unggah / ganti / hapus) dan label QR (unduh / buka tautan / salin) */
export function FotoQrAset({ a, selesai }: { a: AsetQr; selesai: () => void }) {
  const { toast, galat, yakin, settings } = useAplikasi();
  const [foto, setFoto] = useState(a.foto), [label, setLabel] = useState(''), [kirim, setKirim] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const perusahaan = settings.perusahaan || 'Yayasan Pendidikan POSI';
  useEffect(() => { if (a.kode) buatLabelQr(a, perusahaan).then(setLabel).catch(galat); }, [a, perusahaan, galat]);
  const pilih = async (f?: File) => {
    if (!f) return;
    setKirim(true);
    try {
      const l = await siapkanLampiran(f);
      const r = await api<{ pesan: string; foto: string }>('aset_foto', { jenis: a.jenis, id: a.id, gambar: l.data });
      setFoto(r.foto); toast(r.pesan); selesai();
    } catch (e) { galat(e); }
    setKirim(false);
    if (input.current) input.current.value = '';
  };
  const hapus = async () => {
    if (!(await yakin('Hapus foto aset ini?', 'Halaman publik aset akan tampil tanpa foto.', { ya: 'Hapus' }))) return;
    api<{ pesan: string }>('aset_foto_hapus', { jenis: a.jenis, id: a.id }).then((r) => { setFoto(''); toast(r.pesan); selesai(); }).catch(galat);
  };
  const url = a.kode ? tautanAset(a.kode) : '';
  return (<>
    <h3><Ikon n="image" />Foto &amp; QR · {a.judul}</h3>
    {a.sub && <div className="tiny muted" style={{ marginTop: -6 }}>{a.sub}</div>}
    <label>Foto aset</label>
    {foto ? <img src={foto} alt={a.judul} className="as-foto-besar" /> : <div className="as-foto-kosong"><Ikon n="image" />Belum ada foto</div>}
    <input ref={input} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => pilih(e.target.files?.[0])} />
    <div className="row" style={{ gap: 8 }}>
      <button className="btn soft" disabled={kirim} onClick={() => input.current?.click()}><Ikon n="upload" />{kirim ? 'Mengunggah…' : foto ? 'Ganti foto' : 'Unggah / ambil foto'}</button>
      {foto && <button className="btn ghost" disabled={kirim} onClick={hapus}><Ikon n="trash-2" />Hapus foto</button>}</div>
    <label>Label QR</label>
    {!a.kode ? <div className="tiny muted">Kode QR sedang disiapkan, tutup lalu buka lagi.</div> : <>
      {label ? <img src={label} alt="Label QR" className="as-label" /> : <div className="skel" style={{ height: 160 }} />}
      <div className="tiny muted" style={{ marginTop: 6, wordBreak: 'break-all' }}>Tautan publik: <a href={url} target="_blank" rel="noreferrer">{url}</a></div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={!label} onClick={() => unduh(label, namaFile(a))}><Ikon n="download" />Unduh label (PNG)</button>
        <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(url).then(() => toast('Tautan disalin'))}><Ikon n="copy" />Salin tautan</button></div>
      <div className="tiny muted" style={{ marginTop: 6 }}>Siapa pun yang memindai QR ini bisa melihat foto, jenis, merk/tipe, nomor seri/plat, kondisi, dan pemegang aset (nama &amp; divisi). Tanggal pajak dan catatan internal tidak ditampilkan.</div>
    </>}
  </>);
}

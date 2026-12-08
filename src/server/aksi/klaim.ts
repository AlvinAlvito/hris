/* Pengajuan Refund & Cashback (menu HRIS untuk semua karyawan) — konsep sama dengan Pengajuan Dana.
   Alur: karyawan isi (draf → kirim) → langsung ke FINS → verifikasi Finance → [Direktur bila di atas batas]
         → Finance mentransfer / menyerahkan tunai + WAJIB unggah bukti → selesai (bukti tampil di sini).
   - Refund   : pengganti Google Form "DAFTAR FORM REFUND 2026" (surat ACC SPV/Manager + bukti chat WA pemohon).
   - Cashback : pengganti sheet "Tracking CashBack" (sekolah, kompetisi, jumlah peserta × potongan). */
import { exec, q, q1, sisipkan, transaksi, type Baris } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { isAdminUp, logAksi, need } from '@/lib/aturan';
import { beriTahu } from '@/lib/notifikasi';
import { antrekanKeFins, bacaLampiranDana, finsAktif, hapusLampiranDana, kirimKeFins, sidik, simpanLampiranDana } from '@/lib/fins';
import type { KumpulanAksi } from '../daftar';

type Jenis = 'refund' | 'cashback';
const NAMA: Record<Jenis, string> = { refund: 'Refund', cashback: 'Cashback' };
export const LABEL_KLAIM: Record<string, string> = {
  draf: 'Draf', dikirim: 'Dikirim ke Finance', verifikasi: 'Sedang diverifikasi Finance', revisi: 'Perlu revisi', direktur: 'Menunggu persetujuan Direktur',
  pencairan: 'Menunggu transfer', selesai: 'Selesai', ditolak: 'Ditolak Finance', batal: 'Dibatalkan',
};
const BISA_UBAH = ['draf', 'revisi'];
const uang = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const jenisSah = (m: Record<string, unknown>): Jenis => (s(m, 'jenis') === 'refund' ? 'refund' : s(m, 'jenis') === 'cashback' ? 'cashback' : gagal('Jenis pengajuan tidak sah'));

async function klaimAda(id: number) {
  const p = await q1('SELECT k.*, u.nama, u.nik, u.jabatan, u.dept FROM klaim_pengajuan k JOIN users u ON u.id=k.user_id WHERE k.id=?', [id]);
  if (!p) gagal('Pengajuan tidak ditemukan', 404);
  return p;
}
async function catat(id: number, status: string, catatan: string, oleh: string) {
  await sisipkan('klaim_riwayat', { klaim_id: id, status, catatan: catatan.slice(0, 1000), oleh_nama: oleh.slice(0, 160) });
}
function ringkas(p: Baris) {
  return { id: p.id, jenis: p.jenis, nomor: p.fins_nomor, penerima: p.penerima_nama, kompetisi: p.kompetisi, sekolah: p.sekolah, nominal: uang(p.nominal),
    status: p.status, statusLabel: LABEL_KLAIM[p.status] ?? p.status, pengaju: p.nama ?? '', nik: p.nik ?? '', metode: p.metode,
    cairNominal: p.cair_nominal == null ? null : uang(p.cair_nominal), cairTanggal: p.cair_tanggal, catatan: p.fins_catatan, diajukan: p.diajukan_at ?? p.created_at };
}

/* kirim isi lengkap + lampiran ke FINS lewat kotak keluar */
async function kirimKeFinsAntre(id: number) {
  const p = await klaimAda(id);
  const lampiran = [];
  for (const l of await q("SELECT jenis, nama, path, mime FROM klaim_lampiran WHERE klaim_id=? AND jenis IN ('acc','bukti')", [id])) {
    const b = await bacaLampiranDana(l.path);
    if (b) lampiran.push({ jenis: l.jenis, nama: l.nama, mime: l.mime, data: b.toString('base64') });
  }
  await antrekanKeFins('klaim.kirim', `klaim:${id}:${Date.now()}`, {
    hris_id: p.id, jenis: p.jenis, pengaju: { id: p.user_id, nama: p.nama, nik: p.nik, jabatan: p.jabatan }, divisi: p.divisi,
    penerima_nama: p.penerima_nama, penerima_hp: p.penerima_hp, kompetisi: p.kompetisi, alasan: p.alasan, sekolah: p.sekolah, provinsi: p.provinsi, kota: p.kota,
    jumlah_peserta: p.jumlah_peserta, potongan: p.potongan, metode: p.metode, nominal: uang(p.nominal),
    bank_nama: p.bank_nama, bank_rekening: p.bank_rekening, bank_atas_nama: p.bank_atas_nama, lampiran,
  });
}

/* ======================= dari FINS (integrasi) ======================= */
const PESAN: Record<string, string> = {
  verifikasi: 'diterima Finance dan sedang diverifikasi', revisi: 'perlu direvisi', direktur: 'menunggu persetujuan Direktur',
  pencairan: 'disetujui dan menunggu transfer', selesai: 'sudah selesai — bukti transfer dapat dilihat', ditolak: 'ditolak Finance', batal: 'dibatalkan',
};
export async function klaimDariFins(d: Record<string, any>) {
  const p = await q1('SELECT * FROM klaim_pengajuan WHERE id=?', [Number(d.hris_id)]);
  if (!p) gagal('Pengajuan tidak ditemukan di HRIS', 404);
  const versi = Number(d.versi) || 0;
  if (versi <= Number(p.fins_versi)) return { abaikan: true };
  const status = String(d.status);
  if (!(status in LABEL_KLAIM)) gagal('Status tidak dikenal');
  await transaksi(async () => {
    await exec('UPDATE klaim_pengajuan SET status=?, fins_versi=?, fins_nomor=?, fins_catatan=?, cair_nominal=?, cair_tanggal=? WHERE id=?',
      [status, versi, String(d.nomor ?? '').slice(0, 30), String(d.catatan ?? '').slice(0, 1000), d.cair_nominal ?? null, d.cair_tanggal ?? null, p.id]);
    const ada = new Set((await q("SELECT sidik FROM klaim_lampiran WHERE klaim_id=? AND jenis='transfer'", [p.id])).map((x) => x.sidik));
    for (const b of Array.isArray(d.transfer) ? d.transfer.slice(0, 5) : []) {
      const buf = Buffer.from(String(b.data ?? ''), 'base64');
      if (!buf.length || ada.has(sidik(buf))) continue;
      const r = await simpanLampiranDana(buf, 'transfer');
      await sisipkan('klaim_lampiran', { klaim_id: p.id, jenis: 'transfer', nama: String(b.nama ?? 'bukti-transfer').slice(0, 200), path: r.path, mime: r.mime, ukuran: r.ukuran, sidik: r.sidik });
    }
    if (status !== p.status) await catat(p.id, status, String(d.catatan ?? ''), 'Finance (FINS)');
  });
  if (status !== p.status && PESAN[status]) {
    const n = NAMA[p.jenis as Jenis];
    await beriTahu([p.user_id], { jenis: 'dana', kunci: `klaim:${p.id}:${versi}`, tautan: `/${p.jenis}?id=${p.id}`,
      judul: `${n} ${d.nomor ? d.nomor + ' ' : ''}${PESAN[status].split(' — ')[0]}`,
      isi: `${n} untuk ${p.penerima_nama} ${PESAN[status]}.${d.catatan ? ' Catatan Finance: ' + String(d.catatan).slice(0, 200) : ''}` });
  }
  return { ok: true };
}

/* Super Admin FINS menghapus refund / cashback (mis. data uji coba) → salinan di HRIS ikut dihapus */
export async function klaimHapusDariFins(d: Record<string, any>) {
  const p = await q1('SELECT id, jenis, penerima_nama, fins_nomor FROM klaim_pengajuan WHERE id=?', [Number(d.hris_id)]);
  if (!p) return { abaikan: true };
  const paths = (await q('SELECT path FROM klaim_lampiran WHERE klaim_id=?', [p.id])).map((x) => String(x.path));
  await transaksi(async () => {
    await exec("DELETE FROM integrasi_outbox WHERE status<>'terkirim' AND kunci LIKE ?", [`klaim:${p.id}:%`]);
    await exec('DELETE FROM klaim_pengajuan WHERE id=?', [p.id]);
  });
  await hapusLampiranDana(paths);
  await exec('INSERT INTO log_aktivitas (user_id,aksi,keterangan,ip,ua) VALUES (NULL,?,?,?,?)',
    ['hapus_klaim_fins', `${NAMA[p.jenis as Jenis]} ${d.nomor || p.fins_nomor || '#' + p.id} untuk ${String(p.penerima_nama).slice(0, 160)} dihapus dari FINS`, 'fins', 'integrasi']);
  return { ok: true };
}

/* pilihan kompetisi dari menu Data Kompetisi di FINS (urut pelaksanaan terbaru), disimpan sementara 1 menit.
   Bila FINS tidak terjangkau: dipakai daftar terakhir yang berhasil, lalu nama kompetisi yang pernah dipakai di HRIS. */
type PilihanKompetisi = { nama: string; jenis: string; tanggal: string };
let cacheKompetisi: { waktu: number; data: PilihanKompetisi[] } | null = null;
async function kompetisiFins(): Promise<{ data: PilihanKompetisi[]; dariFins: boolean }> {
  if (cacheKompetisi && Date.now() - cacheKompetisi.waktu < 60_000) return { data: cacheKompetisi.data, dariFins: true };
  if (finsAktif()) {
    try {
      const d = await kirimKeFins('kompetisi.daftar', {});
      if (Array.isArray(d)) {
        cacheKompetisi = { waktu: Date.now(), data: d.map((x: Baris) => ({ nama: String(x.nama ?? ''), jenis: String(x.jenis ?? ''), tanggal: String(x.tanggal ?? '') })).filter((x) => x.nama) };
        return { data: cacheKompetisi.data, dariFins: true };
      }
    } catch (e) { console.error('[kompetisi dari FINS]', e instanceof Error ? e.message : e); }
  }
  if (cacheKompetisi) return { data: cacheKompetisi.data, dariFins: true };
  const lokal = (await q("SELECT kompetisi FROM klaim_pengajuan WHERE kompetisi<>'' GROUP BY kompetisi ORDER BY MAX(id) DESC LIMIT 60")).map((x) => ({ nama: String(x.kompetisi), jenis: '', tanggal: '' }));
  return { data: lokal, dariFins: false };
}

/* ======================= aksi karyawan ======================= */
export const aksiKlaim: KumpulanAksi = {
  /* karyawan menambah kompetisi yang belum ada; tersimpan di Data Kompetisi FINS lalu langsung bisa dipilih */
  async klaim_kompetisi_tambah(m) {
    const u = await need();
    const nama = s(m, 'nama').replace(/\s+/g, ' ').trim().slice(0, 160), jenis = s(m, 'jenis'), tanggal = s(m, 'tanggal');
    if (nama.length < 3) gagal('Tulis nama kompetisi (minimal 3 huruf)');
    if (jenis !== 'online' && jenis !== 'offline') gagal('Pilih jenis kompetisi: online atau offline');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) gagal('Isi tanggal pelaksanaan');
    if (!finsAktif()) gagal('Sambungan ke FINS belum aktif, kompetisi belum bisa ditambahkan');
    let hasil: Baris;
    try { hasil = await kirimKeFins('kompetisi.tambah', { nama, jenis, tanggal, oleh: u.nama }); }
    catch (e) { gagal(e instanceof Error && !/fetch|abort|ECONN|FINS \d/i.test(e.message) ? e.message : 'Sistem keuangan sedang tidak bisa dihubungi. Coba lagi sebentar.'); }
    cacheKompetisi = null;   // daftar berikutnya langsung memuat kompetisi baru
    await logAksi(u.id, 'tambah_kompetisi', `${hasil.nama} (${hasil.jenis}, ${hasil.tanggal})${hasil.sudahAda ? ' — sudah ada di FINS' : ''}`);
    const pk = await kompetisiFins();
    return { kompetisi: String(hasil.nama), sudahAda: !!hasil.sudahAda, kompetisiPilihan: pk.data,
      pesan: hasil.sudahAda ? `Kompetisi "${hasil.nama}" sudah ada, langsung dipilih` : `Kompetisi "${hasil.nama}" ditambahkan` };
  },
  async klaim_saya(m) {
    const u = await need();
    const jenis = jenisSah(m);
    const semua = !!m.semua && isAdminUp(u);   // HC / Super Admin: pantau semua pengajuan
    const l = await q(`SELECT k.*, u.nama, u.nik FROM klaim_pengajuan k JOIN users u ON u.id=k.user_id WHERE k.jenis=? ${semua ? "AND k.status<>'draf'" : 'AND k.user_id=?'}
      ORDER BY k.id DESC LIMIT 400`, semua ? [jenis] : [jenis, u.id]);
    const rek = await q(`SELECT bank_nama, bank_rekening, bank_atas_nama FROM klaim_pengajuan WHERE user_id=? AND jenis=? AND bank_rekening<>''
      GROUP BY bank_nama, bank_rekening, bank_atas_nama ORDER BY MAX(id) DESC LIMIT 15`, [u.id, jenis]);
    const pk = await kompetisiFins();
    return { item: l.map(ringkas), finsAktif: finsAktif(), bisaSemua: isAdminUp(u), divisi: u.dept ?? '', kompetisi: pk.data.map((x) => x.nama),
      kompetisiPilihan: pk.data, kompetisiDariFins: pk.dariFins,
      rekeningLain: rek.map((x) => ({ nama: x.bank_nama, rekening: x.bank_rekening, atasNama: x.bank_atas_nama })), label: LABEL_KLAIM };
  },

  async klaim_detail(m) {
    const u = await need();
    const p = await klaimAda(i(m, 'id'));
    if (p.user_id !== u.id && !isAdminUp(u)) gagal('Anda tidak berwenang', 403);
    const lamp = await q('SELECT id, jenis, nama, mime, ukuran FROM klaim_lampiran WHERE klaim_id=? ORDER BY id', [p.id]);
    const riw = await q('SELECT * FROM klaim_riwayat WHERE klaim_id=? ORDER BY id DESC', [p.id]);
    const milik = p.user_id === u.id;
    return {
      ...ringkas(p), jabatan: p.jabatan, divisi: p.divisi, penerimaHp: p.penerima_hp, alasan: p.alasan ?? '', provinsi: p.provinsi, kota: p.kota,
      jumlahPeserta: p.jumlah_peserta, potongan: p.potongan == null ? null : uang(p.potongan),
      bank: { nama: p.bank_nama, rekening: p.bank_rekening, atasNama: p.bank_atas_nama },
      lampiran: lamp.map((x) => ({ ...x, url: '/api/klaim_lampiran?id=' + x.id })),
      riwayat: riw.map((r) => ({ id: r.id, status: r.status, label: LABEL_KLAIM[r.status] ?? r.status, catatan: r.catatan, oleh: r.oleh_nama, waktu: r.created_at })),
      boleh: { ubah: milik && BISA_UBAH.includes(p.status), batal: milik && ['draf', 'dikirim', 'verifikasi', 'revisi', 'direktur', 'pencairan'].includes(p.status) },
    };
  },

  async klaim_lampiran(m) {
    const u = await need();
    const l = await q1('SELECT l.*, k.user_id FROM klaim_lampiran l JOIN klaim_pengajuan k ON k.id=l.klaim_id WHERE l.id=?', [i(m, 'id')]);
    if (!l) gagal('Lampiran tidak ditemukan', 404);
    if (l.user_id !== u.id && !isAdminUp(u)) gagal('Anda tidak berwenang', 403);
    const isi = await bacaLampiranDana(l.path);
    if (!isi) gagal('Berkas tidak ditemukan', 404);
    return new Response(new Uint8Array(isi), { headers: {
      'Content-Type': l.mime || 'application/octet-stream',
      'Content-Disposition': `${/^image\/|pdf$/.test(l.mime) ? 'inline' : 'attachment'}; filename="${String(l.nama).replace(/[^A-Za-z0-9._-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(l.nama)}`,
      'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300',
    } });
  },

  /* buat / ubah; aksi 'draf' menyimpan saja, 'kirim' langsung ke Finance (FINS) */
  async klaim_simpan(m) {
    const u = await need();
    const jenis = jenisSah(m), id = i(m, 'id');
    const lama = id ? await klaimAda(id) : null;
    if (lama && (lama.user_id !== u.id || !BISA_UBAH.includes(lama.status) || lama.jenis !== jenis)) gagal('Pengajuan ini tidak bisa diubah lagi');
    const kirim = s(m, 'aksi') === 'kirim';
    const metode = jenis === 'cashback' && s(m, 'metode') === 'tunai' ? 'tunai' : 'transfer';
    const peserta = jenis === 'cashback' ? Math.max(0, Math.round(Number(m.jumlahPeserta) || 0)) : 0;
    const potongan = jenis === 'cashback' ? Math.max(0, Math.round(Number(String(m.potongan ?? '').replace(/[^\d]/g, '')) || 0)) : 0;
    let nominal = Math.max(0, Math.round(Number(String(m.nominal ?? '').replace(/[^\d]/g, '')) || 0));
    if (jenis === 'cashback' && peserta > 0 && potongan > 0) nominal = peserta * potongan;      // total = peserta × potongan
    const data = {
      jenis, divisi: s(m, 'divisi').slice(0, 120) || (u.dept ?? ''), penerima_nama: s(m, 'penerimaNama').slice(0, 160), penerima_hp: s(m, 'penerimaHp').replace(/[^\d+]/g, '').slice(0, 30),
      kompetisi: s(m, 'kompetisi').slice(0, 160), alasan: s(m, 'alasan').slice(0, 5000), sekolah: jenis === 'cashback' ? s(m, 'sekolah').slice(0, 200) : '',
      provinsi: jenis === 'cashback' ? s(m, 'provinsi').slice(0, 80) : '', kota: jenis === 'cashback' ? s(m, 'kota').slice(0, 120) : '',
      jumlah_peserta: jenis === 'cashback' && peserta ? peserta : null, potongan: jenis === 'cashback' && potongan ? potongan : null, metode, nominal,
      bank_nama: s(m, 'bankNama').slice(0, 60), bank_rekening: s(m, 'bankRekening').replace(/[^\d-]/g, '').slice(0, 40), bank_atas_nama: s(m, 'bankAtasNama').slice(0, 160),
    };
    const baru = Array.isArray(m.lampiranBaru) ? m.lampiranBaru as { jenis?: string; nama?: string; data: string }[] : [];
    const hapus = (Array.isArray(m.hapusLampiran) ? m.hapusLampiran : []).map(Number);
    if (kirim) {
      if (data.penerima_nama.length < 2) gagal(jenis === 'refund' ? 'Isi nama pemohon refund' : 'Isi nama pengajuan (penerima cashback)');
      if (data.penerima_hp.length < 8) gagal(jenis === 'refund' ? 'Isi nomor WA pemohon refund' : 'Isi nomor HP penerima');
      if (data.kompetisi.length < 2) gagal('Pilih kompetisi');
      // kompetisi wajib dari Data Kompetisi FINS (nama lama di pengajuan yang direvisi tetap boleh)
      const pk = await kompetisiFins();
      if (pk.dariFins && pk.data.length && data.kompetisi !== (lama?.kompetisi ?? '') && !pk.data.some((x) => x.nama.toLowerCase() === data.kompetisi.toLowerCase()))
        gagal('Pilih kompetisi dari daftar. Bila belum ada, minta Finance menambahkannya di menu Data Kompetisi FINS.');
      if (jenis === 'refund' && data.alasan.length < 5) gagal('Tuliskan alasan refund');
      if (jenis === 'cashback' && data.sekolah.length < 2) gagal('Isi nama sekolah');
      if (nominal <= 0) gagal(jenis === 'refund' ? 'Isi nominal refund' : 'Isi jumlah peserta & potongan per peserta (atau total cashback)');
      if (metode === 'transfer' && (!data.bank_nama || data.bank_rekening.length < 5 || data.bank_atas_nama.length < 2)) gagal('Lengkapi nama bank, nomor rekening, dan nama pemilik rekening');
      if (!finsAktif()) gagal('Sistem keuangan (FINS) belum terhubung. Hubungi admin.');
    }
    let hasilId = 0, pesan = '';
    await transaksi(async () => {
      hasilId = lama ? lama.id : await sisipkan('klaim_pengajuan', { ...data, user_id: u.id });
      if (lama) await exec(`UPDATE klaim_pengajuan SET ${Object.keys(data).map((k) => `${k}=:${k}`).join(',')} WHERE id=:__id`, { ...data, __id: lama.id });
      if (hapus.length) await exec(`DELETE FROM klaim_lampiran WHERE klaim_id=? AND jenis IN ('acc','bukti') AND id IN (${hapus.map(() => '?').join(',')})`, [hasilId, ...hapus]);
      for (const b of baru.slice(0, 10)) {
        const mm = /^data:[^;,]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? ''));
        if (!mm) gagal('Format lampiran tidak sah');
        const jl = b.jenis === 'acc' && jenis === 'refund' ? 'acc' : 'bukti';
        const r = await simpanLampiranDana(Buffer.from(mm[1], 'base64'), jenis);
        await sisipkan('klaim_lampiran', { klaim_id: hasilId, jenis: jl, nama: (String(b.nama ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '_') || 'lampiran').slice(0, 200), path: r.path, mime: r.mime, ukuran: r.ukuran, sidik: r.sidik });
      }
      const n = async (j: string) => Number((await q1('SELECT COUNT(*) n FROM klaim_lampiran WHERE klaim_id=? AND jenis=?', [hasilId, j]))?.n ?? 0);
      if ((await n('acc')) + (await n('bukti')) > 10) gagal('Maksimal 10 lampiran');
      if (!kirim) { pesan = 'Draf disimpan'; return; }
      if (jenis === 'refund' && !(await n('acc'))) gagal('Lampirkan surat ACC SPV / Manager divisi');
      if (!(await n('bukti'))) gagal(jenis === 'refund' ? 'Lampirkan bukti foto pengajuan refund (foto chat WA)' : 'Lampirkan bukti pendukung (mis. rekap peserta / chat / surat sekolah)');
      const ulang = lama?.status === 'revisi';
      await exec("UPDATE klaim_pengajuan SET status='dikirim', diajukan_at=NOW() WHERE id=?", [hasilId]);
      await catat(hasilId, 'dikirim', ulang ? 'Dikirim ulang ke Finance setelah revisi.' : 'Dikirim ke Finance.', u.nama);
      pesan = ulang ? 'Revisi dikirim ke Finance' : `Pengajuan ${NAMA[jenis].toLowerCase()} dikirim ke Finance`;
    });
    if ((await klaimAda(hasilId)).status === 'dikirim') await kirimKeFinsAntre(hasilId);
    await logAksi(u.id, kirim ? 'ajukan_' + jenis : 'draf_' + jenis, `${data.penerima_nama} Rp${nominal}`);
    return { pesan, id: hasilId };
  },

  async klaim_batal(m) {
    const u = await need();
    const p = await klaimAda(i(m, 'id'));
    if (p.user_id !== u.id) gagal('Anda tidak berwenang', 403);
    const alasan = s(m, 'alasan').slice(0, 500);
    if (p.status === 'draf') await exec("UPDATE klaim_pengajuan SET status='batal' WHERE id=?", [p.id]);
    else if (p.status === 'dikirim' && (await q1("SELECT id FROM integrasi_outbox WHERE kunci LIKE ? AND status='antri'", [`klaim:${p.id}:%`]))) {
      await exec("UPDATE integrasi_outbox SET status='gagal', galat='dibatalkan pengaju' WHERE kunci LIKE ? AND status='antri'", [`klaim:${p.id}:%`]);
      await exec("UPDATE klaim_pengajuan SET status='batal' WHERE id=?", [p.id]);
    } else if (['dikirim', 'verifikasi', 'revisi', 'direktur', 'pencairan'].includes(p.status)) {
      try { await kirimKeFins('klaim.batal', { hris_id: p.id, alasan }); }
      catch (e) { gagal(e instanceof Error && !/fetch|abort|ECONN/i.test(e.message) ? e.message : 'Sistem keuangan sedang tidak bisa dihubungi. Coba lagi beberapa saat.'); }
      await exec("UPDATE klaim_pengajuan SET status='batal' WHERE id=?", [p.id]);
    } else gagal('Pengajuan yang sudah selesai / ditolak tidak bisa dibatalkan');
    await catat(p.id, 'batal', alasan, u.nama);
    return { pesan: 'Pengajuan dibatalkan' };
  },
};

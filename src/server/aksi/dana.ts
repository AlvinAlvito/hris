/* Pengajuan Dana (menu HRIS untuk semua karyawan) — pengganti Google Form "DAFTAR FORM PENGAJUAN DANA D. POSI".
   Alur: karyawan isi (draf → kirim) → langsung dikirim ke FINS (tanpa persetujuan atasan, sejak Des 2026) → verifikasi / [Direktur] / pencairan / LPJ dikerjakan Finance di FINS
         → status dikabarkan balik ke HRIS (integrasi) → karyawan memantau & membuat LPJ di sini. */
import { exec, q, q1, sisipkan, transaksi, type Baris } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { isAdminUp, logAksi, need, type User } from '@/lib/aturan';
import { beriTahu } from '@/lib/notifikasi';
import { antrekanKeFins, bacaLampiranDana, finsAktif, hapusLampiranDana, kirimKeFins, sidik, simpanLampiranDana } from '@/lib/fins';
import type { KumpulanAksi } from '../daftar';

export const LABEL_DANA: Record<string, string> = {
  draf: 'Draf', menunggu_atasan: 'Menunggu persetujuan atasan', ditolak_atasan: 'Ditolak atasan', dikirim: 'Dikirim ke Finance',
  verifikasi: 'Sedang diverifikasi Finance', revisi: 'Perlu revisi', direktur: 'Menunggu persetujuan Direktur', pencairan: 'Menunggu pencairan',
  lpj: 'Dana cair · buat LPJ', lpj_review: 'LPJ sedang ditinjau', selesai: 'Selesai', ditolak: 'Ditolak Finance', batal: 'Dibatalkan',
};
const BISA_UBAH = ['draf', 'ditolak_atasan', 'revisi'];
const json = <T>(t: unknown, bawaan: T): T => { try { return t ? JSON.parse(String(t)) : bawaan; } catch { return bawaan; } };
const uang = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;

/* (persetujuan atasan tidak dipakai lagi untuk pengajuan baru; fungsi di bawah tetap untuk data lama) */
async function bolehPutus(u: User, p: Baris) {
  if (p.user_id === u.id) return false;
  if (p.penyetuju_id) return p.penyetuju_id === u.id || isAdminUp(u);
  return isAdminUp(u);
}
async function danaAda(id: number) {
  const p = await q1('SELECT d.*, u.nama, u.nik, u.jabatan, u.dept FROM dana_pengajuan d JOIN users u ON u.id=d.user_id WHERE d.id=?', [id]);
  if (!p) gagal('Pengajuan dana tidak ditemukan', 404);
  return p;
}
async function catat(id: number, status: string, catatan: string, oleh: string) {
  await sisipkan('dana_riwayat', { pengajuan_id: id, status, catatan: catatan.slice(0, 1000), oleh_nama: oleh.slice(0, 160) });
}

function ringkas(p: Baris) {
  return { id: p.id, nomor: p.fins_nomor, kebutuhan: p.nama_kebutuhan, divisi: p.divisi, total: uang(p.total), status: p.status, statusLabel: LABEL_DANA[p.status] ?? p.status,
    pengaju: p.nama ?? '', nik: p.nik ?? '', cairNominal: p.cair_nominal == null ? null : uang(p.cair_nominal), cairTanggal: p.cair_tanggal,
    catatan: p.fins_catatan || p.atasan_catatan, diajukan: p.diajukan_at ?? p.created_at, diubah: p.updated_at };
}

/* kirim isi lengkap (beserta lampiran bukti) ke FINS lewat kotak keluar */
async function kirimKeFinsAntre(id: number) {
  const p = await danaAda(id);
  const lampiran = [];
  for (const l of await q("SELECT nama, path, mime FROM dana_lampiran WHERE pengajuan_id=? AND jenis='bukti'", [id])) {
    const b = await bacaLampiranDana(l.path);
    if (b) lampiran.push({ nama: l.nama, mime: l.mime, data: b.toString('base64') });
  }
  await antrekanKeFins('pengajuan.kirim', `kirim:${id}:${Date.now()}`, {
    hris_id: p.id, pengaju: { id: p.user_id, nama: p.nama, nik: p.nik, jabatan: p.jabatan }, divisi: p.divisi, nama_kebutuhan: p.nama_kebutuhan, keterangan: p.keterangan,
    rincian: json(p.rincian, []), total: uang(p.total), link_rincian: p.link_rincian, bank_nama: p.bank_nama, bank_rekening: p.bank_rekening, bank_atas_nama: p.bank_atas_nama,
    atasan: { nama: p.atasan_nama, waktu: p.atasan_at, catatan: p.atasan_catatan }, lampiran,
  });
}

/* ======================= dari FINS (integrasi) ======================= */
const PESAN_STATUS: Record<string, string> = {
  verifikasi: 'diterima Finance dan sedang diverifikasi', revisi: 'perlu direvisi', direktur: 'menunggu persetujuan Direktur', pencairan: 'disetujui dan menunggu pencairan',
  lpj: 'sudah dicairkan. Buat LPJ setelah dana dipakai', lpj_review: 'LPJ diterima Finance dan sedang ditinjau', selesai: 'selesai', ditolak: 'ditolak Finance', batal: 'dibatalkan',
};
export async function statusDariFins(d: Record<string, any>) {
  const p = await q1('SELECT * FROM dana_pengajuan WHERE id=?', [Number(d.hris_id)]);
  if (!p) gagal('Pengajuan tidak ditemukan di HRIS', 404);
  const versi = Number(d.versi) || 0;
  if (versi <= Number(p.fins_versi)) return { abaikan: true };   // pesan lama / ganda
  const status = String(d.status);
  if (!(status in LABEL_DANA)) gagal('Status tidak dikenal');
  await transaksi(async () => {
    await exec(`UPDATE dana_pengajuan SET status=?, fins_versi=?, fins_nomor=?, fins_catatan=?, perlu_lpj=?, cair_nominal=?, cair_tanggal=?, lpj_total=COALESCE(?, lpj_total) WHERE id=?`,
      [status, versi, String(d.nomor ?? '').slice(0, 30), String(d.catatan ?? '').slice(0, 1000), d.perlu_lpj === false ? 0 : 1, d.cair_nominal ?? null, d.cair_tanggal ?? null, d.lpj_total ?? null, p.id]);
    // bukti transfer dari Finance
    const ada = new Set((await q("SELECT sidik FROM dana_lampiran WHERE pengajuan_id=? AND jenis='transfer'", [p.id])).map((x) => x.sidik));
    for (const b of Array.isArray(d.transfer) ? d.transfer.slice(0, 5) : []) {
      const buf = Buffer.from(String(b.data ?? ''), 'base64');
      if (!buf.length || ada.has(sidik(buf))) continue;
      const r = await simpanLampiranDana(buf, 'transfer');
      await sisipkan('dana_lampiran', { pengajuan_id: p.id, jenis: 'transfer', nama: String(b.nama ?? 'bukti-transfer').slice(0, 200), path: r.path, mime: r.mime, ukuran: r.ukuran, sidik: r.sidik });
    }
    if (status !== p.status) await catat(p.id, status, String(d.catatan ?? ''), 'Finance (FINS)');
  });
  if (status !== p.status && PESAN_STATUS[status]) {
    await beriTahu([p.user_id], { jenis: 'dana', kunci: `dana:${p.id}:${versi}`, tautan: '/dana?id=' + p.id,
      judul: `Pengajuan dana ${d.nomor ? d.nomor + ' ' : ''}${PESAN_STATUS[status].split('.')[0]}`,
      isi: `"${p.nama_kebutuhan}" ${PESAN_STATUS[status]}.${d.catatan ? ' Catatan Finance: ' + String(d.catatan).slice(0, 200) : ''}` });
  }
  return { ok: true };
}

/* Super Admin FINS menghapus pengajuan (mis. data uji coba) → salinan di HRIS ikut dihapus beserta lampiran & riwayatnya */
export async function hapusDariFins(d: Record<string, any>) {
  const p = await q1('SELECT id, nama_kebutuhan, fins_nomor FROM dana_pengajuan WHERE id=?', [Number(d.hris_id)]);
  if (!p) return { abaikan: true };   // sudah tidak ada (pesan ganda)
  const paths = (await q('SELECT path FROM dana_lampiran WHERE pengajuan_id=?', [p.id])).map((x) => String(x.path));
  await transaksi(async () => {
    await exec("DELETE FROM integrasi_outbox WHERE status<>'terkirim' AND (kunci LIKE ? OR kunci LIKE ?)", [`kirim:${p.id}:%`, `lpj:${p.id}:%`]);
    await exec('DELETE FROM dana_pengajuan WHERE id=?', [p.id]);
  });
  await hapusLampiranDana(paths);
  await exec('INSERT INTO log_aktivitas (user_id,aksi,keterangan,ip,ua) VALUES (NULL,?,?,?,?)',
    ['hapus_dana_fins', `Pengajuan dana ${d.nomor || p.fins_nomor || '#' + p.id} "${String(p.nama_kebutuhan).slice(0, 200)}" dihapus dari FINS`, 'fins', 'integrasi']);
  return { ok: true };
}

/* pengajuan lama yang masih menunggu atasan (sebelum alur diubah) diteruskan otomatis ke Finance.
   Dipanggil penjadwal tiap menit; setelah semuanya terkirim, kueri ini tidak menemukan apa-apa lagi. */
export async function teruskanMenungguAtasan() {
  if (!finsAktif()) return 0;
  const l = await q("SELECT id FROM dana_pengajuan WHERE status='menunggu_atasan' ORDER BY id LIMIT 20");
  for (const x of l) {
    const n = (await exec("UPDATE dana_pengajuan SET status='dikirim', total_disetujui=total WHERE id=? AND status='menunggu_atasan'", [x.id])).affectedRows;
    if (!n) continue;
    await catat(x.id, 'dikirim', 'Diteruskan langsung ke Finance (persetujuan atasan tidak diperlukan lagi).', 'Sistem');
    await kirimKeFinsAntre(x.id);
  }
  return l.length;
}

/* ======================= aksi karyawan & atasan ======================= */
export const aksiDana: KumpulanAksi = {
  async dana_saya() {
    const u = await need();
    const l = await q('SELECT d.*, u.nama, u.nik FROM dana_pengajuan d JOIN users u ON u.id=d.user_id WHERE d.user_id=? ORDER BY d.id DESC LIMIT 300', [u.id]);
    const perluSetuju = await q1(`SELECT COUNT(*) n FROM dana_pengajuan WHERE status='menunggu_atasan' AND user_id<>? AND (penyetuju_id=?${isAdminUp(u) ? ' OR penyetuju_id IS NULL' : ''})`, [u.id, u.id]);
    // rekening yang pernah dipakai + rekening pribadi di profil
    const rek = await q(`SELECT bank_nama, bank_rekening, bank_atas_nama FROM dana_pengajuan WHERE user_id=? AND bank_rekening<>''
      GROUP BY bank_nama, bank_rekening, bank_atas_nama ORDER BY MAX(id) DESC LIMIT 10`, [u.id]);
    const divisi = (await q("SELECT DISTINCT dept FROM users WHERE aktif=1 AND dept<>'' ORDER BY dept")).map((x) => x.dept);
    return {
      item: l.map(ringkas), bisaMenyetujui: isAdminUp(u) || Number(perluSetuju?.n ?? 0) > 0, perluSetuju: Number(perluSetuju?.n ?? 0), finsAktif: finsAktif(),
      profil: { divisi: u.dept ?? '', bank: { nama: u.bank_nama ?? '', rekening: u.bank_rekening ?? '', atasNama: u.bank_atas_nama ?? '' } },
      rekeningLain: rek.map((x) => ({ nama: x.bank_nama, rekening: x.bank_rekening, atasNama: x.bank_atas_nama })), divisi, label: LABEL_DANA,
    };
  },

  /* daftar untuk penyetuju (atasan langsung; HC / Super Admin untuk yang tanpa atasan, dan bisa melihat semua) */
  async dana_tim(m) {
    const u = await need();
    const riwayat = !!m.riwayat;
    const w = riwayat ? ["d.status NOT IN ('draf')"] : ["d.status='menunggu_atasan'"], p: unknown[] = [];
    w.push('d.user_id<>?'); p.push(u.id);
    // HC / Super Admin melihat semua; atasan hanya yang diajukan kepadanya
    if (!isAdminUp(u)) { w.push('d.penyetuju_id=?'); p.push(u.id); }
    const l = await q(`SELECT d.*, u.nama, u.nik FROM dana_pengajuan d JOIN users u ON u.id=d.user_id WHERE ${w.join(' AND ')} ORDER BY d.diajukan_at DESC, d.id DESC LIMIT 300`, p);
    return { item: l.map((x) => ({ ...ringkas(x), untukSaya: x.penyetuju_id === u.id || (!x.penyetuju_id && isAdminUp(u)) })) };
  },

  async dana_detail(m) {
    const u = await need();
    const p = await danaAda(i(m, 'id'));
    const putus = await bolehPutus(u, p);
    if (p.user_id !== u.id && !putus && !isAdminUp(u)) gagal('Anda tidak berwenang', 403);
    const lamp = await q('SELECT id, jenis, nama, mime, ukuran FROM dana_lampiran WHERE pengajuan_id=? ORDER BY id', [p.id]);
    const riw = await q('SELECT * FROM dana_riwayat WHERE pengajuan_id=? ORDER BY id DESC', [p.id]);
    const milik = p.user_id === u.id;
    return {
      ...ringkas(p), jabatan: p.jabatan, keterangan: p.keterangan ?? '', rincian: json(p.rincian, []), linkRincian: p.link_rincian,
      bank: { nama: p.bank_nama, rekening: p.bank_rekening, atasNama: p.bank_atas_nama }, atasan: { nama: p.atasan_nama, waktu: p.atasan_at, catatan: p.atasan_catatan },
      perluLpj: !!p.perlu_lpj, lpj: json(p.lpj, null), lpjTotal: p.lpj_total == null ? null : uang(p.lpj_total), finsCatatan: p.fins_catatan,
      lampiran: lamp.map((x) => ({ ...x, url: '/api/dana_lampiran?id=' + x.id })),
      riwayat: riw.map((r) => ({ id: r.id, status: r.status, label: LABEL_DANA[r.status] ?? r.status, catatan: r.catatan, oleh: r.oleh_nama, waktu: r.created_at })),
      boleh: { ubah: milik && BISA_UBAH.includes(p.status), batal: milik && ['draf', 'menunggu_atasan', 'ditolak_atasan', 'dikirim', 'verifikasi', 'revisi', 'direktur', 'pencairan'].includes(p.status),
        putus: putus && p.status === 'menunggu_atasan', lpj: milik && p.status === 'lpj' },
    };
  },

  async dana_lampiran(m) {
    const u = await need();
    const l = await q1('SELECT l.*, d.user_id, d.penyetuju_id FROM dana_lampiran l JOIN dana_pengajuan d ON d.id=l.pengajuan_id WHERE l.id=?', [i(m, 'id')]);
    if (!l) gagal('Lampiran tidak ditemukan', 404);
    if (l.user_id !== u.id && l.penyetuju_id !== u.id && !isAdminUp(u)) gagal('Anda tidak berwenang', 403);
    const isi = await bacaLampiranDana(l.path);
    if (!isi) gagal('Berkas tidak ditemukan', 404);
    return new Response(new Uint8Array(isi), { headers: {
      'Content-Type': l.mime || 'application/octet-stream',
      'Content-Disposition': `${/^image\/|pdf$/.test(l.mime) ? 'inline' : 'attachment'}; filename="${String(l.nama).replace(/[^A-Za-z0-9._-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(l.nama)}`,
      'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300',
    } });
  },

  /* buat / ubah pengajuan; aksi 'draf' menyimpan saja, 'kirim' mengajukan ke atasan (atau langsung ke Finance setelah revisi) */
  async dana_simpan(m) {
    const u = await need();
    const id = i(m, 'id');
    const lama = id ? await danaAda(id) : null;
    if (lama && (lama.user_id !== u.id || !BISA_UBAH.includes(lama.status))) gagal('Pengajuan ini tidak bisa diubah lagi');
    const kirim = s(m, 'aksi') === 'kirim';
    const rincian = (Array.isArray(m.rincian) ? m.rincian : []).map((x: Baris) => ({ item: String(x.item ?? '').trim().slice(0, 200), qty: Number(x.qty) || 0,
      satuan: String(x.satuan ?? '').trim().slice(0, 30), harga: Math.round(Number(x.harga) || 0) })).filter((x: { item: string }) => x.item).slice(0, 100);
    const total = rincian.reduce((a: number, x: { qty: number; harga: number }) => a + x.qty * x.harga, 0);
    const data = { divisi: s(m, 'divisi').slice(0, 120), nama_kebutuhan: s(m, 'namaKebutuhan').slice(0, 200), keterangan: s(m, 'keterangan').slice(0, 5000),
      rincian: JSON.stringify(rincian), total, link_rincian: s(m, 'linkRincian').slice(0, 500), bank_nama: s(m, 'bankNama').slice(0, 60),
      bank_rekening: s(m, 'bankRekening').replace(/[^\d-]/g, '').slice(0, 40), bank_atas_nama: s(m, 'bankAtasNama').slice(0, 120) };
    if (data.link_rincian && !/^https?:\/\/\S+$/i.test(data.link_rincian)) gagal('Tautan rincian harus diawali https://');
    if (kirim) {
      if (!data.divisi) gagal('Pilih divisi');
      if (data.nama_kebutuhan.length < 3) gagal('Tulis nama kebutuhan');
      if (data.keterangan.length < 5) gagal('Jelaskan kegunaan pengajuan dana');
      if (!rincian.length || total <= 0) gagal('Isi rincian pengajuan (item, jumlah, harga)');
      if (rincian.some((x: { qty: number; harga: number }) => x.qty <= 0 || x.harga <= 0)) gagal('Jumlah dan harga setiap item harus lebih dari 0');
      if (!data.bank_nama || data.bank_rekening.length < 5 || data.bank_atas_nama.length < 2) gagal('Lengkapi bank, nomor rekening, dan nama penerima');
      if (!finsAktif()) gagal('Sistem keuangan (FINS) belum terhubung. Hubungi admin.');
    }
    const baru = Array.isArray(m.lampiranBaru) ? m.lampiranBaru as { nama?: string; data: string }[] : [];
    const hapus = (Array.isArray(m.hapusLampiran) ? m.hapusLampiran : []).map(Number);
    let hasilId = 0, pesan = '';
    await transaksi(async () => {
      hasilId = lama ? lama.id : await sisipkan('dana_pengajuan', { ...data, user_id: u.id });
      if (lama) await exec(`UPDATE dana_pengajuan SET ${Object.keys(data).map((k) => `${k}=:${k}`).join(',')} WHERE id=:__id`, { ...data, __id: lama.id });
      if (hapus.length) await exec(`DELETE FROM dana_lampiran WHERE pengajuan_id=? AND jenis='bukti' AND id IN (${hapus.map(() => '?').join(',')})`, [hasilId, ...hapus]);
      for (const b of baru.slice(0, 10)) {
        const mm = /^data:[^;,]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? ''));
        if (!mm) gagal('Format lampiran tidak sah');
        const r = await simpanLampiranDana(Buffer.from(mm[1], 'base64'), 'bukti');
        await sisipkan('dana_lampiran', { pengajuan_id: hasilId, jenis: 'bukti', nama: (String(b.nama ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '_') || 'lampiran').slice(0, 200), path: r.path, mime: r.mime, ukuran: r.ukuran, sidik: r.sidik });
      }
      const nLamp = Number((await q1("SELECT COUNT(*) n FROM dana_lampiran WHERE pengajuan_id=? AND jenis='bukti'", [hasilId]))?.n ?? 0);
      if (nLamp > 10) gagal('Maksimal 10 lampiran');
      if (!kirim) { pesan = 'Draf disimpan'; return; }
      if (!nLamp) gagal('Lampirkan bukti foto barang/jasa yang diajukan (foto, invoice, atau penawaran)');
      // langsung ke Finance (FINS); persetujuan atasan tidak dipakai lagi
      const ulang = lama?.status === 'revisi';
      await exec("UPDATE dana_pengajuan SET status='dikirim', diajukan_at=NOW(), total_disetujui=total WHERE id=?", [hasilId]);
      await catat(hasilId, 'dikirim', ulang ? 'Dikirim ulang ke Finance setelah revisi.' : 'Dikirim ke Finance.', u.nama);
      pesan = ulang ? 'Revisi dikirim ke Finance' : 'Pengajuan dikirim ke Finance';
    });
    const akhir = await danaAda(hasilId);
    if (akhir.status === 'dikirim') await kirimKeFinsAntre(hasilId);
    await logAksi(u.id, kirim ? 'ajukan_dana' : 'draf_dana', `${data.nama_kebutuhan} Rp${total}`);
    return { pesan, id: hasilId };
  },

  /* atasan / HC memutus */
  async dana_putus(m) {
    const u = await need();
    const p = await danaAda(i(m, 'id'));
    if (p.status !== 'menunggu_atasan') gagal('Pengajuan ini tidak sedang menunggu persetujuan');
    if (!(await bolehPutus(u, p))) gagal('Anda bukan penyetuju pengajuan ini', 403);
    const setuju = !!m.setuju, catatan = s(m, 'catatan').slice(0, 500);
    if (!setuju && !catatan) gagal('Tulis alasan penolakan');
    const label = `${u.nama}${u.role === 'direktur' ? ' (Super Admin)' : u.role === 'admin' ? ' (HC)' : ''}`;
    if (setuju) {
      await exec("UPDATE dana_pengajuan SET status='dikirim', atasan_nama=?, atasan_at=NOW(), atasan_catatan=?, total_disetujui=total WHERE id=?", [label, catatan, p.id]);
      await catat(p.id, 'dikirim', `Disetujui atasan${catatan ? ': ' + catatan : ''}. Diteruskan ke Finance.`, label);
      await kirimKeFinsAntre(p.id);
    } else {
      await exec("UPDATE dana_pengajuan SET status='ditolak_atasan', atasan_nama=?, atasan_at=NOW(), atasan_catatan=? WHERE id=?", [label, catatan, p.id]);
      await catat(p.id, 'ditolak_atasan', catatan, label);
    }
    await beriTahu([p.user_id], { jenis: 'dana', kunci: `dana-putus:${p.id}:${Date.now()}`, tautan: '/dana?id=' + p.id,
      judul: setuju ? 'Pengajuan dana disetujui atasan' : 'Pengajuan dana ditolak atasan',
      isi: `${p.nama_kebutuhan}${setuju ? ' diteruskan ke Finance.' : ': ' + catatan}` });
    await logAksi(u.id, setuju ? 'setujui_dana' : 'tolak_dana', `${p.nama} · ${p.nama_kebutuhan}`);
    return { pesan: setuju ? 'Disetujui dan diteruskan ke Finance' : 'Pengajuan ditolak' };
  },

  async dana_batal(m) {
    const u = await need();
    const p = await danaAda(i(m, 'id'));
    if (p.user_id !== u.id) gagal('Anda tidak berwenang', 403);
    const alasan = s(m, 'alasan').slice(0, 500);
    if (['draf', 'menunggu_atasan', 'ditolak_atasan'].includes(p.status)) {
      await exec("UPDATE dana_pengajuan SET status='batal' WHERE id=?", [p.id]);
    } else if (p.status === 'dikirim' && (await q1("SELECT id FROM integrasi_outbox WHERE kunci LIKE ? AND status='antri'", [`kirim:${p.id}:%`]))) {
      // belum sempat sampai di FINS: cukup batalkan kiriman yang masih antre
      await exec("UPDATE integrasi_outbox SET status='gagal', galat='dibatalkan pengaju' WHERE kunci LIKE ? AND status='antri'", [`kirim:${p.id}:%`]);
      await exec("UPDATE dana_pengajuan SET status='batal' WHERE id=?", [p.id]);
    } else if (['dikirim', 'verifikasi', 'revisi', 'direktur', 'pencairan'].includes(p.status)) {
      // sudah di FINS: harus disetujui FINS (belum dicairkan) -> kirim langsung, bukan lewat antrean
      try { await kirimKeFins('pengajuan.batal', { hris_id: p.id, alasan }); }
      catch (e) { gagal(e instanceof Error && !/fetch|abort|ECONN/i.test(e.message) ? e.message : 'Sistem keuangan sedang tidak bisa dihubungi. Coba lagi beberapa saat.'); }
      await exec("UPDATE dana_pengajuan SET status='batal' WHERE id=?", [p.id]);
    } else gagal('Pengajuan yang sudah dicairkan tidak bisa dibatalkan');
    await catat(p.id, 'batal', alasan, u.nama);
    return { pesan: 'Pengajuan dibatalkan' };
  },

  /* LPJ: realisasi per item + nota */
  async dana_lpj(m) {
    const u = await need();
    const p = await danaAda(i(m, 'id'));
    if (p.user_id !== u.id || p.status !== 'lpj') gagal('LPJ tidak bisa dikirim untuk pengajuan ini');
    const item = (Array.isArray(m.item) ? m.item : []).map((x: Baris) => ({ item: String(x.item ?? '').trim().slice(0, 200), nominal: Math.round(Number(x.nominal) || 0) }))
      .filter((x: { item: string; nominal: number }) => x.item && x.nominal > 0).slice(0, 100);
    if (!item.length) gagal('Isi realisasi pemakaian dana (item & nominal)');
    const nota = Array.isArray(m.nota) ? m.nota as { nama?: string; data: string }[] : [];
    const ada = Number((await q1("SELECT COUNT(*) n FROM dana_lampiran WHERE pengajuan_id=? AND jenis='nota'", [p.id]))?.n ?? 0);
    if (!nota.length && !ada) gagal('Lampirkan nota / kuitansi pembelian');
    const catatan = s(m, 'catatan').slice(0, 2000);
    const total = item.reduce((a: number, x: { nominal: number }) => a + x.nominal, 0);
    await transaksi(async () => {
      for (const b of nota.slice(0, 15)) {
        const mm = /^data:[^;,]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? ''));
        if (!mm) gagal('Format nota tidak sah');
        const r = await simpanLampiranDana(Buffer.from(mm[1], 'base64'), 'nota');
        await sisipkan('dana_lampiran', { pengajuan_id: p.id, jenis: 'nota', nama: (String(b.nama ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '_') || 'nota').slice(0, 200), path: r.path, mime: r.mime, ukuran: r.ukuran, sidik: r.sidik });
      }
      await exec("UPDATE dana_pengajuan SET status='lpj_review', lpj=?, lpj_total=? WHERE id=?", [JSON.stringify({ item, catatan }), total, p.id]);
      await catat(p.id, 'lpj_review', 'LPJ dikirim ke Finance.', u.nama);
    });
    const notaSemua = [];
    for (const l of await q("SELECT nama, path, mime FROM dana_lampiran WHERE pengajuan_id=? AND jenis='nota'", [p.id])) {
      const b = await bacaLampiranDana(l.path);
      if (b) notaSemua.push({ nama: l.nama, mime: l.mime, data: b.toString('base64') });
    }
    await antrekanKeFins('pengajuan.lpj', `lpj:${p.id}:${Date.now()}`, { hris_id: p.id, item, catatan, nota: notaSemua });
    await logAksi(u.id, 'lpj_dana', `${p.nama_kebutuhan} realisasi Rp${total}`);
    return { pesan: 'LPJ dikirim ke Finance' };
  },
};

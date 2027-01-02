/* Proyek & Tugas (ala Notion).
   - Staff  : melihat to-do miliknya (Per Proyek / Board / Tabel) dan proyek dari atasannya.
   - Pemimpin (Supervisor, HC, Super Admin): membuat proyek, memberi tugas ke tim, mengatur properti tugas
     (proyek, prioritas, tenggat), dan melihat to-do seluruh timnya. To-do tetap tersimpan di log_kerja sehingga
     perhitungan Beban Kerja tidak berubah (tugas baru berstatus Rencana dan tidak dihitung sampai dikerjakan). */
import { exec, q, q1, sisipkan, type Baris } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { idBawahan, inList, isAdminUp, logAksi, need, type User } from '@/lib/aturan';
import { beriTahu } from '@/lib/notifikasi';
import { bolehKelolaProyek, LABEL_PRIORITAS, LABEL_STATUS_PROYEK, MAKS_TINGKAT, pohonProyek, PRIORITAS, sqlProyekPilihan, STATUS_PROYEK } from '@/lib/proyek';
import { POLA_TGL, tambahHari, tglWIB } from '@/lib/waktu';
import { logRow, namaUntukLog } from './logKerja';
import type { KumpulanAksi } from '../daftar';

const fotoUrl = (f: unknown) => (f ? '/uploads/avatar/' + f : '');
const tglAtauNull = (v: string) => (v && POLA_TGL.test(v) ? v : null);

/* pemilik to-do yang boleh dilihat: HC/Super Admin = semua, Supervisor = diri + bawahan, Staff = diri sendiri */
async function cakupanTugas(u: User): Promise<number[] | null> {
  if (isAdminUp(u)) return null;
  if (u.role === 'atasan') return [u.id, ...(await idBawahan(u.id))];
  return [u.id];
}
/* pemimpin boleh mengatur to-do orang lain dalam cakupannya */
async function bolehAturUntuk(u: User, pemilik: number) {
  if (pemilik === u.id) return true;
  if (!bolehKelolaProyek(u)) return false;
  const ids = await cakupanTugas(u);
  return ids === null || ids.includes(pemilik);
}
/* proyek untuk to-do milik `pemilik`: proyek yang boleh ia pilih, atau proyek milik pemberi tugas */
async function cekProyekUntuk(u: User, pemilik: User, id: number, lamaId?: number | null): Promise<number | null> {
  if (!id) return null;
  if (lamaId && id === lamaId) return id;
  const p = await q1(`SELECT id FROM proyek WHERE id=? AND status NOT IN ('selesai','batal') AND (pemilik_id=? OR ${await sqlProyekPilihan(pemilik)})`, [id, u.id]);
  if (!p) gagal('Proyek ini tidak bisa dipakai untuk karyawan tersebut');
  return id;
}
/* progres manual: kosong / null = disembunyikan, selain itu bilangan bulat 0–100 */
function bacaProgres(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) gagal('Progres harus 0–100%');
  return Math.round(n);
}
function bacaPrioritas(v: string) {
  if (!(PRIORITAS as readonly string[]).includes(v)) gagal('Prioritas tidak sah');
  return v;
}

export const aksiProyek: KumpulanAksi = {
  async pr_data(m) {
    const u = await need();
    const kelola = bolehKelolaProyek(u);
    let ids = await cakupanTugas(u);
    if (s(m, 'lingkup') === 'saya') ids = [u.id];
    const hari = i(m, 'hari', 30), hariIni = tglWIB();
    // periode: rentang tanggal pasti (hari / minggu / bulan / pilih tanggal), atau N hari terakhir + tugas terbuka bertenggat
    const rDari = s(m, 'dari'), rSampai = s(m, 'sampai');
    const rentang = POLA_TGL.test(rDari) && POLA_TGL.test(rSampai) && rDari <= rSampai && rDari >= tambahHari(rSampai, -3660);
    const dari = rentang ? rDari : hari > 0 ? tambahHari(hariIni, -Math.min(hari, 3650)) : '1970-01-01';
    const divisi = s(m, 'divisi');
    const w = ["us.role<>'direktur'", rentang ? 'l.tanggal BETWEEN ? AND ?' : "(l.tanggal >= ? OR (l.status<>'selesai' AND l.tenggat IS NOT NULL))"], p: unknown[] = rentang ? [rDari, rSampai] : [dari];
    const wTanpaDivisi = [...w], pTanpaDivisi = [...p];
    if (ids !== null) w.push(`l.user_id IN (${inList(ids)})`);
    if (divisi) { w.push('us.dept=?'); p.push(divisi); }
    if (ids !== null) { wTanpaDivisi.push(`l.user_id IN (${inList(ids)})`); }
    const l = await q(`SELECT l.*, us.nama u_nama, us.foto_profil u_foto, us.dept u_dept, us.jabatan u_jabatan FROM log_kerja l JOIN users us ON us.id=l.user_id
      WHERE ${w.join(' AND ')} ORDER BY l.tanggal DESC, l.id DESC LIMIT 3000`, p);
    const kom = l.length ? await q(`SELECT * FROM log_komentar WHERE log_id IN (${inList(l.map((x) => x.id))}) ORDER BY id`) : [];
    const nama = await namaUntukLog(l);
    const bawahan = kelola ? await cakupanTugas(u) : [u.id];
    const tugas = l.map((r) => ({ ...logRow(r, kom, nama), userId: r.user_id, nama: r.u_nama, foto: fotoUrl(r.u_foto), dept: r.u_dept,
      milikSaya: r.user_id === u.id, bolehAtur: r.user_id === u.id || (kelola && (bawahan === null || bawahan.includes(r.user_id))),
      bolehKomentar: r.user_id !== u.id && kelola && (bawahan === null || bawahan.includes(r.user_id)),
      bolehHapus: r.dibuat_oleh === u.id && r.user_id !== u.id && r.status === 'rencana' }));

    // proyek: HC/Super Admin semua; lainnya = miliknya + yang boleh dipilih + yang muncul pada to-do yang terlihat
    const dipakai = [...new Set(l.map((x) => x.proyek_id).filter(Boolean))] as number[];
    // sub proyek: sertakan induk & turunan dari proyek yang terlihat agar pohonnya utuh
    const pohon = await pohonProyek();
    let terlihat: number[] | null = null;
    if (!isAdminUp(u)) {
      const dasar = new Set((await q(`SELECT pr.id FROM proyek pr WHERE pr.pemilik_id=? OR ${await sqlProyekPilihan(u, 'pr.')}${dipakai.length ? ` OR pr.id IN (${inList(dipakai)})` : ''}`, [u.id])).map((x) => x.id as number));
      const semua = new Set(dasar);
      for (const id of dasar) for (const a of pohon.get(id)?.leluhur ?? []) semua.add(a);
      for (const x of pohon.values()) if (x.leluhur.some((a) => dasar.has(a))) semua.add(x.id);
      terlihat = [...semua];
    }
    const pr = (await q(`SELECT pr.*, us.nama pemilik_nama, us.foto_profil pemilik_foto, us.dept pemilik_dept FROM proyek pr JOIN users us ON us.id=pr.pemilik_id
      ${terlihat === null ? '' : `WHERE pr.id IN (${inList(terlihat)})`}`)).sort((a, b) => (pohon.get(a.id)?.urut ?? '').localeCompare(pohon.get(b.id)?.urut ?? ''));
    const st = pr.length ? await q(`SELECT l.proyek_id, COUNT(*) n, SUM(l.status='selesai') sel, COUNT(DISTINCT l.user_id) org, SUM(l.durasi_menit * (l.status<>'rencana')) menit
      FROM log_kerja l WHERE l.proyek_id IN (${inList(pr.map((x) => x.id))})${ids === null ? '' : ` AND l.user_id IN (${inList(ids)})`} GROUP BY l.proyek_id`) : [];
    const stat = new Map(st.map((x) => [x.proyek_id as number, x]));
    const proyek = pr.map((x) => {
      const t = stat.get(x.id);
      const sp = pohon.get(x.id);
      return { id: x.id, nama: x.nama, jalur: sp?.jalur ?? x.nama, indukId: sp?.induk ?? null, tingkat: sp?.tingkat ?? 0, ikon: x.ikon, status: x.status, statusLabel: LABEL_STATUS_PROYEK[x.status], prioritas: x.prioritas, prioritasLabel: LABEL_PRIORITAS[x.prioritas] ?? '',
        pemilikId: x.pemilik_id, pemilik: x.pemilik_nama, pemilikFoto: fotoUrl(x.pemilik_foto), untukSemua: !!x.untuk_semua, mulai: x.tgl_mulai, selesai: x.tgl_selesai,
        ringkasan: x.ringkasan, total: Number(t?.n ?? 0), tuntas: Number(t?.sel ?? 0), orang: Number(t?.org ?? 0), menit: Number(t?.menit ?? 0),
        bolehUbah: x.pemilik_id === u.id || isAdminUp(u), dibuat: x.created_at, progres: x.progres === null || x.progres === undefined ? null : Number(x.progres),
        divisi: x.pemilik_dept ?? '' };
    });

    // orang yang bisa diberi tugas (pemimpin): timnya + dirinya sendiri (Super Admin tidak mencatat to-do)
    const orang = kelola ? (await q(`SELECT id, nama, foto_profil, dept, jabatan FROM users WHERE aktif=1 AND akses='' AND role<>'direktur'${bawahan === null ? '' : ` AND id IN (${inList(bawahan)})`} ORDER BY nama`))
      .map((x) => ({ id: x.id, nama: x.nama, foto: fotoUrl(x.foto_profil), dept: x.dept, jabatan: x.jabatan })) : [];
    const semuaDivisi = isAdminUp(u) ? (await q("SELECT DISTINCT dept FROM users WHERE aktif=1 AND dept<>'' AND role<>'direktur' ORDER BY dept")).map((x) => x.dept) : [];
    // jumlah tugas per divisi pada periode ini (untuk pilihan divisi HC / Super Admin)
    const perDivisi: Record<string, number> = {};
    if (isAdminUp(u)) for (const x of await q(`SELECT us.dept, COUNT(*) n FROM log_kerja l JOIN users us ON us.id=l.user_id WHERE ${wTanpaDivisi.join(' AND ')} GROUP BY us.dept`, pTanpaDivisi))
      perDivisi[String(x.dept ?? '')] = Number(x.n);
    const kategori = (await q('SELECT id, nama FROM log_kategori WHERE aktif=1 ORDER BY urut, nama')).map((k) => ({ id: k.id, nama: k.nama }));
    return { tugas, proyek, orang, kategori, divisi: semuaDivisi, perDivisi, sampai: rentang ? rSampai : null, kelola, admin: isAdminUp(u), saya: u.id, catat: u.role !== 'direktur',
      tim: ids === null || ids.length > 1, hariIni, dari, terpotong: l.length >= 3000 };
  },

  /* ---------- proyek ---------- */
  async pr_simpan(m) {
    const u = await need();
    if (!bolehKelolaProyek(u)) gagal('Proyek dibuat oleh Supervisor / HC');
    const id = i(m, 'id');
    const lama = id ? await q1('SELECT * FROM proyek WHERE id=?', [id]) : null;
    if (id && !lama) gagal('Proyek tidak ditemukan', 404);
    if (lama && lama.pemilik_id !== u.id && !isAdminUp(u)) gagal('Hanya pembuat proyek yang dapat mengubahnya', 403);
    const nama = s(m, 'nama').replace(/\s+/g, ' ');
    if (nama.length < 2) gagal('Nama proyek wajib diisi');
    const status = s(m, 'status', 'berjalan');
    if (!(STATUS_PROYEK as readonly string[]).includes(status)) gagal('Status tidak sah');
    const mulai = tglAtauNull(s(m, 'mulai')), selesai = tglAtauNull(s(m, 'selesai'));
    if (mulai && selesai && selesai < mulai) gagal('Tanggal selesai lebih awal dari tanggal mulai');
    // sub proyek: induk harus terlihat oleh pembuat, tidak berputar, maksimal MAKS_TINGKAT tingkat
    let induk: number | null | undefined;
    if (m.indukId !== undefined) {
      induk = i(m, 'indukId') || null;
      if (induk) {
        const pohon = await pohonProyek(), ind = pohon.get(induk);
        if (!ind) gagal('Proyek induk tidak ditemukan');
        if (lama && (induk === lama.id || ind.leluhur.includes(lama.id))) gagal('Proyek tidak bisa dipindah ke dalam sub proyeknya sendiri');
        const tinggi = lama ? Math.max(0, ...[...pohon.values()].filter((x) => x.leluhur.includes(lama.id)).map((x) => x.tingkat - (pohon.get(lama.id)?.tingkat ?? 0))) : 0;
        if (ind.tingkat + 1 + tinggi > MAKS_TINGKAT) gagal(`Sub proyek paling dalam ${MAKS_TINGKAT} tingkat`);
        if (!isAdminUp(u) && !(await q1(`SELECT id FROM proyek WHERE id=? AND (pemilik_id=? OR ${await sqlProyekPilihan(u)})`, [induk, u.id])))
          gagal('Anda tidak dapat membuat sub proyek di dalam proyek ini');
      }
    }
    const data = { nama: nama.slice(0, 150), ikon: [...s(m, 'ikon')].slice(0, 2).join('').slice(0, 16), status, prioritas: bacaPrioritas(s(m, 'prioritas')),
      tgl_mulai: mulai, tgl_selesai: selesai, ringkasan: s(m, 'ringkasan').slice(0, 1000),
      untuk_semua: isAdminUp(u) ? (m.untukSemua ? 1 : 0) : lama ? lama.untuk_semua : 0, ...(induk !== undefined ? { induk_id: induk } : {}),
      ...(m.progres !== undefined ? { progres: bacaProgres(m.progres) } : {}) };
    if (lama) {
      await exec(`UPDATE proyek SET ${Object.keys(data).map((k) => `${k}=:${k}`).join(',')} WHERE id=:__id`, { ...data, __id: lama.id });
      await logAksi(u.id, 'ubah_proyek', data.nama);
      return { pesan: 'Proyek diperbarui', id: lama.id };
    }
    const baru = await sisipkan('proyek', { ...data, pemilik_id: u.id });
    await logAksi(u.id, 'buat_proyek', data.nama);
    return { pesan: 'Proyek dibuat', id: baru };
  },

  /* progres manual proyek (pembuat proyek / HC / Super Admin). Proyek yang punya sub proyek dihitung otomatis dari sub proyeknya. */
  async pr_progres(m) {
    const u = await need();
    const p = await q1('SELECT pr.*, (SELECT COUNT(*) FROM proyek WHERE induk_id=pr.id) sub FROM proyek pr WHERE pr.id=?', [i(m, 'id')]);
    if (!p) gagal('Proyek tidak ditemukan', 404);
    if (p.pemilik_id !== u.id && !isAdminUp(u)) gagal('Progres diatur oleh pembuat proyek', 403);
    const progres = bacaProgres(m.progres);
    if (progres !== null && Number(p.sub) > 0) gagal('Progres proyek ini dihitung otomatis dari sub proyeknya');
    await exec('UPDATE proyek SET progres=? WHERE id=?', [progres, p.id]);
    await logAksi(u.id, 'progres_proyek', `${p.nama}: ${progres === null ? 'disembunyikan' : progres + '%'}`.slice(0, 255));
    return { pesan: progres === null ? 'Bar progres disembunyikan' : `Progres ${progres}% disimpan`, progres };
  },

  async pr_hapus(m) {
    const u = await need();
    const p = await q1('SELECT pr.*, (SELECT COUNT(*) FROM log_kerja WHERE proyek_id=pr.id) n, (SELECT COUNT(*) FROM proyek WHERE induk_id=pr.id) sub FROM proyek pr WHERE pr.id=?', [i(m, 'id')]);
    if (!p) gagal('Proyek tidak ditemukan', 404);
    if (p.pemilik_id !== u.id && !isAdminUp(u)) gagal('Hanya pembuat proyek yang dapat menghapusnya', 403);
    if (Number(p.sub) > 0) gagal(`Proyek ini masih punya ${p.sub} sub proyek. Hapus atau pindahkan sub proyeknya dulu.`);
    if (Number(p.n) > 0) gagal(`Proyek ini sudah dipakai ${p.n} tugas, jadi tidak dihapus. Ubah statusnya menjadi Selesai atau Dibatalkan agar tidak bisa dipilih lagi.`);
    await exec('DELETE FROM proyek WHERE id=?', [p.id]);
    await logAksi(u.id, 'hapus_proyek', p.nama);
    return { pesan: 'Proyek dihapus' };
  },

  /* ---------- tugas ---------- */
  /* pemimpin memberi tugas (to-do berstatus Rencana) kepada anggota timnya atau dirinya sendiri */
  async pr_tugas_baru(m) {
    const u = await need();
    if (!bolehKelolaProyek(u)) gagal('Tugas untuk orang lain diberikan oleh Supervisor / HC. Catat to-do Anda lewat Pekerjaan Saya.');
    const t = await q1("SELECT * FROM users WHERE id=? AND aktif=1 AND akses=''", [i(m, 'userId') || u.id]);
    if (!t) gagal('Pilih penanggung jawab');
    if (t.role === 'direktur') gagal('Akun Super Admin tidak mencatat to-do');
    if (!(await bolehAturUntuk(u, t.id))) gagal('Karyawan ini bukan anggota tim Anda', 403);
    const uraian = s(m, 'uraian').replace(/\s+/g, ' ');
    if (uraian.length < 3) gagal('Tuliskan nama tugas');
    const hariIni = tglWIB(), tenggat = tglAtauNull(s(m, 'tenggat'));
    // tugas tampil di Pekerjaan Saya pada tanggal tenggatnya (maks. 30 hari ke depan), selain itu hari ini
    const tanggal = tenggat && tenggat >= hariIni && tenggat <= tambahHari(hariIni, 30) ? tenggat : hariIni;
    const kat = i(m, 'kategoriId') ? await q1('SELECT * FROM log_kategori WHERE id=? AND aktif=1', [i(m, 'kategoriId')]) : null;
    const tautan = s(m, 'tautan');
    if (tautan && (!/^https?:\/\/\S+$/i.test(tautan) || tautan.length > 1000)) gagal('Tautan harus diawali http:// atau https://');
    const kembar = await q1('SELECT id FROM log_kerja WHERE user_id=? AND uraian=? AND dibuat_oleh=? AND created_at > DATE_SUB(NOW(), INTERVAL 10 SECOND)', [t.id, uraian.slice(0, 500), u.id]);
    if (kembar) return { pesan: 'Tugas sudah dibuat', id: kembar.id };
    const id = await sisipkan('log_kerja', { user_id: t.id, tanggal, kategori_id: kat?.id ?? null, kategori_nama: kat?.nama ?? '', uraian: uraian.slice(0, 500),
      durasi_menit: 0, status: 'rencana', keterangan: s(m, 'keterangan').slice(0, 500), tautan, proyek_id: await cekProyekUntuk(u, t, i(m, 'proyekId')),
      prioritas: bacaPrioritas(s(m, 'prioritas')), tenggat, dibuat_oleh: u.id });
    if (t.id !== u.id) {
      await beriTahu([t.id], { jenis: 'log', tautan: '/proyek?tugas=' + id, judul: `Tugas baru dari ${u.nama}`, isi: uraian.slice(0, 160) + (tenggat ? ` · tenggat ${tenggat}` : '') });
      await logAksi(u.id, 'beri_tugas', `${t.nama}: ${uraian.slice(0, 80)}`);
    }
    return { pesan: t.id === u.id ? 'Tugas ditambahkan' : `Tugas diberikan ke ${t.nama}`, id };
  },

  /* ubah properti tugas ala Notion: proyek, prioritas, tenggat (pemilik to-do atau pemimpinnya);
     nama & ringkasan hanya untuk tugas yang diberikan oleh pengubah dan belum dikerjakan */
  async pr_tugas_atur(m) {
    const u = await need();
    const l = await q1('SELECT * FROM log_kerja WHERE id=?', [i(m, 'id')]);
    if (!l) gagal('Tugas tidak ditemukan', 404);
    if (!(await bolehAturUntuk(u, l.user_id))) gagal('Anda tidak dapat mengubah tugas ini', 403);
    const pemilik = await q1('SELECT * FROM users WHERE id=?', [l.user_id]);
    const ubah: Baris = {};
    if (m.proyekId !== undefined) ubah.proyek_id = l.user_id === u.id
      ? await cekProyekUntuk(u, u, i(m, 'proyekId'), l.proyek_id) : await cekProyekUntuk(u, pemilik!, i(m, 'proyekId'), l.proyek_id);
    if (m.prioritas !== undefined) ubah.prioritas = bacaPrioritas(s(m, 'prioritas'));
    if (m.tenggat !== undefined) ubah.tenggat = tglAtauNull(s(m, 'tenggat'));
    const penulis = l.dibuat_oleh === u.id && l.status === 'rencana';
    if (m.uraian !== undefined) {
      if (!penulis) gagal('Nama tugas diubah oleh pemiliknya lewat Pekerjaan Saya');
      const uraian = s(m, 'uraian').replace(/\s+/g, ' ');
      if (uraian.length < 3) gagal('Tuliskan nama tugas');
      ubah.uraian = uraian.slice(0, 500);
    }
    if (m.keterangan !== undefined) {
      if (!penulis && l.user_id !== u.id) gagal('Ringkasan diubah oleh pemilik tugas');
      ubah.keterangan = s(m, 'keterangan').slice(0, 500);
    }
    const k = Object.keys(ubah);
    if (!k.length) return { pesan: 'Tidak ada perubahan' };
    await exec(`UPDATE log_kerja SET ${k.map((x) => `${x}=:${x}`).join(',')} WHERE id=:__id`, { ...ubah, __id: l.id });
    return { pesan: 'Tugas diperbarui' };
  },

  async pr_tugas_hapus(m) {
    const u = await need();
    const l = await q1('SELECT * FROM log_kerja WHERE id=?', [i(m, 'id')]);
    if (!l) gagal('Tugas tidak ditemukan', 404);
    if (l.dibuat_oleh !== u.id || l.user_id === u.id) gagal('Hanya pemberi tugas yang dapat menghapus tugas ini');
    if (l.status !== 'rencana') gagal('Tugas sudah dikerjakan, jadi tidak bisa dihapus');
    await exec('DELETE FROM log_kerja WHERE id=?', [l.id]);
    await logAksi(u.id, 'hapus_tugas', String(l.uraian).slice(0, 80));
    return { pesan: 'Tugas dihapus' };
  },
};

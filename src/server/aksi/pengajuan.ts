/* Pengajuan pegawai: cuti, izin/sakit/WFH/dinas/setengah hari, lembur, lupa clock in / out, izin terlambat.
   Diputus Supervisor (timnya), HC, atau Super Admin. */
import { exec, nilai, q, q1 } from '@/lib/db';
import { gagal, i, s, teksPanjang } from '@/lib/http';
import {
  cutiAktif, cutiPending, hitungHari, jadwalHari, jamTeks, KET_TETAP_KERJA, labelJenis, labelKet, liburResmi, logAksi, need,
  perluRekomendasi, sisaCuti, sudahAdaAbsensi,
} from '@/lib/aturan';
import { cutiRow, ketRow, pengajuanRow, userPublik } from '@/lib/format';
import { epoch, jamWIB, POLA_JAM, POLA_TGL, tambahHari, tglWIB } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';
import { simpanBuktiPengajuan, validasiLinkBukti } from './bukti';
import { beriTahu, penyetujuUntuk } from '@/lib/notifikasi';
import { hasilHalaman, paramHalaman, polaCari } from '@/lib/paginasi';
import { setgInt } from '@/lib/pengaturan';
import { aturanBaru, hariKe, lokasiLembur } from '@/lib/lembur';

const tglId = (t: string) => t.split('-').reverse().join('/');

export const aksiPengajuan: KumpulanAksi = {
  /* ---------- cuti ---------- */
  async cuti_saya() {
    const u = await need();
    return { me: await userPublik(u), pending: await cutiPending(u) };
  },
  async cuti_ajukan(m) {
    const u = await need();
    if (u.role === 'direktur') gagal('Super Admin tidak memiliki jatah cuti');
    const jenis = s(m, 'jenis'), mulai = s(m, 'mulai'), selesai = s(m, 'selesai'), alasan = teksPanjang(m, 'alasan', 'Alasan');
    validasiLinkBukti(m);
    if (!['Cuti Tahunan', 'Sakit', 'Izin', 'Cuti Melahirkan', 'Cuti Penting'].includes(jenis)) gagal('Jenis cuti tidak sah');
    if (!POLA_TGL.test(mulai) || !POLA_TGL.test(selesai)) gagal('Tanggal tidak sah');
    // alasan cuti opsional
    const hari = await hitungHari(mulai, selesai, jenis);
    if (selesai < mulai) gagal('Tanggal selesai tidak boleh sebelum tanggal mulai');
    if (hari <= 0) {
      // semua tanggal jatuh pada hari libur: sebutkan liburnya agar jelas (sebelumnya hanya "Rentang tanggal tidak valid")
      const lb = await liburResmi(mulai);
      gagal(mulai === selesai
        ? `${tglId(mulai)} adalah hari libur${lb ? ` (${lb.nama})` : ' mingguan'}, tidak perlu mengajukan cuti.`
        : `Semua tanggal ${tglId(mulai)} – ${tglId(selesai)} jatuh pada hari libur, tidak perlu mengajukan cuti.`);
    }
    if (jenis === 'Cuti Tahunan') {
      if (!cutiAktif(u)) gagal('Anda belum berhak cuti tahunan');
      const sisa = (await sisaCuti(u, mulai)) - (await cutiPending(u, mulai));
      if (hari > sisa) gagal(`Melebihi sisa cuti (${sisa} hari)`);
    }
    const ins = await exec('INSERT INTO cuti (user_id,jenis,mulai,selesai,hari,alasan,status) VALUES (?,?,?,?,?,?,?)', [u.id, jenis, mulai, selesai, hari, alasan, 'Menunggu']);
    const buktiLink = await simpanBuktiPengajuan(m, u, 'cuti', ins.insertId);
    if (buktiLink) await exec('UPDATE cuti SET bukti_link=? WHERE id=?', [buktiLink, ins.insertId]);
    await logAksi(u.id, 'ajukan_cuti', `${jenis} ${mulai}..${selesai}`);
    await beriTahu(penyetujuUntuk(u.id), { jenis: 'pengajuan', tautan: '/cuti', judul: `Pengajuan ${jenis} dari ${u.nama}`,
      isi: `${tglId(mulai)}${selesai !== mulai ? ' – ' + tglId(selesai) : ''} (${hari} hari). Menunggu persetujuan Anda.` });
    return { pesan: u.role === 'admin' ? 'Terkirim — menunggu persetujuan HC lain atau Super Admin' : 'Pengajuan terkirim, menunggu persetujuan atasan' };
  },
  async cuti_batal(m) {
    const u = await need();
    const r = await exec("UPDATE cuti SET status='Dibatalkan' WHERE id=? AND user_id=? AND status='Menunggu'", [i(m, 'id'), u.id]);
    if (!r.affectedRows) gagal('Pengajuan tidak dapat dibatalkan');
    return { pesan: 'Pengajuan dibatalkan' };
  },

  /* ---------- izin, sakit, setengah hari, WFH, dinas luar kota ---------- */
  async ketidakhadiran_ajukan(m) {
    const u = await need();
    if (u.role === 'direktur') gagal('Super Admin tidak melakukan absensi');
    const jenis = s(m, 'jenis');
    validasiLinkBukti(m);
    if (!['sakit', 'izin', 'keperluan', 'libur', 'lainnya', 'setengah_hari', 'wfh', 'dlk'].includes(jenis)) gagal('Jenis pengajuan tidak sah');
    // izin setengah hari dihapus per 26 Nov 2026 (arahan HRD), diganti Izin Pulang Lebih Awal
    if (jenis === 'setengah_hari') gagal('Izin setengah hari sudah tidak dipakai. Ajukan "Izin Pulang Lebih Awal" di menu Pengajuan.');
    const tgl = s(m, 'tanggal');
    if (!POLA_TGL.test(tgl)) gagal('Tanggal tidak sah');
    // setengah hari selalu satu tanggal; jenis lain boleh rentang tanggal
    const sampai = jenis === 'setengah_hari' ? tgl : s(m, 'sampai') || tgl;
    if (!POLA_TGL.test(sampai) || sampai < tgl) gagal('Tanggal selesai tidak sah');
    let sesiIzin = '';
    if (jenis === 'setengah_hari') {
      sesiIzin = s(m, 'sesi');
      if (sesiIzin !== 'pagi' && sesiIzin !== 'siang') gagal('Pilih sesi pagi atau siang');
    }
    const alasan = teksPanjang(m, 'alasan', 'Keterangan');
    // keterangan wajib untuk semua jenis kecuali libur
    if (alasan === '' && jenis !== 'libur')
      gagal(jenis === 'dlk' ? 'Tuliskan kota tujuan dan keperluan dinas'
        : jenis === 'wfh' ? 'Tuliskan tugas / laporan pekerjaan selama WFH' : 'Keterangan wajib diisi');
    const hariIni = tglWIB();
    // dinas luar kota sering baru diajukan setelah pulang dari perjalanan (arahan HRD 17 Nov 2026): 90 hari ke belakang
    if (jenis === 'dlk') { if (tgl < tambahHari(hariIni, -90)) gagal('Pengajuan dinas luar kota paling lambat 90 hari setelah tanggal dinas'); }
    else if (tgl < tambahHari(hariIni, -30)) gagal('Pengajuan hanya bisa untuk 30 hari terakhir');
    if (sampai > tambahHari(hariIni, 60)) gagal('Pengajuan paling jauh 60 hari ke depan');
    if ((epoch(sampai) - epoch(tgl)) / 86400 > 30) gagal('Rentang paling panjang 31 hari');

    // satu baris per tanggal; pada rentang, hari libur dilewati
    const tanggal: string[] = [];
    for (let t = tgl; t <= sampai; t = tambahHari(t, 1)) {
      if (tgl !== sampai && (await jadwalHari(u, t)).libur) continue;
      tanggal.push(t);
    }
    if (!tanggal.length) gagal('Semua tanggal pada rentang itu adalah hari libur');
    for (const t of tanggal) {
      if (!KET_TETAP_KERJA.includes(jenis) && (await sudahAdaAbsensi(u.id, t)))
        gagal(`Anda tercatat hadir pada ${tglId(t)}, keterangan tidak diperlukan`);
      const ada = await q1(`SELECT id FROM ketidakhadiran WHERE user_id=? AND tanggal=?
        AND status IN ('Menunggu Rekomendasi','Menunggu HR','Disetujui')`, [u.id, t]);
      if (ada) gagal('Sudah ada pengajuan untuk ' + tglId(t));
    }
    const status = (await perluRekomendasi(u)) ? 'Menunggu Rekomendasi' : 'Menunggu HR';
    const idBaru: number[] = [];
    for (const t of tanggal)
      idBaru.push((await exec('INSERT INTO ketidakhadiran (user_id,tanggal,jenis,sesi,alasan,status) VALUES (?,?,?,?,?,?)', [u.id, t, jenis, sesiIzin, alasan, status])).insertId);
    // satu bukti untuk seluruh tanggal pada pengajuan ini (bukan pengajuan lama di tanggal yang sama)
    const buktiLink = await simpanBuktiPengajuan(m, u, 'ketidakhadiran', idBaru[0]);
    if (buktiLink) await exec(`UPDATE ketidakhadiran SET bukti_link=? WHERE id IN (${idBaru.map(Number).join(',')})`, [buktiLink]);
    await logAksi(u.id, 'ajukan_ketidakhadiran', labelKet(jenis) + ' ' + tgl + (sampai !== tgl ? '..' + sampai : ''));
    await beriTahu(penyetujuUntuk(u.id), { jenis: 'pengajuan', tautan: '/persetujuan', judul: `Pengajuan ${labelKet(jenis)} dari ${u.nama}`,
      isi: `${tglId(tgl)}${sampai !== tgl ? ' – ' + tglId(sampai) : ''}${alasan ? ' · ' + alasan.slice(0, 120) : ''}. Menunggu persetujuan Anda.` });
    const n = tanggal.length;
    return { pesan: labelKet(jenis) + (n > 1 ? ` ${n} hari` : '') + ' terkirim. Menunggu persetujuan atasan.' };
  },
  async ketidakhadiran_saya() {
    const u = await need();
    const l = await q(`SELECT k.*, u.nama, u.nik FROM ketidakhadiran k JOIN users u ON u.id=k.user_id
      WHERE k.user_id=? ORDER BY k.id DESC LIMIT 60`, [u.id]);
    return l.map(ketRow);
  },
  async ketidakhadiran_batal(m) {
    const u = await need();
    const r = await exec(`UPDATE ketidakhadiran SET status='Dibatalkan'
      WHERE id=? AND user_id=? AND status IN ('Menunggu Rekomendasi','Menunggu HR')`, [i(m, 'id'), u.id]);
    if (!r.affectedRows) gagal('Keterangan tidak dapat dibatalkan');
    return { pesan: 'Keterangan dibatalkan' };
  },

  /* ---------- lembur, ganti shift, libur ---------- */
  async pengajuan_ajukan(m) {
    const u = await need();
    const jenis = s(m, 'jenis');
    validasiLinkBukti(m);
    if (!['lembur', 'lupa_in', 'lupa_out', 'izin_telat', 'pulang_awal'].includes(jenis)) gagal('Jenis pengajuan tidak sah');
    if (jenis !== 'lembur' && u.role === 'direktur') gagal('Super Admin tidak melakukan absensi');
    const tgl = s(m, 'tanggal');
    if (!POLA_TGL.test(tgl)) gagal('Tanggal tidak sah');
    const alasan = teksPanjang(m, 'alasan', 'Alasan');
    if (alasan === '' && jenis !== 'lupa_out') gagal('Alasan wajib diisi');   // lupa clock out: alasan opsional
    const hariIni = tglWIB();
    if (jenis === 'lembur') { if (tgl < tambahHari(hariIni, -90)) gagal('Pengajuan lembur paling lambat 90 hari setelah tanggal lembur'); }
    else if (tgl < tambahHari(hariIni, -7)) gagal('Pengajuan hanya bisa untuk 7 hari terakhir');

    let jamA: string | null = null, jamB: string | null = null, menit = 0, sebelum = '', sesudah = '', jenisLembur = 'biasa', lokasi = '';
    if (jenis === 'lembur') {
      jamA = s(m, 'jamMulai'); jamB = s(m, 'jamSelesai');
      if (!POLA_JAM.test(jamA) || !POLA_JAM.test(jamB)) gagal('Jam lembur tidak sah');
      let d = Math.round((epoch('2000-01-01', jamB) - epoch('2000-01-01', jamA)) / 60);
      if (d <= 0) d += 1440;
      // aturan lembur sejak 27 Nov 2026 (lib/lembur.ts): pilih lokasi; event online hanya hari Minggu; driver tanpa batas jam & tanpa event
      const baru = aturanBaru(tgl), minggu = hariKe(tgl) === 7;
      const tanpaBatas = baru && Number((await q1('SELECT lembur_tanpa_batas FROM gaji_karyawan WHERE user_id=?', [u.id]))?.lembur_tanpa_batas ?? 0) === 1;
      const maksJam = await setgInt('lembur_maks_jam', 8);
      if (!tanpaBatas && maksJam > 0 && d > maksJam * 60) gagal(`Lembur maksimal ${maksJam} jam per pengajuan`);
      jenisLembur = s(m, 'jenisLembur', 'biasa');
      if (!['biasa', 'event_onsite', 'event_rumah'].includes(jenisLembur)) gagal('Jenis lembur tidak sah');
      if (baru && jenisLembur !== 'biasa' && !minggu) gagal('Event online hanya untuk lembur hari Minggu');
      if (tanpaBatas && jenisLembur !== 'biasa') gagal('Lembur Anda hanya lembur biasa (tanpa pilihan event online)');
      lokasi = lokasiLembur(jenisLembur, s(m, 'lokasi'));
      if (baru && !lokasi) gagal('Pilih lokasi lembur: rumah atau kantor');
      menit = d; jamA += ':00'; jamB += ':00';
      sesudah = 'Lembur ' + jamTeks(menit) + (jenisLembur === 'biasa' ? (minggu && baru ? ' · hari Minggu' : '') : ' · event online') + (lokasi ? ` · di ${lokasi}` : '');
    } else {
      // jam sebenarnya (lupa clock in / out) atau perkiraan jam tiba (izin terlambat)
      const jam = s(m, 'jam');
      if (!POLA_JAM.test(jam)) gagal('Jam tidak sah');
      if (tgl > hariIni) {
        if (jenis === 'pulang_awal') gagal('Izin pulang lebih awal diajukan pada hari itu, setelah clock in');
        if (jenis !== 'izin_telat') gagal('Lupa clock in / out hanya untuk hari ini atau yang sudah lewat');
        if (tgl > tambahHari(hariIni, 30)) gagal('Izin terlambat paling jauh 30 hari ke depan');
      }
      // pulang lebih awal boleh diajukan sebelum pulang (jam rencana pulang), lupa clock in/out hanya untuk jam yang sudah lewat
      if (tgl === hariIni && !['izin_telat', 'pulang_awal'].includes(jenis) && jam > jamWIB().slice(0, 5)) gagal('Jam yang diajukan belum terjadi');
      const a = await q1('SELECT in_time, out_time, jadwal_out FROM absensi WHERE user_id=? AND tanggal=?', [u.id, tgl]);
      if (jenis === 'lupa_out') {
        if (!a?.in_time) gagal('Belum ada clock in pada tanggal itu. Ajukan "Lupa Clock In" terlebih dulu.');
        if (a.out_time) gagal('Jam pulang tanggal itu sudah tercatat');
        sebelum = 'Masuk ' + String(a.in_time).slice(0, 5);
      } else if (jenis === 'lupa_in') {
        sebelum = a?.in_time ? 'Tercatat masuk ' + String(a.in_time).slice(0, 5) : 'Tidak ada clock in';
      } else if (jenis === 'pulang_awal') {
        if (!a?.in_time) gagal('Clock in dulu pada hari itu, lalu ajukan izin pulang lebih awal');
        if (jam <= String(a.in_time).slice(0, 5)) gagal('Jam pulang harus setelah jam masuk ' + String(a.in_time).slice(0, 5));
        const jadwal = a.jadwal_out ? String(a.jadwal_out).slice(0, 5) : '';
        if (jadwal && jam >= jadwal) gagal(`Jam pulang ${jam} tidak lebih awal dari jadwal pulang ${jadwal}`);
        sebelum = jadwal ? 'Jadwal pulang ' + jadwal : 'Masuk ' + String(a.in_time).slice(0, 5);
      }
      jamA = jam + ':00';
      sesudah = (jenis === 'izin_telat' ? 'Perkiraan tiba ' : jenis === 'lupa_in' ? 'Masuk ' : 'Pulang ') + jam;
    }
    const ada = await q1(`SELECT id FROM pengajuan WHERE user_id=? AND tanggal=? AND jenis=?
      AND status IN ('Menunggu Rekomendasi','Menunggu HR')`, [u.id, tgl, jenis]);
    if (ada) gagal('Sudah ada pengajuan sejenis yang masih berjalan untuk tanggal itu');
    const status = (await perluRekomendasi(u)) ? 'Menunggu Rekomendasi' : 'Menunggu HR';
    const ins = await exec(`INSERT INTO pengajuan (user_id,jenis,tanggal,jam_mulai,jam_selesai,menit,jenis_lembur,lokasi_lembur,alasan,status,jadwal_sebelum,jadwal_sesudah)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [u.id, jenis, tgl, jamA, jamB, menit, jenisLembur, lokasi, alasan, status, sebelum, sesudah]);
    const buktiLink = await simpanBuktiPengajuan(m, u, 'pengajuan', ins.insertId);
    if (buktiLink) await exec('UPDATE pengajuan SET bukti_link=? WHERE id=?', [buktiLink, ins.insertId]);
    await logAksi(u.id, 'ajukan_' + jenis, tgl);
    await beriTahu(penyetujuUntuk(u.id), { jenis: 'pengajuan', tautan: '/persetujuan', judul: `Pengajuan ${labelJenis(jenis)} dari ${u.nama}`,
      isi: `${tglId(tgl)} · ${sesudah}${alasan ? ' · ' + alasan.slice(0, 120) : ''}. Menunggu persetujuan Anda.` });
    return { pesan: 'Pengajuan terkirim. Menunggu keputusan atasan.' };
  },
  async pengajuan_saya() {
    const u = await need();
    const l = await q(`SELECT p.*, u.nama, u.nik FROM pengajuan p JOIN users u ON u.id=p.user_id
      WHERE p.user_id=? ORDER BY p.id DESC LIMIT 60`, [u.id]);
    return Promise.all(l.map(pengajuanRow));
  },
  async pengajuan_riwayat(m) {
    const u = await need(), h = paramHalaman(m), jenis = s(m, 'filter', 'semua');
    const union = `
      SELECT 'cuti' tipe, c.id, c.created_at diajukan, c.status, c.jenis judul, c.alasan ket, c.catatan, c.bukti_link buktiLink,
        CONCAT(DATE_FORMAT(c.mulai,'%d/%m/%Y'),' - ',DATE_FORMAT(c.selesai,'%d/%m/%Y'),' · ',c.hari,' hari') waktu FROM cuti c WHERE c.user_id=?
      UNION ALL SELECT 'ket' tipe, k.id, k.created_at diajukan, k.status, k.jenis judul, k.alasan ket, k.catatan_hr catatan, k.bukti_link buktiLink,
        DATE_FORMAT(k.tanggal,'%d/%m/%Y') waktu FROM ketidakhadiran k WHERE k.user_id=?
      UNION ALL SELECT 'pengajuan' tipe, p.id, p.created_at diajukan, p.status, p.jenis judul, p.alasan ket, p.catatan_hr catatan, p.bukti_link buktiLink,
        CONCAT(DATE_FORMAT(p.tanggal,'%d/%m/%Y'),IF(p.jam_mulai IS NOT NULL,CONCAT(' · ',TIME_FORMAT(p.jam_mulai,'%H:%i'),IF(p.jam_selesai IS NOT NULL,CONCAT('–',TIME_FORMAT(p.jam_selesai,'%H:%i')),'')),'')) waktu
        FROM pengajuan p WHERE p.user_id=? AND p.jenis IN ('lembur','lupa_in','lupa_out','izin_telat','pulang_awal')
`;
    let filter = '';
    if (jenis === 'menunggu') filter += " WHERE status LIKE 'Menunggu%'";
    else if (jenis === 'disetujui') filter += " WHERE status IN ('Disetujui','Dibayar','Aktif','Lunas')";
    else if (jenis === 'ditolak') filter += " WHERE status LIKE 'Ditolak%'";
    else filter += " WHERE status<>'Dibatalkan'";
    const params: unknown[] = [u.id, u.id, u.id];
    if (h.cari) { filter += ' AND (judul LIKE ? OR ket LIKE ? OR status LIKE ? OR waktu LIKE ?)'; params.push(...Array(4).fill(polaCari(h.cari))); }
    const total = Number(await nilai(`SELECT COUNT(*) FROM (${union}) riwayat${filter}`, params));
    const rows = await q(`SELECT * FROM (${union}) riwayat${filter} ORDER BY diajukan DESC LIMIT ? OFFSET ?`, [...params, h.limit, h.offset]);
    return hasilHalaman(rows.map((x) => ({ ...x, jenis: x.tipe, tglAjukan: x.diajukan, catatan: x.catatan ?? '', buktiLink: x.buktiLink ?? '' })), total, h.page);
  },
  async pengajuan_batal(m) {
    const u = await need();
    const r = await exec(`UPDATE pengajuan SET status='Dibatalkan'
      WHERE id=? AND user_id=? AND status IN ('Menunggu Rekomendasi','Menunggu HR')`, [i(m, 'id'), u.id]);
    if (!r.affectedRows) gagal('Pengajuan tidak dapat dibatalkan');
    return { pesan: 'Pengajuan dibatalkan' };
  },
};

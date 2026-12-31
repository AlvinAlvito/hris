/* Pengingat pendaftaran BPJS Ketenagakerjaan (arahan HRGA 31 Des 2026): karyawan yang memasuki bulan kerja ke-4
   (tanggal masuk + 3 bulan) dan belum punya nomor BPJS Ketenagakerjaan.
   - Penerima notifikasi: HC & Super Admin. Tahap H-7 dan saat masuk bulan ke-4; tiap tahap terkirim sekali per karyawan.
   - Daftar yang sama tampil di menu BPJS (tab Ketenagakerjaan) sampai nomor kartunya diisi.
   Dipanggil penjadwal pengingat (server/pengingat.ts) tiap 15 menit pada jam kerja. */
import { q } from './db';
import { kirimNotif } from './notifikasi';
import { jamWIB, tglWIB } from './waktu';

const H_SEBELUM = 7;
const tglIndo = (t: string) => t.split('-').reverse().join('/');
const selisihHari = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);

export type PerluBpjsTk = { id: number; nik: string; nama: string; dept: string; jabatan: string; tglMasuk: string; bulan4: string; hari: number; ikut: boolean };

/* karyawan aktif tanpa nomor BPJS TK yang sudah / dalam 7 hari memasuki bulan kerja ke-4 */
export async function daftarPerluBpjsTk(): Promise<PerluBpjsTk[]> {
  const hariIni = tglWIB();
  const l = await q(`SELECT u.id, u.nik, u.nama, u.dept, u.jabatan, DATE_FORMAT(u.tgl_masuk,'%Y-%m-%d') masuk,
      DATE_FORMAT(DATE_ADD(u.tgl_masuk, INTERVAL 3 MONTH),'%Y-%m-%d') bulan4, COALESCE(g.ikut_bpjs_tk,0) ikut
    FROM users u LEFT JOIN gaji_karyawan g ON g.user_id=u.id
    WHERE u.aktif=1 AND u.role<>'direktur' AND u.tgl_masuk IS NOT NULL AND COALESCE(TRIM(u.bpjs_tk_no),'')=''
      AND DATE_ADD(u.tgl_masuk, INTERVAL 3 MONTH) <= DATE_ADD(?, INTERVAL ${H_SEBELUM} DAY)
    ORDER BY bulan4, u.nama`, [hariIni]);
  return l.map((k) => ({ id: k.id, nik: k.nik ?? '', nama: k.nama, dept: k.dept ?? '', jabatan: k.jabatan ?? '', tglMasuk: k.masuk, bulan4: k.bulan4,
    hari: selisihHari(k.bulan4, hariIni), ikut: Number(k.ikut) === 1 }));
}

export async function periksaBpjsTk(paksa = false): Promise<void> {
  const jam = jamWIB().slice(0, 5);
  if (!paksa && (jam < '08:00' || jam > '17:00' || Number(jam.slice(3)) % 15 !== 0)) return;
  const l = await daftarPerluBpjsTk();
  if (!l.length) return;
  const hc = (await q("SELECT id FROM users WHERE aktif=1 AND role IN ('admin','direktur')")).map((x) => x.id as number);
  if (!hc.length) return;
  for (const k of l) {
    const tahap = k.hari > 0 ? 'h7' : 'h0';
    const kapan = k.hari > 0 ? `memasuki bulan kerja ke-4 dalam ${k.hari} hari (${tglIndo(k.bulan4)})`
      : k.hari === 0 ? 'memasuki bulan kerja ke-4 hari ini' : `sudah memasuki bulan kerja ke-4 sejak ${tglIndo(k.bulan4)}`;
    await kirimNotif(hc, {
      jenis: 'bpjs', kunci: `bpjstk:${k.id}:${tahap}`, tautan: '/bpjs',
      judul: `Daftarkan BPJS Ketenagakerjaan: ${k.nama}`,
      isi: `${k.nama}${k.jabatan ? ` (${k.jabatan})` : ''} ${kapan}, masuk kerja ${tglIndo(k.tglMasuk)}, dan belum punya nomor BPJS Ketenagakerjaan. `
        + 'Setelah didaftarkan, isi nomor kartunya di menu BPJS.',
    });
  }
}

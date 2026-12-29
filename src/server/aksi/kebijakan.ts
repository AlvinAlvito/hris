/* Menu "Aturan & Kebijakan" (HC / Super Admin): satu tempat untuk semua aturan yang dipakai sistem —
   absensi & jam kerja, potongan gaji, lembur, cuti & dinas, BPJS & slip. Nilai disimpan di tabel settings
   (kunci yang sama dengan yang dibaca payroll, absensi & rekap), setiap perubahan dicatat beserta nilai lama → baru. */
import { q } from '@/lib/db';
import { gagal } from '@/lib/http';
import { logAksi, need } from '@/lib/aturan';
import { batalJadwalKerja, jadwalKerja, jadwalKerjaSah, riwayatJadwal, setSetting, settings, settingsPublik, simpanJadwalKerja } from '@/lib/pengaturan';
import { tglWIB } from '@/lib/waktu';
import { POLA_TGL } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';

type Spek = { k: string; label: string; jenis: 'int' | 'num' | 'bool' | 'tgl' | 'teks'; min?: number; max?: number; bawaan: string | number };
export const SPEK_ATURAN: Spek[] = [
  // absensi & jam kerja
  { k: 'toleransi', label: 'Toleransi keterlambatan (menit)', jenis: 'int', min: 0, max: 120, bawaan: 10 },
  { k: 'tanggal_mulai_hris', label: 'Tanggal mulai pemakaian HRIS', jenis: 'tgl', bawaan: '' },
  { k: 'libur_nasional_aktif', label: 'Libur nasional & cuti bersama tidak dihitung hari kerja', jenis: 'bool', bawaan: 1 },
  { k: 'batas_jam_terbuka', label: 'Batas lupa clock out (jam sejak clock in)', jenis: 'int', min: 1, max: 48, bawaan: 18 },
  { k: 'wajib_foto', label: 'Wajib foto saat absen', jenis: 'bool', bawaan: 1 },
  { k: 'titik_awal_oleh_admin', label: 'Titik awal lapangan hanya diatur HC', jenis: 'bool', bawaan: 0 },
  { k: 'min_jarak_default', label: 'Jarak minimum default mode lapangan (km)', jenis: 'num', min: 0.1, max: 100, bawaan: 2.5 },
  { k: 'rekomendasi_atasan', label: 'Pengajuan perlu rekomendasi atasan sebelum HC', jenis: 'bool', bawaan: 0 },
  // potongan gaji
  { k: 'periode_tutup', label: 'Tanggal tutup periode gaji', jenis: 'int', min: 1, max: 28, bawaan: 26 },
  { k: 'telat_bebas_menit', label: 'Terlambat tanpa potongan sampai (menit)', jenis: 'int', min: 0, max: 600, bawaan: 20 },
  { k: 'telat_blok_menit', label: 'Potongan keterlambatan dihitung per (menit)', jenis: 'int', min: 1, max: 600, bawaan: 20 },
  { k: 'telat_denda', label: 'Potongan per blok keterlambatan (Rp)', jenis: 'int', min: 0, max: 100000000, bawaan: 25000 },
  { k: 'potong_izin_persen', label: 'Potongan izin (% per hari)', jenis: 'int', min: 0, max: 100, bawaan: 100 },
  { k: 'potong_alpa_persen', label: 'Potongan alpa / tanpa keterangan (% per hari)', jenis: 'int', min: 0, max: 100, bawaan: 100 },
  { k: 'potong_sakit_persen', label: 'Potongan sakit (% per hari)', jenis: 'int', min: 0, max: 100, bawaan: 50 },
  { k: 'potong_batas_tkeh', label: 'Total potongan maksimal sebesar tunjangan kehadiran', jenis: 'bool', bawaan: 1 },
  // lembur
  { k: 'lembur_jam_pertama', label: 'Lembur Senin–Sabtu — jam pertama (Rp)', jenis: 'int', min: 0, max: 100000000, bawaan: 15000 },
  { k: 'lembur_jam_berikut', label: 'Lembur Senin–Sabtu — per jam berikutnya (Rp)', jenis: 'int', min: 0, max: 100000000, bawaan: 10000 },
  { k: 'lembur_minggu', label: 'Lembur biasa hari Minggu (Rp/jam)', jenis: 'int', min: 0, max: 100000000, bawaan: 20000 },
  { k: 'lembur_event_onsite', label: 'Event online hari Minggu di kantor (Rp/jam)', jenis: 'int', min: 0, max: 100000000, bawaan: 30000 },
  { k: 'lembur_event_rumah', label: 'Event online hari Minggu di rumah (Rp/jam)', jenis: 'int', min: 0, max: 100000000, bawaan: 20000 },
  { k: 'lembur_maks_jam', label: 'Maksimal jam per lembur', jenis: 'int', min: 1, max: 24, bawaan: 8 },
  { k: 'lembur_min_menit', label: 'Kelebihan jam tercatat lembur di absensi mulai (menit)', jenis: 'int', min: 0, max: 600, bawaan: 30 },
  // cuti & dinas
  { k: 'jatah_default', label: 'Jatah cuti tahunan default (hari)', jenis: 'int', min: 0, max: 60, bawaan: 12 },
  { k: 'dlk_kompensasi', label: 'Kompensasi dinas luar kota per hari (Rp)', jenis: 'int', min: 0, max: 100000000, bawaan: 25000 },
  { k: 'dlk_kompensasi_minggu', label: 'Kompensasi dinas luar kota hari Minggu per hari (Rp)', jenis: 'int', min: 0, max: 100000000, bawaan: 100000 },
  // BPJS & slip
  { k: 'bpjs_kes_p', label: 'BPJS Kesehatan perusahaan (%)', jenis: 'num', min: 0, max: 100, bawaan: 4 },
  { k: 'bpjs_kes_k', label: 'BPJS Kesehatan karyawan (%)', jenis: 'num', min: 0, max: 100, bawaan: 1 },
  { k: 'bpjs_kes_batas', label: 'Batas upah BPJS Kesehatan (Rp)', jenis: 'int', min: 0, max: 1000000000, bawaan: 12000000 },
  { k: 'jht_p', label: 'JHT perusahaan (%)', jenis: 'num', min: 0, max: 100, bawaan: 3.7 },
  { k: 'jht_k', label: 'JHT karyawan (%)', jenis: 'num', min: 0, max: 100, bawaan: 2 },
  { k: 'jkk', label: 'JKK (%)', jenis: 'num', min: 0, max: 100, bawaan: 0.24 },
  { k: 'jkm', label: 'JKM (%)', jenis: 'num', min: 0, max: 100, bawaan: 0.3 },
  { k: 'jp_p', label: 'Jaminan Pensiun perusahaan (%)', jenis: 'num', min: 0, max: 100, bawaan: 2 },
  { k: 'jp_k', label: 'Jaminan Pensiun karyawan (%)', jenis: 'num', min: 0, max: 100, bawaan: 1 },
  { k: 'jp_batas', label: 'Batas upah Jaminan Pensiun (Rp)', jenis: 'int', min: 0, max: 1000000000, bawaan: 11086300 },
  { k: 'bpjs_npp', label: 'NPP BPJS Ketenagakerjaan', jenis: 'teks', max: 30, bawaan: '' },
  { k: 'bpjs_kes_kode', label: 'Kode badan usaha BPJS Kesehatan', jenis: 'teks', max: 30, bawaan: '' },
  { k: 'slip_catatan', label: 'Catatan kaki slip gaji', jenis: 'teks', max: 255, bawaan: '' },
];

const HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
function nilaiTersimpan(sp: Spek, s: Record<string, string>): string | number | boolean {
  const v = s[sp.k];
  if (v === undefined || v === '') return sp.jenis === 'bool' ? Number(sp.bawaan) === 1 : sp.bawaan;
  if (sp.jenis === 'bool') return Number(v) === 1;
  if (sp.jenis === 'int' || sp.jenis === 'num') return Number(v);
  return v;
}
const teksNilai = (sp: Spek, v: unknown) => (sp.jenis === 'bool' ? (v ? 'aktif' : 'nonaktif') : String(v === '' ? '(kosong)' : v));

export const aksiKebijakan: KumpulanAksi = {
  async kb_ambil() {
    await need(['admin']);
    const s = await settings();
    return { nilai: Object.fromEntries(SPEK_ATURAN.map((sp) => [sp.k, nilaiTersimpan(sp, s)])), bawaan: Object.fromEntries(SPEK_ATURAN.map((sp) => [sp.k, sp.jenis === 'bool' ? Number(sp.bawaan) === 1 : sp.bawaan])),
      jadwalKerja: await jadwalKerja(), jadwalTerjadwal: (await riwayatJadwal()).filter((x) => x.mulai > tglWIB()) };
  },

  /* simpan sebagian aturan (satu bagian / tab); hanya kunci yang dikenal, divalidasi batasnya */
  /* batalkan perubahan jam kerja yang belum berlaku */
  async kb_batal_jadwal(m) {
    const u = await need(['admin']);
    const mulai = String(m.mulai ?? '');
    if (!(await batalJadwalKerja(mulai))) gagal('Jadwal tidak ditemukan atau sudah berlaku');
    await logAksi(u.id, 'ubah_aturan', `Batal perubahan jam kerja mulai ${mulai}`);
    return { pesan: 'Perubahan jam kerja terjadwal dibatalkan' };
  },

  async kb_simpan(m) {
    const u = await need(['admin']);
    const lama = await settings(), ubah: string[] = [];
    const data = (m.nilai && typeof m.nilai === 'object' ? m.nilai : {}) as Record<string, unknown>;
    const simpan: [string, string][] = [];
    let jadwalBaru: { jk: ReturnType<typeof jadwalKerjaSah> & object; mulai: string } | null = null;
    for (const [k, v] of Object.entries(data)) {
      const sp = SPEK_ATURAN.find((x) => x.k === k);
      if (!sp) gagal('Aturan tidak dikenal: ' + k);
      let baru: string;
      if (sp.jenis === 'bool') baru = v === true || v === 1 || v === '1' ? '1' : '0';
      else if (sp.jenis === 'tgl') { baru = String(v ?? '').trim(); if (baru && !POLA_TGL.test(baru)) gagal(`${sp.label}: tanggal tidak sah`); }
      else if (sp.jenis === 'teks') baru = String(v ?? '').trim().slice(0, sp.max ?? 255);
      else {
        const n = Number(String(v ?? '').replace(',', '.'));
        if (String(v ?? '').trim() === '' || !Number.isFinite(n)) gagal(`${sp.label}: isi dengan angka`);
        if (sp.jenis === 'int' && !Number.isInteger(n)) gagal(`${sp.label}: harus bilangan bulat`);
        if (n < (sp.min ?? 0) || n > (sp.max ?? Infinity)) gagal(`${sp.label}: harus antara ${sp.min} dan ${sp.max}`);
        baru = String(n);
      }
      const sebelum = nilaiTersimpan(sp, lama), sesudah = nilaiTersimpan(sp, { [k]: baru });
      if (String(sebelum) !== String(sesudah)) { simpan.push([k, baru]); ubah.push(`${sp.label}: ${teksNilai(sp, sebelum)} → ${teksNilai(sp, sesudah)}`); }
    }
    if ('jadwalKerja' in m) {
      const jk = jadwalKerjaSah(m.jadwalKerja);
      if (!jk) gagal('Jam kerja tidak sah: isi jam masuk & pulang (JJ:MM) dengan jam pulang setelah jam masuk');
      if (!Object.values(jk).some(Boolean)) gagal('Minimal satu hari kerja dalam seminggu');
      // jadwalMulai (opsional, tanggal setelah hari ini) = jam kerja baru dijadwalkan berlaku mulai tanggal itu
      const mulai = String(m.jadwalMulai ?? '').trim();
      if (mulai && !/^\d{4}-\d{2}-\d{2}$/.test(mulai)) gagal('Tanggal mulai berlaku tidak sah');
      const terjadwal = !!mulai && mulai > tglWIB();
      const jl = await jadwalKerja(terjadwal ? mulai : undefined);
      const awal = ubah.length;
      for (let d = 1; d <= 7; d++) {
        const a = jl[d] ? jl[d]!.join('–') : 'libur', b = jk[d] ? jk[d]!.join('–') : 'libur';
        if (a !== b) ubah.push(`Jam kerja ${HARI[d]}${terjadwal ? ` (mulai ${mulai})` : ''}: ${a} → ${b}`);
      }
      if (ubah.length > awal) jadwalBaru = { jk, mulai: terjadwal ? mulai : '' };
    }
    if (!ubah.length) return { pesan: 'Tidak ada perubahan', settings: await settingsPublik() };
    for (const [k, v] of simpan) await setSetting(k, v);
    if (jadwalBaru) await simpanJadwalKerja(jadwalBaru.jk, jadwalBaru.mulai);
    await logAksi(u.id, 'ubah_aturan', ubah.join('; ').slice(0, 1000));
    return { pesan: `${ubah.length} aturan diperbarui`, ubah, settings: await settingsPublik() };
  },

  /* riwayat perubahan aturan (siapa, kapan, apa) */
  async kb_riwayat() {
    await need(['admin']);
    return (await q(`SELECT l.id, l.keterangan, l.created_at, u.nama FROM log_aktivitas l LEFT JOIN users u ON u.id=l.user_id
      WHERE l.aksi IN ('ubah_aturan','ubah_setelan_payroll','ubah_pengaturan') ORDER BY l.id DESC LIMIT 40`))
      .map((r) => ({ id: r.id, oleh: r.nama ?? '-', waktu: r.created_at, isi: r.keterangan || 'Pengaturan diubah' }));
  },
};

/* Rumus upah lembur POSI — satu sumber untuk slip gaji, rekap Finance, Laporan Lembur, dan formulir pengajuan.
   Arahan HRD 7 Des 2026, berlaku untuk lembur TANGGAL 27 November 2026 dan seterusnya:
     1. Senin–Sabtu (rumah / kantor)        : Rp15.000 jam pertama + Rp10.000 per jam berikutnya, maks 8 jam
     2. Minggu lembur biasa (rumah / kantor): Rp20.000 per jam, maks 8 jam
     3. Minggu event online di rumah        : Rp20.000 per jam, maks 8 jam
     4. Minggu event online di kantor       : Rp30.000 per jam, maks 8 jam
     5. Karyawan "lembur tanpa batas jam" (driver): tanpa batas maksimal jam, hanya pilihan 1 & 2
   Lembur sebelum 27 Nov 2026 tetap memakai aturan lama (hari Minggu biasa = tarif Senin–Sabtu, batas jam berlaku untuk semua).
   Tarif bisa diubah HC di Aturan & Kebijakan. Fungsi di sini murni (tanpa database) agar bisa dipakai server & browser. */

export const MULAI_ATURAN_LEMBUR = '2026-11-27';
export type TarifLembur = { lembur_jam_pertama: number; lembur_jam_berikut: number; lembur_minggu: number; lembur_event_onsite: number; lembur_event_rumah: number; lembur_maks_jam: number };
export const TARIF_LEMBUR_BAWAAN: TarifLembur = { lembur_jam_pertama: 15000, lembur_jam_berikut: 10000, lembur_minggu: 20000, lembur_event_onsite: 30000, lembur_event_rumah: 20000, lembur_maks_jam: 8 };
export type GolonganLembur = 'biasa' | 'minggu' | 'event_onsite' | 'event_rumah';
export const LABEL_GOLONGAN: Record<GolonganLembur, string> = {
  biasa: 'Lembur biasa', minggu: 'Minggu · lembur biasa', event_onsite: 'Minggu · event online di kantor', event_rumah: 'Minggu · event online di rumah',
};
export const LABEL_LOKASI: Record<string, string> = { kantor: 'Kantor', rumah: 'Rumah' };

/* 1 = Senin … 7 = Minggu, tanpa terpengaruh zona waktu komputer */
export function hariKe(tgl: string): number { const [y, m, d] = tgl.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7; }
export const aturanBaru = (tgl: string) => String(tgl).slice(0, 10) >= MULAI_ATURAN_LEMBUR;

export function golonganLembur(tgl: string, jenis: string): GolonganLembur {
  if (jenis === 'event_onsite' || jenis === 'event_rumah') return jenis;
  return aturanBaru(tgl) && hariKe(tgl) === 7 ? 'minggu' : 'biasa';
}
/* lokasi lembur: event mengikuti jenisnya; lembur biasa dari pilihan karyawan (data lama bisa kosong) */
export function lokasiLembur(jenis: string, lokasi?: string | null): string {
  return jenis === 'event_onsite' ? 'kantor' : jenis === 'event_rumah' ? 'rumah' : lokasi === 'kantor' || lokasi === 'rumah' ? lokasi : '';
}

/* upah satu lembur. tanpaBatas (driver) hanya berlaku untuk lembur dengan aturan baru. maksJam null = tanpa batas */
export function hitungUpahLembur(menit: number, tgl: string, jenis: string, t: TarifLembur, tanpaBatas = false) {
  const golongan = golonganLembur(tgl, jenis);
  const maksJam = tanpaBatas && aturanBaru(tgl) ? null : t.lembur_maks_jam > 0 ? t.lembur_maks_jam : 24;
  const jamAsli = Math.max(0, Number(menit) || 0) / 60, jam = maksJam === null ? jamAsli : Math.min(jamAsli, maksJam);
  const nominal = golongan === 'event_onsite' ? jam * t.lembur_event_onsite : golongan === 'event_rumah' ? jam * t.lembur_event_rumah
    : golongan === 'minggu' ? jam * t.lembur_minggu
    : jam <= 1 ? jam * t.lembur_jam_pertama : t.lembur_jam_pertama + (jam - 1) * t.lembur_jam_berikut;
  return { golongan, jam, maksJam, nominal: Math.round(nominal), dibatasi: jamAsli > jam };
}

/* rumus Excel untuk satu baris (sel jam = G{r}), sama dengan hitungUpahLembur */
export function rumusExcelLembur(selJam: string, golongan: GolonganLembur, maksJam: number | null, t: TarifLembur): string {
  const j = maksJam === null ? selJam : `MIN(${selJam},${maksJam})`;
  return golongan === 'event_onsite' ? `${j}*${t.lembur_event_onsite}` : golongan === 'event_rumah' ? `${j}*${t.lembur_event_rumah}`
    : golongan === 'minggu' ? `${j}*${t.lembur_minggu}`
    : `IF(${j}<=1,${j}*${t.lembur_jam_pertama},${t.lembur_jam_pertama}+(${j}-1)*${t.lembur_jam_berikut})`;
}

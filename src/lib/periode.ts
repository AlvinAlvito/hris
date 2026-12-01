/* Utilitas periode gaji (YYYY-MM) dan nominal uang dari isian */
import type { Masukan } from './http';
import { nilai } from './db';
import { setg } from './pengaturan';

export const periodeSah = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
/* Periode gaji "YYYY-MM" = (tanggal tutup + 1) bulan sebelumnya s.d. tanggal tutup bulan itu. Tanggal tutup diatur HC di menu
   Aturan & Kebijakan (bawaan 26: 27 Okt 2026 – 26 Nov 2026), sama untuk payroll dan rekap Excel Finance. */
export const TUTUP_BAWAAN = 26;
export async function tanggalTutup(): Promise<number> {
  const v = Number(await setg('periode_tutup', ''));
  return Number.isInteger(v) && v >= 1 && v <= 28 ? v : TUTUP_BAWAAN;
}
const isoUtc = (d: Date) => d.toISOString().slice(0, 10);
export function periodeSebelum(p: string): string {
  const [th, bl] = p.split('-').map(Number);
  return bl === 1 ? `${th - 1}-12` : `${th}-${String(bl - 1).padStart(2, '0')}`;
}
/* hari setelah tanggal tutup bulan sebelumnya (Date.UTC menangani bulan yang lebih pendek) */
export const periodeAwal = (p: string, tutup = TUTUP_BAWAAN) => isoUtc(new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 2, tutup + 1)));
export const periodeAkhir = (p: string, tutup = TUTUP_BAWAAN) => `${p}-${String(tutup).padStart(2, '0')}`;
/* jumlah hari kalender dalam periode (untuk prorata) */
export const hariDalamBulan = (p: string, tutup = TUTUP_BAWAAN) =>
  Math.round((Date.parse(periodeAkhir(p, tutup) + 'T00:00:00Z') - Date.parse(periodeAwal(p, tutup) + 'T00:00:00Z')) / 86400000) + 1;
export function periodeBerikut(p: string): string {
  const d = new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7), 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
/* periode gaji yang memuat sebuah tanggal (tanggal 27 ke atas masuk periode bulan berikutnya) */
export function periodeDariTanggal(t: string, tutup = TUTUP_BAWAAN): string {
  const p = t.slice(0, 7);
  return Number(t.slice(8, 10)) > tutup ? periodeBerikut(p) : p;
}
export async function periodeTerkunci(p: string): Promise<boolean> {
  return !!(await nilai("SELECT 1 FROM payroll_periode WHERE periode=? AND status='final'", [p]));
}

/* nominal uang: "Rp1.500.000" → 1500000 */
export function uang(m: Masukan, k: string): number {
  const v = m[k];
  if (typeof v === 'number') return Math.trunc(v);
  const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}
/* bendera 0/1 yang bisa dikirim sebagai boolean atau angka; tidak ada = bawaan */
export function bendera(m: Masukan, k: string, bawaan: boolean): boolean {
  const v = m[k];
  if (v === undefined || v === null || v === '') return bawaan;
  if (typeof v === 'boolean') return v;
  return !['0', 'false'].includes(String(v));
}

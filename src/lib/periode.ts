/* Utilitas periode gaji (YYYY-MM) dan nominal uang dari isian */
import type { Masukan } from './http';
import { nilai } from './db';

export const periodeSah = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
/* Periode gaji "YYYY-MM" = 27 bulan sebelumnya s.d. 26 bulan itu (sama dengan rekap keterlambatan, lembur & kehadiran untuk Finance).
   mis. 2026-11 = 27 Okt 2026 – 26 Nov 2026. */
export const TGL_TUTUP = 26;
export function periodeSebelum(p: string): string {
  const [th, bl] = p.split('-').map(Number);
  return bl === 1 ? `${th - 1}-12` : `${th}-${String(bl - 1).padStart(2, '0')}`;
}
export const periodeAwal = (p: string) => `${periodeSebelum(p)}-${TGL_TUTUP + 1}`;
export const periodeAkhir = (p: string) => `${p}-${TGL_TUTUP}`;
/* jumlah hari kalender dalam periode (untuk prorata) */
export const hariDalamBulan = (p: string) => Math.round((Date.parse(periodeAkhir(p) + 'T00:00:00Z') - Date.parse(periodeAwal(p) + 'T00:00:00Z')) / 86400000) + 1;
export function periodeBerikut(p: string): string {
  const d = new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7), 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
/* periode gaji yang memuat sebuah tanggal (tanggal 27 ke atas masuk periode bulan berikutnya) */
export function periodeDariTanggal(t: string): string {
  const p = t.slice(0, 7);
  return Number(t.slice(8, 10)) > TGL_TUTUP ? periodeBerikut(p) : p;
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

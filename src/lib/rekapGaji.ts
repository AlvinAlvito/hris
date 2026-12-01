/* Rumus kehadiran & keterlambatan yang dipakai bersama oleh rekap Excel untuk Finance dan slip gaji (payroll),
   supaya angka di keduanya selalu sama.
   Kode per hari mengikuti rekap manual HC: 1 hadir · PD perjalanan dinas · W WFH · S sakit · I izin · C cuti tahunan · C.K cuti lain · A alpa
   · kosong = libur / belum terjadi / belum bekerja. */
import { q, type Baris } from './db';
import { hariLiburMingguan, liburResmi } from './aturan';
import { setg } from './pengaturan';
import { tanggalTutup } from './periode';
import { statusHarian } from './statusHarian';
import { hariIso, tambahHari, tglWIB } from './waktu';

export type RekapHadir = { kode: Record<string, string | number>; hariKerja: number };

export async function kodeHarian(users: Baris[], dari: string, sampai: string): Promise<Record<number, RekapHadir>> {
  const tanggal: string[] = [];
  for (let t = dari; t <= sampai; t = tambahHari(t, 1)) tanggal.push(t);
  const hariIni = tglWIB(), libur: string[] = [];
  for (const t of tanggal) if (await liburResmi(t)) libur.push(t);
  const peta = await statusHarian(users, dari, sampai);
  const ids = users.map((u) => Number(u.id)).join(',') || '0';
  const ket: Record<string, string> = {}, cuti: Record<string, string> = {}, jdw: Record<string, number | null> = {};
  for (const r of await q(`SELECT user_id, tanggal, jenis FROM ketidakhadiran WHERE status='Disetujui' AND tanggal BETWEEN ? AND ? AND user_id IN (${ids})`, [dari, sampai]))
    ket[r.user_id + '|' + r.tanggal] = r.jenis;
  for (const r of await q(`SELECT user_id, jenis, mulai, selesai FROM cuti WHERE status='Disetujui' AND mulai<=? AND selesai>=? AND user_id IN (${ids})`, [sampai, dari]))
    for (let t = r.mulai > dari ? r.mulai : dari; t <= (r.selesai < sampai ? r.selesai : sampai); t = tambahHari(t, 1)) cuti[r.user_id + '|' + t] = r.jenis;
  for (const r of await q(`SELECT user_id, tanggal, shift_id FROM jadwal_shift WHERE tanggal BETWEEN ? AND ? AND user_id IN (${ids})`, [dari, sampai]))
    jdw[r.user_id + '|' + r.tanggal] = r.shift_id;
  const hasil: Record<number, RekapHadir> = {};
  for (const u of users) {
    const mingguan = await hariLiburMingguan(u), kode: Record<string, string | number> = {};
    let hariKerja = 0;
    for (const t of tanggal) {
      const k = u.id + '|' + t;
      const bekerja = (!u.tgl_masuk || t >= u.tgl_masuk) && (!u.tgl_keluar || t <= u.tgl_keluar);
      const liburHari = k in jdw ? jdw[k] === null : mingguan.includes(hariIso(t)) || ((u.jam_mode ?? 'tetap') !== 'shift' && libur.includes(t));
      if (bekerja && !liburHari) hariKerja++;
      if (!bekerja || t > hariIni) continue;
      const st = peta[u.id]?.[t] ?? 'luar', jk = ket[k];
      if (jk === 'dlk') kode[t] = 'PD';
      else if (jk === 'wfh') kode[t] = 'W';
      else if (st === 'hadir' || st === 'telat' || st === 'setengah') kode[t] = 1;
      else if (st === 'cuti') kode[t] = /tahunan/i.test(cuti[k] ?? '') ? 'C' : 'C.K';
      else if (st === 'ket') kode[t] = jk === 'sakit' ? 'S' : jk === 'libur' ? '' : 'I';
      else if (st === 'mangkir') kode[t] = 'A';
    }
    hasil[u.id] = { kode, hariKerja };
  }
  return hasil;
}

/* hitungan kode: berapa hari sakit / izin / alpa dsb. */
export function hitungKode(kode: Record<string, string | number>) {
  const n = { hadir: 0, pd: 0, wfh: 0, sakit: 0, izin: 0, alpa: 0, cuti: 0, cutiLain: 0 };
  for (const v of Object.values(kode)) {
    if (v === 1) n.hadir++; else if (v === 'PD') n.pd++; else if (v === 'W') n.wfh++; else if (v === 'S') n.sakit++;
    else if (v === 'I') n.izin++; else if (v === 'A') n.alpa++; else if (v === 'C') n.cuti++; else if (v === 'C.K') n.cutiLain++;
  }
  return n;
}

/* Aturan potongan (menu Aturan & Kebijakan). Bawaan = arahan HRD Des 2026. */
export type AturanPotongan = { tutup: number; bebas: number; blok: number; denda: number; izin: number; alpa: number; sakit: number; batas: boolean };
export const POTONGAN_BAWAAN: AturanPotongan = { tutup: 26, bebas: 20, blok: 20, denda: 25000, izin: 100, alpa: 100, sakit: 50, batas: true };
export async function aturanPotongan(): Promise<AturanPotongan> {
  const n = async (k: string, d: number, min: number, max: number) => { const v = Number(await setg(k, '')); return (await setg(k, '')) !== '' && Number.isFinite(v) && v >= min && v <= max ? v : d; };
  return {
    tutup: await tanggalTutup(),
    bebas: await n('telat_bebas_menit', 20, 0, 600), blok: await n('telat_blok_menit', 20, 1, 600), denda: await n('telat_denda', 25000, 0, 100000000),
    izin: await n('potong_izin_persen', 100, 0, 100), alpa: await n('potong_alpa_persen', 100, 0, 100), sakit: await n('potong_sakit_persen', 50, 0, 100),
    batas: (await n('potong_batas_tkeh', 1, 0, 1)) === 1,
  };
}

/* Potongan ketidakhadiran: tunjangan kehadiran ÷ hari kerja per hari, dikali persentase per jenis (bawaan izin & alpa 100%, sakit 50%). */
export function potonganTidakHadir(tunjanganKehadiran: number, hariKerja: number, n: { sakit: number; izin: number; alpa: number }, a: AturanPotongan = POTONGAN_BAWAAN) {
  if (tunjanganKehadiran <= 0 || hariKerja <= 0) return { perHari: 0, total: 0 };
  const perHari = tunjanganKehadiran / hariKerja;
  return { perHari, total: Math.round(perHari * (n.sakit * a.sakit + n.izin * a.izin + n.alpa * a.alpa) / 100) };
}

/* Denda keterlambatan per hari: sampai `bebas` menit tanpa denda, lalu `denda` per `blok` menit berikutnya
   (bawaan: 20 menit bebas, Rp25.000 per 20 menit → 21–40 = 25 rb, 41–60 = 50 rb, dst). */
export const dendaTelat = (menit: number, a: AturanPotongan = POTONGAN_BAWAAN) => (menit <= a.bebas ? 0 : Math.ceil((menit - a.bebas) / a.blok) * a.denda);

/* menit terlambat per karyawan per tanggal (yang dihitung: belum diizinkan, tidak ditolak, bukan pola fleksibel) */
export async function menitTelat(dari: string, sampai: string, userIds?: number[]): Promise<Record<number, Record<string, number>>> {
  const hasil: Record<number, Record<string, number>> = {};
  const filter = userIds ? ` AND user_id IN (${userIds.map(Number).join(',') || '0'})` : '';
  for (const r of await q(`SELECT user_id, tanggal, menit_telat FROM absensi WHERE tanggal BETWEEN ? AND ? AND terlambat=1 AND telat_diizinkan=0
    AND approval<>'ditolak' AND in_time IS NOT NULL AND jam_mode<>'fleksibel'${filter}`, [dari, sampai])) (hasil[r.user_id] ??= {})[r.tanggal] = Number(r.menit_telat);
  return hasil;
}

/* Proyek (ala Notion): dibuat Supervisor / HC / Super Admin, to-do bawahannya diarahkan ke proyek tersebut.
   Aturan pilih: seseorang hanya bisa memilih proyek milik atasannya (berjenjang ke atas), proyek miliknya sendiri
   (bila ia pemimpin), atau proyek "untuk semua" buatan HC / Super Admin. Tanpa proyek = "Kerjaan Harian". */
import { q, q1, type Baris } from './db';
import { gagal } from './http';
import { atasanUntuk, inList, isAdminUp, type User } from './aturan';

export const NAMA_HARIAN = 'Kerjaan Harian';
export const STATUS_PROYEK = ['backlog', 'rencana', 'berjalan', 'ditunda', 'selesai', 'batal'] as const;
export const LABEL_STATUS_PROYEK: Record<string, string> = { backlog: 'Backlog', rencana: 'Perencanaan', berjalan: 'Berjalan', ditunda: 'Ditunda', selesai: 'Selesai', batal: 'Dibatalkan' };
export const PRIORITAS = ['', 'rendah', 'sedang', 'tinggi'] as const;
export const LABEL_PRIORITAS: Record<string, string> = { '': '', rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi' };
/* proyek yang masih bisa dipilih untuk to-do baru */
const AKTIF = "status NOT IN ('selesai','batal')";

/* yang boleh membuat & mengelola proyek: Supervisor, HC, Super Admin */
export const bolehKelolaProyek = (u: User) => u.role === 'atasan' || isAdminUp(u);

/* rantai atasan ke atas (atasan langsung, atasannya, dst.) */
export async function rantaiAtasan(u: User): Promise<number[]> {
  const hasil: number[] = [];
  let kini: Baris | null = u;
  for (let n = 0; n < 12 && kini?.atasan_id; n++) {
    const id: number = Number(kini.atasan_id);
    if (!id || id === u.id || hasil.includes(id)) break;
    hasil.push(id);
    kini = await q1('SELECT id, atasan_id FROM users WHERE id=?', [id]);
  }
  if (!hasil.length) { const a = await atasanUntuk(u); if (a) hasil.push(a.id); }   // tanpa atasan_id: Supervisor cabangnya
  return hasil;
}

/* syarat SQL proyek yang boleh dipilih oleh u (kolom tabel proyek, alias opsional) */
export async function sqlProyekPilihan(u: User, a = ''): Promise<string> {
  const pemilik = [...(await rantaiAtasan(u)), ...(bolehKelolaProyek(u) ? [u.id] : [])];
  return `(${a}untuk_semua=1${pemilik.length ? ` OR ${a}pemilik_id IN (${inList(pemilik)})` : ''})`;
}

/* seluruh pohon proyek (tabelnya kecil): jalur nama "Induk › Sub", tingkat, dan kunci urutan bertingkat */
export const PEMISAH = ' › ';
export const MAKS_TINGKAT = 5;
export type Simpul = { id: number; nama: string; ikon: string; induk: number | null; status: string; jalur: string; tingkat: number; urut: string; leluhur: number[] };
export async function pohonProyek(): Promise<Map<number, Simpul>> {
  const baris = await q('SELECT id, nama, ikon, induk_id, status FROM proyek');
  const per = new Map(baris.map((r) => [r.id as number, r]));
  const hasil = new Map<number, Simpul>();
  for (const r of baris) {
    const rantai: Baris[] = [r];
    let x = r;
    while (x.induk_id && per.has(x.induk_id) && rantai.length <= MAKS_TINGKAT + 1 && !rantai.some((y) => y.id === x.induk_id)) { x = per.get(x.induk_id)!; rantai.unshift(x); }
    hasil.set(r.id, { id: r.id, nama: r.nama, ikon: r.ikon, induk: r.induk_id && per.has(r.induk_id) ? r.induk_id : null, status: r.status,
      jalur: rantai.map((y) => y.nama).join(PEMISAH), tingkat: rantai.length - 1, urut: rantai.map((y) => String(y.nama).toLowerCase() + '#' + y.id).join('\u0001'),
      leluhur: rantai.slice(0, -1).map((y) => y.id as number) });
  }
  return hasil;
}

export async function proyekPilihan(u: User) {
  const pohon = await pohonProyek();
  return (await q(`SELECT id FROM proyek WHERE ${AKTIF} AND ${await sqlProyekPilihan(u)}`))
    .map((p) => pohon.get(p.id)!).filter(Boolean).sort((a, b) => a.urut.localeCompare(b.urut))
    .map((p) => ({ id: p.id, nama: p.nama, jalur: p.jalur, ikon: p.ikon, tingkat: p.tingkat }));
}

/* validasi proyek untuk to-do milik u; proyek lama yang sudah selesai tetap boleh dipertahankan saat mengubah catatan */
export async function cekProyek(u: User, id: number, lamaId?: number | null): Promise<number | null> {
  if (!id) return null;
  if (lamaId && id === lamaId) return id;
  const ok = await q1(`SELECT id FROM proyek WHERE id=? AND ${AKTIF} AND ${await sqlProyekPilihan(u)}`, [id]);
  if (!ok) gagal('Proyek ini tidak tersedia. Pilih proyek dari atasan Anda atau "Kerjaan Harian".');
  return id;
}

/* nama proyek (berupa jalur "Induk › Sub") untuk sekumpulan id */
export async function namaProyek(ids: (number | null | undefined)[]): Promise<Map<number, { nama: string; ikon: string }>> {
  const m = new Map<number, { nama: string; ikon: string }>();
  if (!ids.some(Boolean)) return m;
  const pohon = await pohonProyek();
  for (const id of new Set(ids)) { const p = id ? pohon.get(id) : undefined; if (p) m.set(p.id, { nama: p.jalur, ikon: p.ikon }); }
  return m;
}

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

export async function proyekPilihan(u: User) {
  return (await q(`SELECT id, nama, ikon FROM proyek WHERE ${AKTIF} AND ${await sqlProyekPilihan(u)} ORDER BY nama`))
    .map((p) => ({ id: p.id as number, nama: p.nama as string, ikon: p.ikon as string }));
}

/* validasi proyek untuk to-do milik u; proyek lama yang sudah selesai tetap boleh dipertahankan saat mengubah catatan */
export async function cekProyek(u: User, id: number, lamaId?: number | null): Promise<number | null> {
  if (!id) return null;
  if (lamaId && id === lamaId) return id;
  const ok = await q1(`SELECT id FROM proyek WHERE id=? AND ${AKTIF} AND ${await sqlProyekPilihan(u)}`, [id]);
  if (!ok) gagal('Proyek ini tidak tersedia. Pilih proyek dari atasan Anda atau "Kerjaan Harian".');
  return id;
}

/* nama proyek untuk sekumpulan id */
export async function namaProyek(ids: (number | null | undefined)[]): Promise<Map<number, { nama: string; ikon: string }>> {
  const unik = [...new Set(ids.filter((x): x is number => !!x))];
  const m = new Map<number, { nama: string; ikon: string }>();
  if (unik.length) for (const p of await q(`SELECT id, nama, ikon FROM proyek WHERE id IN (${inList(unik)})`)) m.set(p.id, { nama: p.nama, ikon: p.ikon });
  return m;
}

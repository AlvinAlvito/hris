/* Akun berakses terbatas (kolom users.akses), mis. akun GA = 'aset': hanya boleh memanggil aksi menu Aset, profil/PIN sendiri,
   tampilan, dan notifikasi. Dicek di satu pintu API (app/api/[aksi]) sebelum aksi dijalankan, jadi halaman lain tidak bisa
   dibuka walau alamatnya diketik langsung. Akun seperti ini memakai peran Super Admin agar tidak terhitung sebagai karyawan
   (absensi, payroll, makan siang, laporan), tetapi semua aksi di luar daftar ditolak di sini. */
import { gagal } from './http';
import { me } from './aturan';

const UMUM = ['login', 'logout', 'bootstrap', 'ganti_pin', 'kr_profil', 'kr_profil_saya', 'kr_avatar', 'br_tema_saya', 'br_info', 'br_manifest',
  'notif_daftar', 'notif_baca', 'notif_hapus_semua', 'push_kunci', 'push_langganan', 'push_lepas', 'push_status', 'inbox_ringkas'];
const IZIN: Record<string, (aksi: string) => boolean> = {
  aset: (a) => UMUM.includes(a) || a.startsWith('aset_') || (a.startsWith('asb_') && a !== 'asb_saya'),
};
export const MENU_AKSES: Record<string, string> = { aset: 'Aset' };

/* null = boleh lanjut; objek = jawaban pengganti (mis. ringkasan persetujuan kosong) */
export async function cekAkses(aksi: string, m: Record<string, unknown>): Promise<unknown> {
  const u = await me();
  if (!u || !u.akses) return null;
  const boleh = IZIN[String(u.akses)];
  if (!boleh || !boleh(aksi)) gagal(`Akun ini hanya untuk menu ${MENU_AKSES[String(u.akses)] ?? 'tertentu'}`, 403);
  if (aksi === 'inbox_ringkas') return { item: [], semua: [], total: 0 };
  if ((aksi === 'kr_profil' || aksi === 'kr_avatar') && m.id && Number(m.id) !== u.id) gagal('Anda tidak berwenang', 403);
  return null;
}

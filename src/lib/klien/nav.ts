import type { Me } from '@/components/Aplikasi';

export interface ItemNav {
  k: string; href: string; t: string; ic: string; g: string; cnt?: 'total' | 'rekomendasi';
  s: (m: Me) => boolean;
  siap: boolean;   // halaman sudah tersedia di versi Next.js
}
const adm = (m: Me) => m.role === 'admin' || m.role === 'direktur';
const bukanDir = (m: Me) => m.role !== 'direktur';
/* yang memutus persetujuan: HC, Super Admin, dan Supervisor (untuk timnya) */
const penyetuju = (m: Me) => adm(m) || m.role === 'atasan';

export const NAV: ItemNav[] = [
  { k: 'beranda', href: '/beranda', t: 'Beranda', ic: 'house', g: 'Saya', s: bukanDir, siap: true },
  { k: 'ajuan', href: '/pengajuan', t: 'Pengajuan', ic: 'send', g: 'Saya', s: bukanDir, siap: true },
  { k: 'slip', href: '/slip', t: 'Slip Gaji', ic: 'banknote', g: 'Saya', s: bukanDir, siap: true },
  { k: 'riwayat', href: '/riwayat', t: 'Riwayat Absen', ic: 'history', g: 'Saya', s: bukanDir, siap: true },
  { k: 'kerjaku', href: '/pekerjaan', t: 'Pekerjaan Saya', ic: 'list-checks', g: 'Saya', s: bukanDir, siap: true },
  { k: 'proyekku', href: '/proyek', t: 'Proyek & Tugas', ic: 'kanban', g: 'Saya', s: (m) => bukanDir(m) && !penyetuju(m), siap: true },
  { k: 'kpiku', href: '/kpi', t: 'KPI Saya', ic: 'target', g: 'Saya', s: bukanDir, siap: true },
  { k: 'asetku', href: '/aset-saya', t: 'Aset Saya', ic: 'briefcase', g: 'Saya', s: bukanDir, siap: true },
  { k: 'dana', href: '/dana', t: 'Pengajuan Dana', ic: 'hand-coins', g: 'Saya', s: () => true, siap: true },
  { k: 'refund', href: '/refund', t: 'Pengajuan Refund', ic: 'undo-2', g: 'Saya', s: () => true, siap: true },
  { k: 'cashback', href: '/cashback', t: 'Pengajuan Cashback', ic: 'banknote', g: 'Saya', s: () => true, siap: true },
  { k: 'dash', href: '/dashboard', t: 'Dashboard', ic: 'layout-dashboard', g: 'Kelola', s: adm, siap: true },
  { k: 'ai', href: '/asisten', t: 'AI Asisten', ic: 'sparkles', g: 'Kelola', s: adm, siap: true },
  { k: 'makan', href: '/makan-siang', t: 'Rekap Makan Siang', ic: 'utensils', g: 'Kelola', s: (m) => m.role === 'direktur', siap: true },
  { k: 'inbox', href: '/persetujuan', t: 'Persetujuan', ic: 'inbox', g: 'Kelola', s: penyetuju, cnt: 'total', siap: true },
  { k: 'abs', href: '/absensi', t: 'Rekap Absensi', ic: 'fingerprint', g: 'Waktu Kerja', s: penyetuju, siap: true },
  { k: 'cut', href: '/cuti', t: 'Cuti', ic: 'plane', g: 'Waktu Kerja', s: penyetuju, siap: true },
  { k: 'kpi', href: '/kelola-kpi', t: 'KPI Karyawan', ic: 'target', g: 'Kinerja', s: penyetuju, siap: true },
  { k: 'proyek', href: '/proyek', t: 'Proyek & Tugas', ic: 'kanban', g: 'Kinerja', s: penyetuju, siap: true },
  { k: 'beban', href: '/beban-kerja', t: 'Beban Kerja', ic: 'chart-pie', g: 'Kinerja', s: penyetuju, siap: true },
  { k: 'kar', href: '/karyawan', t: 'Karyawan', ic: 'users', g: 'SDM', s: adm, siap: true },
  { k: 'org', href: '/organisasi', t: 'Struktur Organisasi', ic: 'network', g: 'SDM', s: adm, siap: true },
  { k: 'rek', href: '/kelola-rekrutmen', t: 'Rekrutmen', ic: 'user-plus', g: 'SDM', s: adm, siap: true },
  { k: 'soal', href: '/bank-soal', t: 'Bank Soal Tes', ic: 'clipboard-list', g: 'SDM', s: penyetuju, siap: true },
  { k: 'cab', href: '/lokasi', t: 'Lokasi Kerja', ic: 'map-pin', g: 'SDM', s: adm, siap: true },
  { k: 'aset', href: '/aset', t: 'Aset', ic: 'car', g: 'SDM', s: adm, siap: true },
  { k: 'lapabs', href: '/laporan/absensi', t: 'Laporan Absensi', ic: 'file-spreadsheet', g: 'Laporan', s: adm, siap: true },
  { k: 'lapcuti', href: '/laporan/cuti', t: 'Laporan Cuti', ic: 'list-checks', g: 'Laporan', s: penyetuju, siap: true },
  { k: 'laplembur', href: '/laporan/lembur', t: 'Laporan Lembur', ic: 'clock', g: 'Laporan', s: penyetuju, siap: true },
  { k: 'lapdinas', href: '/laporan/dinas', t: 'Laporan Dinas Luar Kota', ic: 'map-pin', g: 'Laporan', s: penyetuju, siap: true },
  { k: 'pay', href: '/payroll', t: 'Payroll', ic: 'calculator', g: 'Keuangan', s: adm, siap: true },
  { k: 'slipup', href: '/unggah-slip', t: 'Unggah Slip Gaji', ic: 'upload', g: 'Keuangan', s: adm, siap: true },
  { k: 'bpjs', href: '/bpjs', t: 'BPJS', ic: 'shield-check', g: 'Keuangan', s: adm, siap: true },
  { k: 'orgk', href: '/organisasi', t: 'Struktur Organisasi', ic: 'network', g: 'Informasi', s: (m) => !adm(m), siap: true },
  { k: 'kantor', href: '/kantor-ai', t: 'Kantor AI', ic: 'building-2', g: 'Informasi', s: () => true, siap: true },
  { k: 'info', href: '/informasi', t: 'Pengumuman & Libur', ic: 'megaphone', g: 'Informasi', s: () => true, siap: true },
  { k: 'aturan', href: '/aturan', t: 'Aturan & Kebijakan', ic: 'scale', g: 'Sistem', s: adm, siap: true },
  { k: 'set', href: '/pengaturan', t: 'Pengaturan', ic: 'settings', g: 'Sistem', s: adm, siap: true },
  { k: 'backup', href: '/backup', t: 'Backup Spreadsheet', ic: 'shield-check', g: 'Sistem', s: adm, siap: true },
  { k: 'profil', href: '/profil', t: 'Profil Saya', ic: 'user', g: 'Akun', s: () => true, siap: true },
];

/* akun berakses terbatas (mis. akun GA: akses 'aset') hanya melihat menu aksesnya + Profil Saya */
const MENU_AKSES: Record<string, string[]> = { aset: ['aset', 'profil'] };
export const navTerlihat = (m: Me) => (m.akses ? NAV.filter((n) => n.siap && (MENU_AKSES[m.akses] ?? ['profil']).includes(n.k)) : NAV.filter((n) => n.siap && n.s(m)));
export const berandaAwal = (m: Me) => (m.akses === 'aset' ? '/aset' : m.role === 'direktur' ? (NAV.find((n) => n.k === 'dash')?.siap ? '/dashboard' : '/profil') : '/beranda');

/* menu bawah (HP): dua kiri, satu tombol bulat di tengah, satu kanan, lalu "Menu" */
export function urutanBawah(m: Me) {
  const vis = navTerlihat(m).map((n) => n.k);
  const tengah = vis.includes('dash') ? 'dash' : vis.includes('beranda') ? 'beranda' : vis[0] ?? 'profil';
  const lain = ['beranda', 'inbox', 'ajuan', 'riwayat', 'slip', 'abs', 'kar', 'pay', 'info', 'profil'].filter((k) => k !== tengah && vis.includes(k)).slice(0, 3);
  return { tengah, urut: [...lain.slice(0, 2), tengah, ...lain.slice(2)].map((k) => NAV.find((n) => n.k === k)!) };
}

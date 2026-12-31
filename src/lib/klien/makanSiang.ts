/* Rekap Makan Siang: data gambar (JPG) daftar penerima, dipakai untuk unduh dan sebagai lampiran Pengajuan Dana ke Finance. */
import type { OpsiGambarTabel } from './gambarTabel';
import { tglIndo } from './format';

export type BarisMakan = { userId: number; nama: string; nik: string; dept: string; jabatan: string; masuk: string; pulang: string; otomatis: boolean; dapat: boolean; alasan: string;
  koreksi: { aksi: string; alasan: string; oleh: string; waktu: string } | null };
export type KaryawanPilih = { id: number; nama: string; dept: string; nonaktif?: boolean; status?: { t: string; w: string }[] };
export type DataMakan = { tanggal: string; batas: string; baris: BarisMakan[]; karyawan: KaryawanPilih[];
  kecuali: { id: number; nama: string; dept: string; mulai: string }[];
  stat: { dapat: number; otomatis: number; tambah: number; hapus: number; tidak: number } };

export function opsiGambarMakan(d: DataMakan): OpsiGambarTabel {
  const dapat = d.baris.filter((b) => b.dapat);
  return {
    judul: 'Rekap Makan Siang', subjudul: `${tglIndo(d.tanggal)} · ${dapat.length} porsi`,
    kolom: [{ judul: 'No', lebar: 56, rata: 'tengah' }, { judul: 'Nama Karyawan', lebar: 300 }, { judul: 'Divisi', lebar: 200 }, { judul: 'Masuk', lebar: 100, rata: 'tengah' }, { judul: 'Keterangan', lebar: 320 }],
    baris: dapat.map((b, n) => [String(n + 1), b.nama, b.dept || '—', b.masuk || '—',
      b.koreksi?.aksi === 'tambah' ? 'Ditambah manual' + (b.koreksi.alasan ? ` (${b.koreksi.alasan})` : '') : `Masuk kantor sebelum ${d.batas}`]),
    namaFile: `rekap-makan-siang-${d.tanggal}`,
  };
}

/* Foto aset & kode publik (QR) untuk kendaraan dan aset barang.
   - Foto disimpan di uploads/aset/<24 hex>.jpg (maks. 1280 px) dan bisa dibuka tanpa login, karena tampil di halaman publik aset.
   - Kode acak 10 karakter per aset: tautan publik /a/<kode> dicetak sebagai QR dan ditempel di perangkat.
     Kode dibuat otomatis saat daftar aset dibuka dan tidak berubah (QR yang sudah tertempel tetap berlaku). */
import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { exec, q, q1 } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { isAdminUp, logAksi, need } from '@/lib/aturan';
import { dataUrlKeBuffer, folderPenyimpanan } from '@/lib/berkas';
import type { KumpulanAksi } from '../daftar';

const TABEL = { kendaraan: 'aset_kendaraan', barang: 'aset_barang' } as const;
type JenisAset = keyof typeof TABEL;
const HURUF = 'abcdefghjkmnpqrstuvwxyz23456789';   // tanpa huruf / angka yang mirip (0 o 1 l i)
export const urlFotoAset = (f: unknown) => (f && /^[a-f0-9]{24}\.jpg$/.test(String(f)) ? '/uploads/aset/' + f : '');
const folder = () => path.join(folderPenyimpanan('uploads'), 'aset');

function kodeAcak(n = 10) {
  const b = randomBytes(n);
  return [...b].map((x) => HURUF[x % HURUF.length]).join('');
}
/* isi kode yang masih kosong (aset lama / baru); unik di kedua tabel */
export async function isiKodeAset(): Promise<void> {
  for (const t of Object.values(TABEL)) {
    const kosong = await q(`SELECT id FROM ${t} WHERE kode IS NULL OR kode=''`);
    for (const r of kosong) {
      for (let coba = 0; coba < 5; coba++) {
        const k = kodeAcak();
        const ada = (await q1('SELECT 1 x FROM aset_kendaraan WHERE kode=? UNION SELECT 1 FROM aset_barang WHERE kode=?', [k, k]));
        if (ada) continue;
        await exec(`UPDATE ${t} SET kode=? WHERE id=? AND (kode IS NULL OR kode='')`, [k, r.id]);
        break;
      }
    }
  }
}
function jenisSah(m: Record<string, unknown>): JenisAset {
  const j = s(m, 'jenis');
  return j === 'kendaraan' || j === 'barang' ? j : gagal('Jenis aset tidak sah');
}
async function ambil(jenis: JenisAset, id: number) {
  const r = await q1(`SELECT * FROM ${TABEL[jenis]} WHERE id=?`, [id]);
  if (!r || (jenis === 'kendaraan' && r.aktif !== 1)) gagal('Aset tidak ditemukan', 404);
  return r;
}
/* GA / HC / Super Admin: semua aset. Karyawan: hanya foto aset barang yang sedang ia pegang (dari menu Aset Saya). */
async function asetBolehFoto(m: Record<string, unknown>) {
  const u = await need();
  const jenis = jenisSah(m), r = await ambil(jenis, i(m, 'id'));
  if (!isAdminUp(u) && !(jenis === 'barang' && r.user_id === u.id && r.status === 'dipegang')) gagal('Anda tidak berwenang', 403);
  return { u, jenis, r };
}
const namaAset = (jenis: JenisAset, r: Record<string, any>) => (jenis === 'kendaraan' ? `${r.plat} ${r.brand} ${r.merk}` : `${r.jenis} ${r.tipe}`).trim();

export const aksiAsetFoto: KumpulanAksi = {
  async aset_foto(m) {
    const { u, jenis, r } = await asetBolehFoto(m);
    const { buf } = dataUrlKeBuffer(s(m, 'gambar'), /^image\/(png|jpe?g|webp)$/);
    if (buf.length > 12 * 1024 * 1024) gagal('Foto terlalu besar (maks. 12 MB)');
    let hasil: Buffer;
    try { hasil = await sharp(buf).rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer(); }
    catch { gagal('Berkas bukan gambar yang sah'); }
    await mkdir(folder(), { recursive: true });
    const nama = randomBytes(12).toString('hex') + '.jpg';
    await writeFile(path.join(folder(), nama), hasil);
    if (urlFotoAset(r.foto)) await unlink(path.join(folder(), r.foto)).catch(() => {});
    await exec(`UPDATE ${TABEL[jenis]} SET foto=? WHERE id=?`, [nama, r.id]);
    await logAksi(u.id, 'foto_aset', `${jenis} #${r.id} ${namaAset(jenis, r)}`.slice(0, 255));
    return { pesan: 'Foto aset disimpan', foto: urlFotoAset(nama) };
  },
  async aset_foto_hapus(m) {
    const { u, jenis, r } = await asetBolehFoto(m);
    if (urlFotoAset(r.foto)) await unlink(path.join(folder(), r.foto)).catch(() => {});
    await exec(`UPDATE ${TABEL[jenis]} SET foto='' WHERE id=?`, [r.id]);
    await logAksi(u.id, 'hapus_foto_aset', `${jenis} #${r.id} ${namaAset(jenis, r)}`.slice(0, 255));
    return { pesan: 'Foto aset dihapus' };
  },
};

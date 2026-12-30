/* Slip gaji berupa berkas (PDF / foto) yang dibuat Finance di luar sistem payroll.
   HC / Super Admin mengunggah satu berkas per karyawan per periode (YYYY-MM); karyawan melihat & mengunduhnya di menu Slip Gaji.
   Disimpan di tabel 'berkas' (kategori 'slip', jenis = periode) sehingga ikut aturan unduh privat yang sama (pemilik + HC). */
import { exec, q, q1 } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { logAksi, need } from '@/lib/aturan';
import { berkasRow, hapusBerkasFisik, simpanBerkas } from '@/lib/berkasPrivat';
import { beriTahu } from '@/lib/notifikasi';
import type { KumpulanAksi } from '../daftar';

const POLA_PERIODE = /^\d{4}-(0[1-9]|1[0-2])$/;
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const periodeTeks = (p: string) => `${BULAN[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
function periode(m: Parameters<typeof s>[0]) {
  const p = s(m, 'periode');
  if (!POLA_PERIODE.test(p)) gagal('Periode tidak sah (format YYYY-MM)');
  return p;
}

export const aksiSlipBerkas: KumpulanAksi = {
  /* HC: daftar karyawan aktif + berkas slip mereka pada satu periode */
  async slipb_periode(m) {
    await need(['admin']);
    const p = periode(m);
    const ada = new Map((await q("SELECT * FROM berkas WHERE kategori='slip' AND jenis=?", [p])).map((b) => [b.user_id as number, berkasRow(b)]));
    // karyawan aktif + yang sudah punya slip di periode ini (mis. sudah keluar)
    const karyawan = (await q(`SELECT id, nik, nama, dept, aktif FROM users WHERE role<>'direktur' OR dept='Direksi' ORDER BY nama`))
      .filter((u) => u.aktif === 1 || ada.has(u.id as number))
      .map((u) => ({ id: u.id, nik: u.nik, nama: u.nama, dept: u.dept ?? '', aktif: u.aktif === 1, slip: ada.get(u.id as number) ?? null }));
    return { periode: p, karyawan };
  },
  /* HC: unggah / ganti slip seseorang untuk satu periode */
  async slipb_unggah(m) {
    const u = await need(['admin']);
    const p = periode(m), uid = i(m, 'userId'), nama = s(m, 'nama').slice(0, 180);
    const k = await q1('SELECT id, nama FROM users WHERE id=?', [uid]);
    if (!k) gagal('Karyawan tidak ditemukan', 404);
    const lama = await q('SELECT * FROM berkas WHERE kategori=\'slip\' AND jenis=? AND user_id=?', [p, uid]);
    const id = await simpanBerkas(s(m, 'berkas'), uid, 'slip', null, p, nama || `slip-gaji-${p}.pdf`, u.id);
    for (const b of lama) { await exec('DELETE FROM berkas WHERE id=?', [b.id]); await hapusBerkasFisik(b); }
    await logAksi(u.id, lama.length ? 'slip_berkas_ganti' : 'slip_berkas_unggah', `${k.nama} · ${p}`);
    if (!lama.length && m.beriTahu !== 0)
      await beriTahu([uid], { jenis: 'payroll', tautan: '/slip', kunci: `slipb:${p}`, judul: `Slip gaji ${periodeTeks(p)} sudah tersedia`, isi: 'Buka menu Slip Gaji untuk melihat dan mengunduhnya.' });
    return { id, pesan: lama.length ? `Slip ${k.nama} diganti` : `Slip ${k.nama} terunggah` };
  },
  async slipb_hapus(m) {
    const u = await need(['admin']);
    const b = await q1("SELECT b.*, u.nama unama FROM berkas b JOIN users u ON u.id=b.user_id WHERE b.id=? AND b.kategori='slip'", [i(m, 'id')]);
    if (!b) gagal('Slip tidak ditemukan', 404);
    await exec('DELETE FROM berkas WHERE id=?', [b.id]);
    await hapusBerkasFisik(b);
    await logAksi(u.id, 'slip_berkas_hapus', `${b.unama} · ${b.jenis}`);
    return { pesan: `Slip ${b.unama} ${periodeTeks(String(b.jenis))} dihapus` };
  },
  /* karyawan: berkas slip miliknya sendiri (terbaru dulu), bisa disaring per tahun / bulan */
  async slipb_saya(m) {
    const u = await need();
    const th = s(m, 'tahun'), bl = s(m, 'bulan');
    let where = "user_id=? AND kategori='slip'";
    const args: (string | number)[] = [u.id];
    if (/^\d{4}$/.test(th)) { where += ' AND jenis LIKE ?'; args.push(th + '-%'); }
    if (/^(0[1-9]|1[0-2])$/.test(bl)) { where += ' AND jenis LIKE ?'; args.push('%-' + bl); }
    return (await q(`SELECT * FROM berkas WHERE ${where} ORDER BY jenis DESC, id DESC`, args)).map((b) => ({ ...berkasRow(b), periode: b.jenis }));
  },
};

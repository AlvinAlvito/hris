/* Rekap makan siang (khusus Super Admin).
   Aturan otomatis: karyawan yang absen masuk di kantor paling lambat pukul 10:00 mendapat makan siang,
   kecuali bekerja dari rumah / dinas luar kota, atau punya pengajuan pulang lebih awal pada hari itu (yang tidak ditolak / dibatalkan).
   Super Admin bisa menambah atau menghapus orang secara manual; koreksi disimpan per tanggal & tercatat di log aktivitas. */
import { exec, q, q1 } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { logAksi, need } from '@/lib/aturan';
import { tglWIB } from '@/lib/waktu';
import { statusHarian } from '@/lib/statusHarian';
import { cutiKetPada, izinHadirPada } from './dashboard';
import { setg, setSetting } from '@/lib/pengaturan';
import type { KumpulanAksi } from '../daftar';

const BATAS_MASUK = '10:00:00';
const POLA_TGL = /^\d{4}-\d{2}-\d{2}$/;
const jm = (v: unknown) => (v ? String(v).slice(0, 5) : '');
/* karyawan yang dikeluarkan tetap dari makan siang (mis. karyawan aktif luar kota) sejak tanggal tertentu:
   setting 'makan_siang_kecuali' = [{ id, mulai }]; rekap tanggal sebelum 'mulai' tidak berubah. Tetap bisa ditambah manual per hari. */
async function daftarKecuali(): Promise<Map<number, string>> {
  try {
    const v = JSON.parse(await setg('makan_siang_kecuali', '[]'));
    return new Map((Array.isArray(v) ? v : []).filter((x) => Number(x?.id) > 0 && POLA_TGL.test(String(x?.mulai))).map((x) => [Number(x.id), String(x.mulai)]));
  } catch { return new Map(); }
}

/* status karyawan pada tanggal itu untuk daftar "Tambah orang": label singkat + warna badge (cuti, izin, izin terlambat, WFH, dll.) */
type Label = { t: string; w: string };
async function statusPilih(t: string, users: Record<string, unknown>[]): Promise<Map<number, Label[]>> {
  const hariIni = tglWIB(), hasil = new Map<number, Label[]>();
  const aktif = users.filter((u) => u.aktif === 1 || (u.tgl_keluar && String(u.tgl_keluar) >= t));
  const peta = t <= hariIni ? await statusHarian(aktif as never, t, t) : null;
  const { ket, cuti } = await cutiKetPada(t);
  const izin = await izinHadirPada(t);
  const abs = new Map((await q('SELECT user_id, in_time, kerja_dari, terlambat, telat_diizinkan FROM absensi WHERE tanggal=? AND in_time IS NOT NULL ORDER BY in_time DESC', [t]))
    .map((r) => [r.user_id as number, r]));
  for (const u of aktif) {
    const id = u.id as number, l: Label[] = [], st = peta?.[id]?.[t] ?? '', a = abs.get(id), iz = izin.get(id) ?? '';
    const j = cuti.get(id) ?? '';
    if (cuti.has(id)) l.push({ t: /^cuti/i.test(j) ? j : j ? `Cuti ${j}` : 'Cuti', w: 'b-amber' });
    else if (ket.has(id) && !iz) l.push({ t: ket.get(id)!, w: 'b-amber' });
    if (iz) for (const x of iz.split(' + ')) l.push({ t: x, w: 'b-blue' });
    if (a?.kerja_dari === 'wfh' && !/wfh/i.test(iz)) l.push({ t: 'WFH', w: 'b-blue' });
    if (a?.kerja_dari === 'dlk' && !/dinas/i.test(l.map((x) => x.t).join())) l.push({ t: 'Dinas luar kota', w: 'b-blue' });
    if (a && a.terlambat === 1 && a.telat_diizinkan !== 1 && !/terlambat/i.test(iz)) l.push({ t: `Terlambat (masuk ${jm(a.in_time)})`, w: 'b-red' });
    else if (a && String(a.in_time) > BATAS_MASUK && !l.length) l.push({ t: `Masuk ${jm(a.in_time)}`, w: 'b-gray' });
    if (!l.length) {
      if (st === 'libur') l.push({ t: 'Libur', w: 'b-gray' });
      else if (st === 'mangkir') l.push({ t: 'Tidak hadir', w: 'b-red' });
      else if (st === 'belum') l.push({ t: 'Belum absen', w: 'b-gray' });
    }
    const unik = l.filter((x, n) => l.findIndex((y) => y.t.toLowerCase() === x.t.toLowerCase()) === n);
    if (unik.length) hasil.set(id, unik);
  }
  return hasil;
}

async function superAdmin() {
  const u = await need();
  if (u.role !== 'direktur') gagal('Menu ini khusus Super Admin', 403);
  return u;
}
function tanggal(m: Parameters<typeof s>[0]) {
  const t = s(m, 'tanggal') || tglWIB();
  if (!POLA_TGL.test(t)) gagal('Tanggal tidak sah');
  return t;
}

type Baris = { userId: number; nama: string; nik: string; dept: string; jabatan: string; masuk: string; pulang: string;
  otomatis: boolean; dapat: boolean; alasan: string; koreksi: { aksi: string; alasan: string; oleh: string; waktu: string } | null };

async function hitungHari(t: string): Promise<Baris[]> {
  const abs = await q(`SELECT a.user_id, a.in_time, a.out_time, a.kerja_dari, a.izin_sesi, u.nama, u.nik, u.dept, u.jabatan
    FROM absensi a JOIN users u ON u.id=a.user_id WHERE a.tanggal=? AND a.in_time IS NOT NULL ORDER BY a.in_time`, [t]);
  const awal = new Map<number, string>();
  for (const r of await q(`SELECT user_id, jam_mulai FROM pengajuan WHERE tanggal=? AND jenis='pulang_awal' AND status NOT LIKE 'Ditolak%' AND status<>'Dibatalkan'`, [t]))
    awal.set(r.user_id as number, jm(r.jam_mulai));
  const kor = new Map((await q('SELECT * FROM makan_siang_koreksi WHERE tanggal=?', [t])).map((k) => [k.user_id as number, k]));
  const kecuali = new Set([...(await daftarKecuali())].filter(([, mulai]) => mulai <= t).map(([id]) => id));
  const hasil = new Map<number, Baris>();
  for (const a of abs) {
    const id = a.user_id as number;
    if (hasil.has(id)) { const b = hasil.get(id)!; if (a.out_time) b.pulang = jm(a.out_time); continue; }   // ambil absen masuk paling awal
    const kd = String(a.kerja_dari ?? ''), masuk = String(a.in_time);
    let alasan = '';
    if (kecuali.has(id)) alasan = 'Dikecualikan tetap dari makan siang';
    else if (kd === 'wfh') alasan = 'Bekerja dari rumah (WFH)';
    else if (kd === 'dlk') alasan = 'Dinas luar kota';
    else if (masuk > BATAS_MASUK) alasan = `Masuk ${jm(masuk)}, lewat pukul 10:00`;
    else if (awal.has(id) || a.izin_sesi === 'awal') alasan = 'Mengajukan pulang lebih awal' + (awal.get(id) ? ` (${awal.get(id)})` : '');
    hasil.set(id, { userId: id, nama: a.nama, nik: a.nik, dept: a.dept ?? '', jabatan: a.jabatan ?? '', masuk: jm(masuk), pulang: jm(a.out_time),
      otomatis: !alasan, dapat: !alasan, alasan: alasan || 'Masuk kantor sebelum batas 10:00', koreksi: null });
  }
  // koreksi manual: bisa juga untuk karyawan yang tidak absen hari itu
  const tanpaAbsen = [...kor.keys()].filter((id) => !hasil.has(id));
  if (tanpaAbsen.length) for (const u of await q(`SELECT id, nama, nik, dept, jabatan FROM users WHERE id IN (${tanpaAbsen.map(() => '?').join(',')})`, tanpaAbsen))
    hasil.set(u.id as number, { userId: u.id as number, nama: u.nama, nik: u.nik, dept: u.dept ?? '', jabatan: u.jabatan ?? '', masuk: '', pulang: '',
      otomatis: false, dapat: false, alasan: 'Tidak absen masuk', koreksi: null });
  for (const [id, k] of kor) {
    const b = hasil.get(id)!;
    b.koreksi = { aksi: k.aksi, alasan: k.alasan, oleh: k.oleh_nama, waktu: String(k.created_at ?? '') };
    b.dapat = k.aksi === 'tambah';
  }
  return [...hasil.values()].sort((a, b) => Number(b.dapat) - Number(a.dapat) || (a.masuk || '99').localeCompare(b.masuk || '99') || a.nama.localeCompare(b.nama, 'id'));
}

export const aksiMakanSiang: KumpulanAksi = {
  async makan_hari(m) {
    await superAdmin();
    const t = tanggal(m);
    const baris = await hitungHari(t);
    const dapat = new Set(baris.filter((b) => b.dapat).map((b) => b.userId));
    // karyawan nonaktif (sudah keluar) tetap bisa ditambahkan; akun Super Admin hanya yang berdivisi Direksi (bukan akun HR / sistem)
    const semua = (await q("SELECT * FROM users WHERE (role<>'direktur' OR dept='Direksi') ORDER BY aktif DESC, nama")).filter((u) => !dapat.has(u.id as number));
    const label = await statusPilih(t, semua);
    const karyawan = semua.map((u) => ({ id: u.id, nama: u.nama, dept: u.dept ?? '', nonaktif: u.aktif !== 1, status: label.get(u.id as number) ?? [] }));
    const mk = await daftarKecuali(), idK = [...mk.keys()];
    const kecuali = idK.length ? (await q(`SELECT id, nama, dept FROM users WHERE id IN (${idK.map(() => '?').join(',')}) ORDER BY nama`, idK))
      .map((u) => ({ id: u.id, nama: u.nama, dept: u.dept ?? '', mulai: mk.get(u.id as number) ?? '' })) : [];
    return { tanggal: t, batas: BATAS_MASUK.slice(0, 5), baris, karyawan, kecuali,
      stat: { dapat: dapat.size, otomatis: baris.filter((b) => b.dapat && b.otomatis && !b.koreksi).length,
        tambah: baris.filter((b) => b.koreksi?.aksi === 'tambah').length, hapus: baris.filter((b) => b.koreksi?.aksi === 'hapus').length,
        tidak: baris.filter((b) => !b.dapat).length } };
  },

  /* aksi: 'tambah' = beri makan siang, 'hapus' = tidak diberi; koreksi yang sama dengan hasil otomatis dihapus agar data tetap bersih */
  async makan_koreksi(m) {
    const u = await superAdmin();
    const t = tanggal(m), uid = i(m, 'userId'), aksi = s(m, 'aksi'), alasan = s(m, 'alasan').slice(0, 255);
    if (!['tambah', 'hapus'].includes(aksi)) gagal('Aksi tidak sah');
    const k = await q1('SELECT id, nama FROM users WHERE id=?', [uid]);
    if (!k) gagal('Karyawan tidak ditemukan', 404);
    const sekarang = (await hitungHari(t)).find((b) => b.userId === uid);
    const otomatis = !!sekarang?.otomatis;
    if ((aksi === 'tambah') === otomatis) await exec('DELETE FROM makan_siang_koreksi WHERE tanggal=? AND user_id=?', [t, uid]);
    else await exec(`INSERT INTO makan_siang_koreksi (tanggal,user_id,aksi,alasan,oleh,oleh_nama) VALUES (?,?,?,?,?,?)
      ON DUPLICATE KEY UPDATE aksi=VALUES(aksi), alasan=VALUES(alasan), oleh=VALUES(oleh), oleh_nama=VALUES(oleh_nama), created_at=CURRENT_TIMESTAMP`, [t, uid, aksi, alasan, u.id, u.nama]);
    await logAksi(u.id, 'makan_siang_' + aksi, `${k.nama} · ${t}${alasan ? ' · ' + alasan : ''}`);
    return { pesan: aksi === 'tambah' ? `${k.nama} ditambahkan ke daftar makan siang` : `${k.nama} dihapus dari daftar makan siang` };
  },

  /* keluarkan / kembalikan seseorang dari makan siang secara tetap (berlaku semua tanggal sejak sekarang dan seterusnya) */
  async makan_kecuali(m) {
    const u = await superAdmin();
    const uid = i(m, 'userId'), keluar = i(m, 'keluar', 1) === 1, alasan = s(m, 'alasan').slice(0, 255);
    const k = await q1('SELECT id, nama FROM users WHERE id=?', [uid]);
    if (!k) gagal('Karyawan tidak ditemukan', 404);
    const ada = await daftarKecuali(), mulai = tanggal(m);
    if (keluar) ada.set(uid, mulai); else ada.delete(uid);
    await setSetting('makan_siang_kecuali', JSON.stringify([...ada].map(([id, mul]) => ({ id, mulai: mul }))));
    // koreksi "hapus" per tanggal untuk orang ini tidak diperlukan lagi
    if (keluar) await exec("DELETE FROM makan_siang_koreksi WHERE user_id=? AND aksi='hapus' AND tanggal>=?", [uid, mulai]);
    await logAksi(u.id, keluar ? 'makan_siang_kecualikan' : 'makan_siang_kembalikan', `${k.nama}${alasan ? ' · ' + alasan : ''}`);
    return { pesan: keluar ? `${k.nama} dikeluarkan tetap dari daftar makan siang` : `${k.nama} kembali mengikuti aturan makan siang` };
  },
  /* kembalikan ke hasil aturan otomatis */
  async makan_reset(m) {
    const u = await superAdmin();
    const t = tanggal(m), uid = i(m, 'userId');
    const k = await q1('SELECT nama FROM users WHERE id=?', [uid]);
    await exec('DELETE FROM makan_siang_koreksi WHERE tanggal=? AND user_id=?', [t, uid]);
    await logAksi(u.id, 'makan_siang_reset', `${k?.nama ?? uid} · ${t}`);
    return { pesan: 'Dikembalikan ke aturan otomatis' };
  },
};

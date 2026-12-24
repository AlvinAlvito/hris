/* Kantor AI: peta kantor virtual 3D yang datanya diambil langsung dari HRIS (status kehadiran hari ini).
   Semua karyawan yang login boleh melihat; alasan ketidakhadiran hanya berupa kategori (cuti / sakit / izin / DLK / WFH / libur),
   tanpa keterangan rinci. Tampilan karakter bisa diubah pemiliknya sendiri, atau oleh HC / Super Admin. */
import { exec, q, q1, type Baris } from '@/lib/db';
import { gagal, i } from '@/lib/http';
import { idBawahan, inList, isAdminUp, isAtasanRole, logAksi, need } from '@/lib/aturan';
import { periode, ringkasBeban } from '@/lib/logKerja';
import { statusHarian } from '@/lib/statusHarian';
import { jamWIB, tglWIB } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';

const POLA_LEADER = /\b(leader|lead|manager|manajer|kepala|head|direktur|director|koordinator|coordinator|supervisor|spv|ketua|ceo|coo|cfo|cto)\b/i;
const KUNCI_AVATAR = ['kulit', 'rambut', 'warnaRambut', 'baju', 'celana', 'aksesori', 'tinggi'] as const;

/* rapikan isian avatar: hanya kunci & nilai yang dikenal agar aman ditampilkan */
function rapikanAvatar(v: unknown): Record<string, string | number> {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, o: Record<string, string | number> = {};
  for (const k of KUNCI_AVATAR) {
    const n = x[k];
    if (k === 'tinggi') { const t = Number(n); if (Number.isFinite(t)) o[k] = Math.min(1.12, Math.max(0.9, t)); continue; }
    if (typeof n !== 'string') continue;
    if (/^(kulit|warnaRambut|baju|celana)$/.test(k)) { if (/^#[0-9a-f]{6}$/i.test(n)) o[k] = n.toLowerCase(); }
    else if (/^[a-z_]{1,20}$/.test(n)) o[k] = n;
  }
  return o;
}

/* beban kerja minggu berjalan (rumus sama dengan menu Beban Kerja) → ekspresi karakter.
   Disimpan sementara 3 menit agar peta yang dibuka banyak orang tidak menghitung ulang terus-menerus. */
let simpanBeban: { kunci: string; waktu: number; data: Map<number, { status: string; util: number | null }> } | null = null;
async function bebanMingguIni(ids: number[]) {
  const p = periode('minggu', tglWIB()), kunci = p.dari + ':' + ids.join(',');
  if (simpanBeban && simpanBeban.kunci === kunci && Date.now() - simpanBeban.waktu < 180000) return simpanBeban.data;
  const data = new Map<number, { status: string; util: number | null }>();
  if (ids.length) {
    const users = await q(`SELECT * FROM users WHERE id IN (${inList(ids)})`);
    for (const r of await ringkasBeban(users, p.dari, p.sampai)) data.set(Number(r.userId), { status: r.status, util: r.utilisasi });
  }
  simpanBeban = { kunci, waktu: Date.now(), data };
  return data;
}

/* jenis kelamin untuk tampilan karakter bawaan: kolom jk; bila kosong, dari NIK KTP (tanggal lahir perempuan +40). NIK tidak dikirim ke browser. */
function jenisKelamin(u: Baris): string {
  const jk = String(u.jk ?? '');
  if (jk === 'L' || jk === 'P') return jk;
  const ktp = String(u.no_ktp ?? '').replace(/\D/g, '');
  if (ktp.length === 16) { const hari = Number(ktp.slice(6, 8)); if (hari >= 41 && hari <= 71) return 'P'; if (hari >= 1 && hari <= 31) return 'L'; }
  return '';
}

export const aksiKantor: KumpulanAksi = {
  async kantor_data() {
    const me = await need();
    const hariIni = tglWIB();
    // karyawan aktif; akun Super Admin hanya ikut bila divisinya Direksi
    const users = (await q(`SELECT id, nik, nama, dept, jabatan, role, level_jabatan, jam_mode, tgl_masuk, tgl_keluar, cabang_id, jk, no_ktp FROM users
      WHERE aktif=1 ORDER BY dept, nama`)).filter((u) => u.role !== 'direktur' || /direksi/i.test(String(u.dept ?? '')));
    const ids = inList(users.map((u) => Number(u.id)));
    const st = await statusHarian(users, hariIni, hariIni);
    const abs = new Map((await q(`SELECT user_id, in_time, out_time, kerja_dari, terlambat FROM absensi WHERE tanggal=? AND user_id IN (${ids}) AND in_time IS NOT NULL AND approval<>'ditolak'`, [hariIni]))
      .map((r) => [Number(r.user_id), r]));
    const cuti = new Map((await q(`SELECT user_id, jenis FROM cuti WHERE status='Disetujui' AND mulai<=? AND selesai>=? AND user_id IN (${ids})`, [hariIni, hariIni]))
      .map((r) => [Number(r.user_id), String(r.jenis ?? '')]));
    const ket = new Map((await q(`SELECT user_id, jenis, alasan FROM ketidakhadiran WHERE status='Disetujui' AND tanggal=? AND user_id IN (${ids}) ORDER BY id`, [hariIni]))
      .map((r) => [Number(r.user_id), r]));
    const avatar = new Map((await q(`SELECT user_id, data FROM avatar_karyawan WHERE user_id IN (${ids})`)).map((r) => {
      try { return [Number(r.user_id), rapikanAvatar(JSON.parse(String(r.data)))]; } catch { return [Number(r.user_id), {}]; }
    }));
    // ekspresi (senang / stres / sedih) terlihat oleh semua; angka utilisasi hanya untuk HC, pimpinan, dan atasan langsung
    const beban = await bebanMingguIni(users.filter((u) => u.role !== 'direktur').map((u) => Number(u.id)));
    const bolehAngka = isAdminUp(me) ? null : isAtasanRole(me) ? new Set(await idBawahan(me.id)) : new Set<number>();
    const karyawan = users.map((u) => {
      const uid = Number(u.id), a = abs.get(uid), k = ket.get(uid), s = st[uid]?.[hariIni] ?? 'belum';
      let status = 'belum', ketStatus = '';
      if (a) {
        status = a.out_time ? 'pulang' : a.kerja_dari === 'wfh' ? 'wfh' : a.kerja_dari === 'dlk' ? 'dlk' : 'kantor';
        if (a.kerja_dari === 'dlk' && k?.jenis === 'dlk') ketStatus = String(k.alasan ?? '');
      } else if (cuti.has(uid)) { status = 'cuti'; ketStatus = cuti.get(uid) ?? ''; }
      else if (k) {
        const j = String(k.jenis);
        status = j === 'sakit' ? 'sakit' : j === 'wfh' ? 'wfh' : j === 'dlk' ? 'dlk' : j === 'libur' ? 'libur' : 'izin';
        if (j === 'dlk') ketStatus = String(k.alasan ?? '');
      } else if (s === 'libur') status = 'libur';
      else if (s === 'luar') status = 'libur';
      // tujuan DLK dipendekkan (baris pertama saja)
      if (status === 'dlk') ketStatus = ketStatus.split(/\r?\n/)[0].slice(0, 60);
      else if (status !== 'cuti') ketStatus = '';
      const leader = u.role === 'atasan' || u.role === 'direktur' || ['supervisor', 'manager', 'direktur'].includes(String(u.level_jabatan ?? '')) || POLA_LEADER.test(String(u.jabatan ?? ''));
      return { id: uid, nama: u.nama, divisi: String(u.dept ?? '').trim() || 'Lainnya', jabatan: u.jabatan ?? '', leader, status, ket: ketStatus,
        masuk: a?.in_time ? String(a.in_time).slice(0, 5) : '', pulang: a?.out_time ? String(a.out_time).slice(0, 5) : '', telat: a?.terlambat === 1,
        avatar: avatar.get(uid) ?? null, saya: uid === me.id,
        beban: beban.get(uid)?.status ?? '', jk: jenisKelamin(u),
        util: uid === me.id || bolehAngka === null || bolehAngka.has(uid) ? beban.get(uid)?.util ?? null : null };
    });
    // aktivitas hari ini: absen masuk / pulang terbaru (tanpa lokasi atau foto)
    const aktivitas: Baris[] = [];
    for (const r of await q(`SELECT a.user_id, u.nama, a.in_time, a.out_time, a.kerja_dari FROM absensi a JOIN users u ON u.id=a.user_id
      WHERE a.tanggal=? AND a.in_time IS NOT NULL AND a.approval<>'ditolak' AND a.user_id IN (${ids})`, [hariIni])) {
      const dari = r.kerja_dari === 'wfh' ? ' (WFH)' : r.kerja_dari === 'dlk' ? ' (dinas luar kota)' : '';
      aktivitas.push({ id: Number(r.user_id), nama: r.nama, jam: String(r.in_time).slice(0, 5), teks: `absen masuk${dari}`, jenis: 'masuk' });
      if (r.out_time) aktivitas.push({ id: Number(r.user_id), nama: r.nama, jam: String(r.out_time).slice(0, 5), teks: 'absen pulang', jenis: 'pulang' });
    }
    aktivitas.sort((x, y) => String(y.jam).localeCompare(String(x.jam)));
    return { tanggal: hariIni, jam: jamWIB().slice(0, 5), karyawan, aktivitas: aktivitas.slice(0, 40), bolehUbahSemua: me.role === 'admin' || me.role === 'direktur' };
  },

  /* simpan tampilan karakter: milik sendiri, atau karyawan lain bila HC / Super Admin */
  async kantor_avatar_simpan(m) {
    const me = await need();
    const uid = i(m, 'userId') || me.id;
    if (uid !== me.id && me.role !== 'admin' && me.role !== 'direktur') gagal('Anda hanya bisa mengubah karakter sendiri', 403);
    const u = await q1('SELECT id, nama FROM users WHERE id=? AND aktif=1', [uid]);
    if (!u) gagal('Karyawan tidak ditemukan');
    const data = JSON.stringify(rapikanAvatar(m.avatar));
    await exec('INSERT INTO avatar_karyawan (user_id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data=VALUES(data)', [uid, data]);
    if (uid !== me.id) await logAksi(me.id, 'ubah_avatar', `Karakter ${u.nama}`);
    return { pesan: 'Tampilan karakter disimpan' };
  },
};

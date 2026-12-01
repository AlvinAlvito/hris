/* Impor / migrasi "Database Karyawan POSI" (Excel HRD) ke HRIS — HC / Super Admin.
   Kolom: Nama, NIK (KTP), Jenis Kelamin, Agama, Tanggal Lahir, Departement, Unit, Jabatan (level), Alamat, Tanggal Masuk,
   Tanggal Kontrak Berakhir, Status (PKWT/PKWTT/Intern), Lokasi (Onsite/Remote), Gaji Pokok, Tunjangan Kehadiran,
   Tunjangan Lain-lain, Tunjangan Jabatan, Take Home Pay (cek), PTKP, Nomor Telepon, Kontak Darurat.
   Dicocokkan lewat NIK KTP, nama sama, atau nama mirip (wajib dikonfirmasi HC); baris tanpa pasangan bisa dibuatkan akun baru.
   Departemen/unit tidak diubah (Struktur Organisasi tetap diatur di HRIS); data yang tidak sah hanya dilewati dengan catatan.
   simpan=0 = pratinjau. pasangan = { nomorBaris: userId | 0 (lewati) | -1 (buat akun baru) }. */
import bcrypt from 'bcryptjs';
import { exec, q, q1, sisipkan, transaksi, type Baris } from '@/lib/db';
import { gagal } from '@/lib/http';
import { logAksi, need, rupiah } from '@/lib/aturan';
import { setgInt } from '@/lib/pengaturan';
import { PIN_AWAL } from '@/lib/pinAwal';
import { kandidatNama, miripNama, namaRapi, namaSama, tokenNama } from '@/lib/cocokNama';
import { POLA_TGL, tglWIB } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';

const STATUS: Record<string, string> = { pkwt: 'kontrak', pkwtt: 'tetap', intern: 'magang', magang: 'magang', kontrak: 'kontrak', tetap: 'tetap', probation: 'probation', freelance: 'freelance' };
const LEVEL: Record<string, string> = { staff: 'staff', staf: 'staff', seniorstaff: 'senior_staff', leader: 'senior_staff', supervisor: 'supervisor', spv: 'supervisor',
  manager: 'manager', manajer: 'manager', chief: 'direktur', direktur: 'direktur', director: 'direktur' };
const LABEL_LEVEL: Record<string, string> = { staff: 'Staff', senior_staff: 'Senior Staff', supervisor: 'Supervisor', manager: 'Manager', direktur: 'Direktur' };
const LABEL_STATUS: Record<string, string> = { tetap: 'Tetap (PKWTT)', kontrak: 'Kontrak (PKWT)', magang: 'Magang', probation: 'Probation', harian: 'Harian', freelance: 'Freelance' };
const kosong = (v: unknown) => v === null || v === undefined || ['', '-', '–', 'none', 'null'].includes(String(v).trim().toLowerCase());
const teks = (v: unknown, max: number) => (kosong(v) ? '' : String(v).trim().replace(/\s+/g, ' ').slice(0, max));
const angka = (v: unknown): number | null => { if (kosong(v)) return null; const t = String(v).replace(/,\d{1,2}$/, '').replace(/\D/g, ''); return t ? parseInt(t, 10) : null; };
// nomor yang tersimpan sebagai angka di Excel kehilangan 0 di depan (895… → 0895…)
const telp = (v: unknown) => { let t = String(v ?? '').replace(/[^\d+]/g, ''); if (/^8\d{7,}$/.test(t)) t = '0' + t; return t.length >= 8 ? t.slice(0, 20) : ''; };
const ptkpNormal = (v: unknown): string | null => {
  const t = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!t || t === 'NONE') return null;
  const m = /^(TK|K)(\d?)$/.exec(t);
  return m && Number(m[2] || 0) <= 3 ? `${m[1]}/${m[2] || 0}` : 'SALAH';
};
const tglId = (t: string | null | undefined) => (t ? String(t).split('-').reverse().join('/') : '—');
/* nama di file dipakai hanya bila LEBIH LENGKAP dari nama HRIS: semua kata nama HRIS ada di file (atau berupa inisial dari kata di file)
   dan file punya kata/inisial yang lebih panjang — mis. "Fahruroji" → "Fahruroji Panjaitan", "Rosmiati S" → "Rosmiati Saragih".
   Ejaan berbeda / terpotong ("Nasutio", "Pebryanti") tidak menimpa nama HRIS. */
function lebihLengkap(hris: string, file: string) {
  const h = tokenNama(hris), f = tokenNama(file);
  if (f.length < h.length) return false;
  let tambah = f.length > h.length;
  for (let i = 0; i < h.length; i++) {
    const x = h[i], y = f[i];
    if (!y) return false;
    if (x === y) continue;
    if (x.length === 1 && y.startsWith(x)) { tambah = true; continue; }
    return false;
  }
  return tambah;
}
const AMBANG_SARAN = 85;   // saran nama mirip di bawah ini tidak dipilih otomatis

export const aksiImporKaryawan: KumpulanAksi = {
  async kr_impor_database(m) {
    const u = await need(['admin']);
    const simpan = Number(m.simpan) === 1;
    const baris = (Array.isArray(m.baris) ? m.baris : []).slice(0, 2000) as Baris[];
    if (!baris.length) gagal('Tidak ada baris data');
    const pasangan = (m.pasangan && typeof m.pasangan === 'object' ? m.pasangan : {}) as Record<string, number>;
    const semua = await q(`SELECT u.*, g.user_id gid, g.gaji_pokok, g.ptkp FROM users u LEFT JOIN gaji_karyawan g ON g.user_id=u.id`);
    const aktif = semua.filter((x) => Number(x.aktif) === 1 && !(x.role === 'direktur' && !/ireksi/i.test(String(x.dept ?? '')))).map((x) => ({ id: x.id as number, nama: x.nama as string, nik: x.nik as string }));
    const komp = Object.fromEntries((await q("SELECT id, kode FROM komponen_gaji WHERE kode IN ('TKEH','TJAB','TLAIN')")).map((k) => [k.kode, Number(k.id)]));
    const nomLama: Record<string, number> = {};
    for (const r of await q('SELECT user_id, komponen_id, nominal FROM gaji_komponen')) nomLama[r.user_id + '|' + r.komponen_id] = Number(r.nominal);
    const hasil: Baris[] = [], terpakai = new Map<number, number>();
    type Rencana = { uid: number | null; nama: string; users: Baris; gaji: Baris; komp: [number, number][]; ubah: string[]; baru?: Baris };
    const rencana: Rencana[] = [];
    // tahap 1: kecocokan pasti (KTP / nama sama) lebih dulu, agar saran nama mirip tidak "merebut" karyawan yang punya baris sendiri
    const cariPasti = (b: Baris) => {
      const ktp = String(b.ktp ?? '').replace(/\D/g, ''), nm = teks(b.nama, 120);
      const k = ktp.length === 16 ? semua.find((x) => x.no_ktp === ktp) : undefined;
      if (k) return { kar: k, cara: 'NIK KTP' };
      const c = semua.filter((x) => namaSama(x.nama, nm)), a = c.filter((x) => Number(x.aktif) === 1);
      const kar = a.length === 1 ? a[0] : c.length === 1 ? c[0] : undefined;
      return kar ? { kar, cara: 'nama sama' } : null;
    };
    const pasti = new Map<number, { kar: Baris; cara: string }>();
    for (const b of baris) { const p = cariPasti(b); if (p) pasti.set(Number(b._baris) || 0, p); }
    const milikPasti = new Set([...pasti.values()].map((p) => p.kar.id as number));
    // tahap 2: saran nama mirip dibagi dari skor tertinggi untuk seluruh file (satu karyawan hanya untuk satu baris)
    for (const v of Object.values(pasangan)) if (Number(v) > 0) milikPasti.add(Number(v));
    const saran = new Map<number, { id: number; skor: number }>();
    const pasanganSkor: { no: number; id: number; skor: number }[] = [];
    for (const b of baris) {
      const no = Number(b._baris) || 0;
      if (pasti.has(no) || pasangan[String(no)] !== undefined) continue;
      for (const x of aktif) if (!milikPasti.has(x.id)) { const sk = miripNama(teks(b.nama, 120), x.nama); if (sk * 100 >= AMBANG_SARAN) pasanganSkor.push({ no, id: x.id, skor: Math.round(sk * 100) }); }
    }
    const diambil = new Set<number>();
    for (const k of pasanganSkor.sort((a, z) => z.skor - a.skor)) if (!saran.has(k.no) && !diambil.has(k.id)) { saran.set(k.no, k); diambil.add(k.id); }

    for (const b of baris) {
      const no = Number(b._baris) || 0, namaFile = teks(b.nama, 120);
      if (!namaFile) continue;
      const ktpMentah = String(b.ktp ?? '').replace(/\D/g, '');
      // 1) KTP 16 digit / nama sama (tahap 1), 2) pilihan HC (pasangan), 3) saran nama mirip di antara karyawan yang belum punya baris pasti
      const ps = pasti.get(no);
      let kar = ps?.kar, cara = ps?.cara ?? '';
      const kandidat = kar ? [] : kandidatNama(namaFile, aktif.filter((x) => !milikPasti.has(x.id) && !(diambil.has(x.id) && saran.get(no)?.id !== x.id)));
      let perluKonfirmasi = false, buatBaru = false;
      if (!kar) {
        const pilih = pasangan[String(no)];
        if (pilih !== undefined) {
          if (pilih === 0) { hasil.push({ baris: no, namaFile, aksi: 'lewati', kandidat, pesan: 'Dilewati' }); continue; }
          if (pilih === -1) buatBaru = true; else { kar = semua.find((x) => x.id === Number(pilih)); cara = 'dipilih HC'; }
        } else if (saran.has(no)) { const sr = saran.get(no)!; kar = semua.find((x) => x.id === sr.id); cara = `nama mirip ${sr.skor}%`; perluKonfirmasi = true; }
        else if (kandidat.length) { hasil.push({ baris: no, namaFile, aksi: 'gagal', kandidat, pesan: `Belum pasti — pilih karyawannya (paling mirip ${kandidat[0].nama} ${kandidat[0].skor}%) atau buat akun baru` }); continue; }
        else buatBaru = true;                                                  // tidak ada yang mirip: usulkan akun baru
      }
      if (simpan && perluKonfirmasi) { hasil.push({ baris: no, namaFile, aksi: 'gagal', kandidat, pesan: 'Belum dikonfirmasi' }); continue; }
      if (kar && terpakai.has(kar.id)) { hasil.push({ baris: no, namaFile, userId: kar.id, nama: kar.nama, aksi: 'gagal', kandidat, pesan: `Karyawan ini sudah dipakai baris ${terpakai.get(kar.id)}` }); continue; }
      if (kar) terpakai.set(kar.id, no);
      const L: Baris = kar ?? {};                                              // data lama (kosong untuk akun baru)
      const usr: Baris = {}, gaji: Baris = {}, kp: [number, number][] = [], ubah: string[] = [], catatan: string[] = [];
      const ganti = (kol: string, baru: unknown, label: string, tampil: (v: unknown) => string = (v) => String(v || '—')) => {
        if (baru === '' || baru === null || baru === undefined) return;
        if (String(L[kol] ?? '') === String(baru)) return;
        usr[kol] = baru; ubah.push(kar ? `${label}: ${tampil(L[kol])} → ${tampil(baru)}` : `${label}: ${tampil(baru)}`);
      };
      // nama: rapikan dari file bila beda dengan HRIS
      if (!kar) ganti('nama', namaRapi(namaFile), 'Nama');
      else if (lebihLengkap(L.nama, namaFile)) ganti('nama', namaRapi(namaFile), 'Nama (lebih lengkap di file)');
      else if (!namaSama(L.nama, namaFile)) catatan.push(`Ejaan nama di file "${namaFile}" berbeda — nama HRIS "${L.nama}" tidak diubah`);
      if (ktpMentah) { if (ktpMentah.length === 16) ganti('no_ktp', ktpMentah, 'NIK KTP'); else catatan.push(`NIK KTP di file ${ktpMentah.length} digit — tidak disimpan`); }
      else if (!kosong(b.ktp)) catatan.push('NIK KTP tidak terbaca');
      const jk = /^l/i.test(String(b.jk ?? '')) ? 'L' : /^p/i.test(String(b.jk ?? '')) ? 'P' : '';
      ganti('jk', jk, 'Jenis kelamin', (v) => (v === 'L' ? 'Laki-laki' : v === 'P' ? 'Perempuan' : '—'));
      ganti('agama', teks(b.agama, 30) ? namaRapi(teks(b.agama, 30)) : '', 'Agama');
      for (const [k, kol, label] of [['lahir', 'tgl_lahir', 'Tgl lahir'], ['masuk', 'tgl_masuk', 'Tgl masuk'], ['kontrakSelesai', 'kontrak_selesai', 'Kontrak berakhir']] as const) {
        const t = String(b[k] ?? '').slice(0, 10);
        if (!t) continue;
        if (!POLA_TGL.test(t)) { catatan.push(`${label} tidak terbaca`); continue; }
        ganti(kol, t, label, (v) => tglId(v as string));
      }
      ganti('alamat', teks(b.alamat, 255), 'Alamat', (v) => (String(v || '—').length > 40 ? String(v).slice(0, 40) + '…' : String(v || '—')));
      const st = STATUS[String(b.status ?? '').toLowerCase().replace(/[^a-z]/g, '')];
      if (st) ganti('status_kerja', st, 'Status', (v) => LABEL_STATUS[String(v)] ?? String(v)); else if (!kosong(b.status)) catatan.push(`Status "${b.status}" tidak dikenal`);
      const lv = LEVEL[String(b.jabatan ?? '').toLowerCase().replace(/[^a-z]/g, '')];
      if (lv) ganti('level_jabatan', lv, 'Level jabatan', (v) => LABEL_LEVEL[String(v)] ?? '—'); else if (!kosong(b.jabatan)) catatan.push(`Jabatan "${b.jabatan}" belum ada padanan level — atur manual`);
      if (/remote/i.test(String(b.lokasi ?? ''))) ganti('lokasi_mode', 'bebas', 'Mode absen', (v) => ({ kantor: 'Kantor', lapangan: 'Lapangan', bebas: 'Bebas' } as Record<string, string>)[String(v)] ?? String(v));
      ganti('no_hp', telp(b.hp), 'No. HP');
      ganti('darurat_hp', telp(b.darurat), 'Kontak darurat');
      // gaji (0 / kosong di file = tidak diubah, mis. C-Level)
      const gp = angka(b.gapok), tk = angka(b.tkeh), tl = angka(b.tlain), tj = angka(b.tjab), thp = angka(b.thp);
      if (gp && gp > 0) {
        if (gp !== Number(L.gaji_pokok ?? -1)) { gaji.gaji_pokok = gp; ubah.push(kar ? `Gaji pokok: ${L.gaji_pokok == null ? '—' : rupiah(Number(L.gaji_pokok))} → ${rupiah(gp)}` : `Gaji pokok: ${rupiah(gp)}`); }
        for (const [kode, v, n] of [['TKEH', tk, 'Tunj. kehadiran'], ['TLAIN', tl, 'Tunj. lain-lain'], ['TJAB', tj, 'Tunj. jabatan']] as [string, number | null, string][]) {
          if (v === null || !komp[kode]) continue;
          const lama = kar ? nomLama[kar.id + '|' + komp[kode]] ?? 0 : 0;
          if (v !== lama || !kar) { if (v || lama) { kp.push([komp[kode], v]); ubah.push(kar ? `${n}: ${rupiah(lama)} → ${rupiah(v)}` : `${n}: ${rupiah(v)}`); } }
        }
        if (thp && thp !== gp + (tk ?? 0) + (tl ?? 0) + (tj ?? 0)) catatan.push(`Take home pay di file ${rupiah(thp)} ≠ penjumlahan ${rupiah(gp + (tk ?? 0) + (tl ?? 0) + (tj ?? 0))}`);
      } else if (gp === 0 || gp === null) catatan.push('Gaji di file 0 / kosong — data gaji tidak diubah');
      const ptkp = ptkpNormal(b.ptkp);
      if (ptkp === 'SALAH') catatan.push(`PTKP "${b.ptkp}" tidak dikenal`);
      else if (ptkp && ptkp !== (L.ptkp ?? '')) { gaji.ptkp = ptkp; ubah.push(kar ? `PTKP: ${L.ptkp || '—'} → ${ptkp}` : `PTKP: ${ptkp}`); }
      const info = [teks(b.dept, 80), teks(b.unit, 80)].filter(Boolean).join(' · ');
      const item: Baris = { baris: no, namaFile, userId: kar?.id ?? null, nama: kar?.nama ?? namaRapi(namaFile), nik: kar?.nik ?? '(baru)', cara: buatBaru ? 'akun baru' : cara,
        perluKonfirmasi, buatBaru, kandidat, aksi: buatBaru ? 'baru' : ubah.length ? 'ubah' : 'sama', perubahan: ubah, catatan,
        divisiFile: info, divisiHris: kar ? [kar.dept, kar.jabatan].filter(Boolean).join(' · ') : '' };
      hasil.push(item);
      if (buatBaru || ubah.length) rencana.push({ uid: kar?.id ?? null, nama: item.nama, users: usr, gaji, komp: kp, ubah, ...(buatBaru ? { baru: { dept: teks(b.unit, 120) || teks(b.dept, 120) } } : {}) });
    }

    const baru: { nama: string; nik: string }[] = [];
    if (simpan && rencana.length) {
      const pusat = (await q1("SELECT id FROM cabang WHERE tipe='pusat' ORDER BY id LIMIT 1"))?.id ?? null;
      const jatah = await setgInt('jatah_default', 12), target = await setgInt('target_menit_default', 480);
      await transaksi(async () => {
        let urut = Number((await q1("SELECT MAX(CAST(SUBSTRING(nik,5) AS UNSIGNED)) n FROM users WHERE nik REGEXP '^POSI[0-9]+$'"))?.n ?? 0);
        for (const r of rencana) {
          let uid = r.uid;
          if (uid === null) {
            const nik = 'POSI' + String(++urut).padStart(3, '0');
            uid = await sisipkan('users', { nik, jabatan: 'Staff', dept: r.baru?.dept ?? '', tgl_masuk: r.users.tgl_masuk ?? tglWIB(), role: 'karyawan', cabang_id: pusat,
              jam_mode: 'tetap', lokasi_mode: 'kantor', cuti_mode: 'auto', jatah, target_menit: target, ...r.users, pin_hash: await bcrypt.hash(PIN_AWAL, 10) });
            baru.push({ nama: r.nama, nik });
          } else {
            const k = Object.keys(r.users);
            if (k.length) await exec(`UPDATE users SET ${k.map((x) => `${x}=:${x}`).join(',')} WHERE id=:__id`, { ...r.users, __id: uid });
          }
          const kg = Object.keys(r.gaji);
          if (kg.length) await exec(`INSERT INTO gaji_karyawan (user_id,${kg.join(',')},diubah_oleh) VALUES (?,${kg.map(() => '?').join(',')},?)
            ON DUPLICATE KEY UPDATE ${kg.map((x) => `${x}=VALUES(${x})`).join(', ')}, diubah_oleh=VALUES(diubah_oleh)`, [uid, ...kg.map((x) => r.gaji[x]), u.nama + ' (impor database)']);
          for (const [kid, nom] of r.komp)
            await exec('INSERT INTO gaji_komponen (user_id,komponen_id,nominal) VALUES (?,?,?) ON DUPLICATE KEY UPDATE nominal=VALUES(nominal)', [uid, kid, nom]);
        }
      });
      for (const r of rencana) await logAksi(u.id, r.uid === null ? 'tambah_karyawan' : 'ubah_karyawan', `${r.nama} (impor database): ${r.ubah.join('; ')}`.slice(0, 1000));
      await logAksi(u.id, 'impor_database_karyawan', `${rencana.filter((r) => r.uid !== null).length} diperbarui, ${baru.length} akun baru`);
    }
    return { hasil, jumlahUbah: rencana.length, baru, pinAwal: baru.length ? PIN_AWAL : '', disimpan: simpan, pilihan: aktif };
  },
};

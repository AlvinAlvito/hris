/* Menu BPJS (HC / Finance / Super Admin): kepesertaan & upah BPJS Ketenagakerjaan dan BPJS Kesehatan per karyawan.
   Terintegrasi dengan payroll: slip gaji memakai status ikut, upah BPJS, dan tarif di Aturan & Kebijakan.
   - Upah BPJS kosong = gaji pokok + tunjangan tetap (komponen "masuk BPJS").
   - Impor dari Excel (format rincian BPJS dari HRD): dicocokkan lewat NIK KTP, nomor kartu, nama, atau nama mirip (perlu konfirmasi). */
import { exec, q, q1, transaksi, type Baris } from '@/lib/db';
import { gagal, i, s } from '@/lib/http';
import { logAksi, need, rupiah } from '@/lib/aturan';
import { setg } from '@/lib/pengaturan';
import { daftarPerluBpjsTk } from '@/lib/bpjsPengingat';
import { hitungBPJS, type SetelanBpjs } from '@/lib/pph21';
import { POLA_TGL } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';
import { miripNama, namaRapi, tokenNama as token } from '@/lib/cocokNama';

const PERAN = ['admin', 'finance', 'direktur'];
type Jenis = 'tk' | 'kes';
const jenisSah = (m: Record<string, unknown>): Jenis => (s(m, 'jenis') === 'kes' ? 'kes' : s(m, 'jenis') === 'tk' ? 'tk' : gagal('Jenis BPJS tidak sah'));
const KOLOM: Record<Jenis, { no: string; ikut: string; upah: string; nama: string }> = {
  tk: { no: 'bpjs_tk_no', ikut: 'ikut_bpjs_tk', upah: 'upah_bpjs_tk', nama: 'BPJS Ketenagakerjaan' },
  kes: { no: 'bpjs_kes_no', ikut: 'ikut_bpjs_kes', upah: 'upah_bpjs_kes', nama: 'BPJS Kesehatan' },
};

async function setelanBpjs(): Promise<SetelanBpjs> {
  const r: Baris = {};
  for (const [k, d] of Object.entries({ bpjs_kes_p: 4, bpjs_kes_k: 1, bpjs_kes_batas: 12000000, jht_p: 3.7, jht_k: 2, jkk: 0.24, jkm: 0.3, jp_p: 2, jp_k: 1, jp_batas: 11086300 })) {
    const v = await setg(k, ''); r[k] = v === '' || !Number.isFinite(Number(v)) ? d : Number(v);
  }
  return r as SetelanBpjs;
}
/* karyawan yang ditampilkan: aktif; akun Super Admin non-Direksi (mis. akun HR) tidak ikut */
const SQL_ORANG = `SELECT u.id, u.nik, u.nama, u.jabatan, u.dept, u.role, u.no_ktp, u.tgl_lahir, u.bpjs_tk_no, u.bpjs_kes_no,
    g.user_id gid, g.gaji_pokok, g.ikut_bpjs_tk, g.ikut_bpjs_kes, g.ikut_jp, g.dasar_bpjs, g.upah_bpjs_tk, g.upah_bpjs_kes
  FROM users u LEFT JOIN gaji_karyawan g ON g.user_id=u.id
  WHERE u.aktif=1 AND (u.role<>'direktur' OR u.dept LIKE '%ireksi%') ORDER BY u.nama`;
async function upahTetap(): Promise<Record<number, number>> {
  const o: Record<number, number> = {};
  for (const r of await q(`SELECT g.user_id, SUM(g.nominal) n FROM gaji_komponen g JOIN komponen_gaji k ON k.id=g.komponen_id
    WHERE k.aktif=1 AND k.jenis='tunjangan' AND k.hitung='bulanan' AND k.masuk_bpjs=1 GROUP BY g.user_id`)) o[r.user_id] = Number(r.n);
  return o;
}
const ya = (v: unknown) => v === null || v === undefined || Number(v) === 1;   // belum punya data gaji = bawaan ikut
/* iuran satu peserta (rumus sama dengan slip gaji) */
function iuranPeserta(jenis: Jenis, upah: number, ikut: boolean, ikutJp: boolean, prm: SetelanBpjs) {
  const b = hitungBPJS(upah, upah, prm, jenis === 'kes' && ikut, jenis === 'tk' && ikut, ikutJp && ikut);
  const iuran = jenis === 'tk' ? { jkk: b.jkk, jkm: b.jkm, jhtP: b.jhtP, jhtK: b.jhtK, jpP: b.jpP, jpK: b.jpK } : { kesP: b.kesP, kesK: b.kesK };
  const perusahaan = jenis === 'tk' ? b.jkk + b.jkm + b.jhtP + b.jpP : b.kesP, karyawan = jenis === 'tk' ? b.jhtK + b.jpK : b.kesK;
  return { iuran, perusahaan, karyawan, total: perusahaan + karyawan };
}
const tglTeks = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : '');

export const aksiBpjs: KumpulanAksi = {
  /* daftar peserta + iuran bulan ini (rumus sama dengan slip gaji); peserta non-karyawan ikut di akhir daftar */
  async bp_daftar(m) {
    await need(PERAN);
    const jenis = jenisSah(m), K = KOLOM[jenis], prm = await setelanBpjs(), tetap = await upahTetap();
    const baris: Baris[] = (await q(SQL_ORANG)).map((u) => {
      const upahGaji = Number(u.gaji_pokok ?? 0) + (tetap[u.id] ?? 0);
      const khusus = u[K.upah] !== null && u[K.upah] !== undefined ? Number(u[K.upah]) : u.dasar_bpjs !== null && Number(u.dasar_bpjs) > 0 ? Number(u.dasar_bpjs) : null;
      const upah = khusus ?? upahGaji, ikut = ya(u[K.ikut]), ikutJp = jenis === 'tk' && ya(u.ikut_jp);
      return { id: u.id, nik: u.nik, nama: u.nama, jabatan: u.jabatan ?? '', dept: u.dept ?? '', ktp: u.no_ktp ?? '', lahir: u.tgl_lahir ?? '', kartu: u[K.no] ?? '',
        ikut, ikutJp, upah, upahKhusus: khusus !== null, upahGaji, adaGaji: Number(u.gaji_pokok ?? 0) > 0, ...iuranPeserta(jenis, upah, ikut, ikutJp, prm) };
    });
    for (const x of await q('SELECT * FROM bpjs_peserta_lain WHERE jenis=? ORDER BY nama', [jenis])) {
      const upah = Number(x.upah), ikutJp = jenis === 'tk' && Number(x.ikut_jp) === 1;
      baris.push({ id: 'L' + x.id, lainId: x.id, lain: true, nik: '', nama: x.nama, jabatan: x.keterangan || 'Bukan karyawan', dept: '', keterangan: x.keterangan,
        ktp: x.no_ktp, lahir: tglTeks(x.tgl_lahir), kartu: x.kartu, ikut: true, ikutJp, upah, upahKhusus: true, upahGaji: upah, adaGaji: false, ...iuranPeserta(jenis, upah, true, ikutJp, prm) });
    }
    return { jenis, setelan: prm, npp: await setg('bpjs_npp', ''), kodeBu: await setg('bpjs_kes_kode', ''), perusahaan: await setg('perusahaan', 'Yayasan Pendidikan POSI'), baris,
      perluDaftar: jenis === 'tk' ? await daftarPerluBpjsTk() : [] };
  },

  /* tambah / ubah peserta BPJS yang bukan karyawan HRIS (tanpa akun, tidak masuk payroll) */
  async bp_lain_simpan(m) {
    const u = await need(PERAN);
    const jenis = jenisSah(m), K = KOLOM[jenis], id = i(m, 'id');
    const lama = id ? await q1('SELECT * FROM bpjs_peserta_lain WHERE id=? AND jenis=?', [id, jenis]) : null;
    if (id && !lama) gagal('Peserta tidak ditemukan');
    const nama = s(m, 'nama').replace(/\s+/g, ' ').slice(0, 150), keterangan = s(m, 'keterangan').slice(0, 200);
    const kartu = s(m, 'kartu').replace(/[^\d.-]/g, '').slice(0, 30), ktp = s(m, 'ktp').replace(/\D/g, '').slice(0, 30), lahir = s(m, 'lahir');
    const upah = parseInt(String(m.upah ?? '').replace(/\D/g, ''), 10), ikutJp = jenis === 'tk' && (m.ikutJp === true || m.ikutJp === 1) ? 1 : 0;
    if (nama.length < 3) gagal('Tulis nama peserta');
    if (!Number.isFinite(upah) || upah <= 0 || upah > 1000000000) gagal('Isi upah BPJS');
    if (ktp && ktp.length !== 16) gagal('NIK KTP harus 16 digit');
    if (lahir && !POLA_TGL.test(lahir)) gagal('Tanggal lahir tidak sah');
    // nomor kartu / KTP yang sudah milik karyawan HRIS diatur lewat baris karyawannya
    const angkaSaja = (t: string) => t.replace(/\D/g, '');
    if (kartu) {
      const kar = (await q(`SELECT nama, ${K.no} no FROM users WHERE ${K.no}<>''`)).find((x) => angkaSaja(String(x.no)) === angkaSaja(kartu));
      if (kar) gagal(`Nomor kartu ini milik karyawan ${kar.nama}. Atur lewat baris karyawannya.`);
      const ganda = (await q('SELECT id, nama, kartu FROM bpjs_peserta_lain WHERE jenis=? AND id<>?', [jenis, id || 0])).find((x) => angkaSaja(String(x.kartu)) === angkaSaja(kartu));
      if (ganda) gagal(`Nomor kartu ini sudah dipakai peserta ${ganda.nama}`);
    }
    if (ktp) {
      const kar = await q1('SELECT nama FROM users WHERE no_ktp=?', [ktp]);
      if (kar) gagal(`NIK KTP ini milik karyawan ${kar.nama}. Atur lewat baris karyawannya.`);
    }
    const data = { nama, kartu, no_ktp: ktp, tgl_lahir: lahir || null, upah, ikut_jp: ikutJp, keterangan, diubah_oleh: u.nama.slice(0, 150) };
    if (lama) await exec(`UPDATE bpjs_peserta_lain SET ${Object.keys(data).map((k) => k + '=?').join(', ')} WHERE id=?`, [...Object.values(data), id]);
    else await exec(`INSERT INTO bpjs_peserta_lain (jenis, ${Object.keys(data).join(', ')}) VALUES (?, ${Object.keys(data).map(() => '?').join(', ')})`, [jenis, ...Object.values(data)]);
    await logAksi(u.id, 'ubah_bpjs', `${K.nama} non-karyawan ${lama ? 'diubah' : 'ditambah'}: ${nama}, upah ${rupiah(upah)}${kartu ? ', kartu ' + kartu : ''}`);
    return { pesan: `${nama} ${lama ? 'diperbarui' : 'didaftarkan'} sebagai peserta ${K.nama} (bukan karyawan)` };
  },
  async bp_lain_hapus(m) {
    const u = await need(PERAN);
    const p = await q1('SELECT * FROM bpjs_peserta_lain WHERE id=?', [i(m, 'id')]);
    if (!p) gagal('Peserta tidak ditemukan');
    await exec('DELETE FROM bpjs_peserta_lain WHERE id=?', [p.id]);
    await logAksi(u.id, 'ubah_bpjs', `${KOLOM[p.jenis as Jenis].nama} non-karyawan dihapus: ${p.nama} (kartu ${p.kartu || '-'}, upah ${rupiah(Number(p.upah))})`);
    return { pesan: `${p.nama} dihapus dari peserta ${KOLOM[p.jenis as Jenis].nama}` };
  },

  /* atur satu karyawan */
  async bp_simpan(m) {
    const u = await need(PERAN);
    const jenis = jenisSah(m), K = KOLOM[jenis], uid = i(m, 'userId');
    const kar = await q1(`SELECT u.*, g.user_id gid, g.${K.ikut} ikut, g.${K.upah} upah, g.ikut_jp FROM users u LEFT JOIN gaji_karyawan g ON g.user_id=u.id WHERE u.id=?`, [uid]);
    if (!kar) gagal('Karyawan tidak ditemukan');
    const kartu = s(m, 'kartu').replace(/[^\d.-]/g, '').slice(0, 30), ktp = s(m, 'ktp').replace(/\D/g, '').slice(0, 30), lahir = s(m, 'lahir');
    if (ktp && ktp.length !== 16) gagal('NIK KTP harus 16 digit');
    if (lahir && !POLA_TGL.test(lahir)) gagal('Tanggal lahir tidak sah');
    const upahTeks = String(m.upah ?? '').trim(), upah = upahTeks === '' ? null : parseInt(upahTeks.replace(/\D/g, ''), 10);
    if (upah !== null && (!Number.isFinite(upah) || upah < 0 || upah > 1000000000)) gagal('Upah BPJS tidak sah');
    const ikut = m.ikut === true || m.ikut === 1 ? 1 : 0, ikutJp = m.ikutJp === true || m.ikutJp === 1 ? 1 : 0;
    await transaksi(async () => {
      await exec(`INSERT INTO gaji_karyawan (user_id,gaji_pokok,${K.ikut},${K.upah}${jenis === 'tk' ? ',ikut_jp' : ''},diubah_oleh) VALUES (?,0,?,?${jenis === 'tk' ? ',?' : ''},?)
        ON DUPLICATE KEY UPDATE ${K.ikut}=VALUES(${K.ikut}), ${K.upah}=VALUES(${K.upah})${jenis === 'tk' ? ', ikut_jp=VALUES(ikut_jp)' : ''}, diubah_oleh=VALUES(diubah_oleh)`,
      [uid, ikut, upah, ...(jenis === 'tk' ? [ikutJp] : []), u.nama]);
      await exec(`UPDATE users SET ${K.no}=?, no_ktp=?, tgl_lahir=? WHERE id=?`, [kartu, ktp, lahir || null, uid]);
    });
    const ubah = [kar.ikut === null || Number(kar.ikut) !== ikut ? `ikut ${ikut ? 'ya' : 'tidak'}` : '', (kar.upah === null ? null : Number(kar.upah)) !== upah ? `upah ${upah === null ? 'ikut gaji' : rupiah(upah)}` : '',
      (kar[K.no] ?? '') !== kartu ? `kartu ${kartu || '-'}` : '', jenis === 'tk' && (kar.ikut_jp === null ? 1 : Number(kar.ikut_jp)) !== ikutJp ? `JP ${ikutJp ? 'ikut' : 'tidak'}` : ''].filter(Boolean);
    await logAksi(u.id, 'ubah_bpjs', `${K.nama} ${kar.nama}: ${ubah.join(', ') || 'data diri'}`);
    return { pesan: `${K.nama} ${kar.nama} tersimpan` };
  },

  /* impor / migrasi dari Excel. simpan=0: pratinjau. pasangan = { nomorBaris: userId (0 = lewati) } untuk baris yang perlu konfirmasi */
  async bp_impor(m) {
    const u = await need(PERAN);
    const jenis = jenisSah(m), K = KOLOM[jenis], simpan = Number(m.simpan) === 1;
    const baris = (Array.isArray(m.baris) ? m.baris : []).slice(0, 2000) as Baris[];
    if (!baris.length) gagal('Tidak ada baris data');
    const pasangan = (m.pasangan && typeof m.pasangan === 'object' ? m.pasangan : {}) as Record<string, number>;
    const orang = await q(SQL_ORANG);
    const semua = await q('SELECT id, nik, nama, aktif, no_ktp, bpjs_tk_no, bpjs_kes_no FROM users');
    const hasil: Baris[] = [], terpakai = new Map<number, number>(), rencana: { uid: number; nama: string; set: Baris; gaji: Baris; ubah: string[] }[] = [];
    // peserta bukan karyawan: dikenali lewat kartu / KTP / nama, atau baris yang dipilih HC "daftarkan sebagai non-karyawan" (pasangan = -1)
    const lainSemua = await q('SELECT * FROM bpjs_peserta_lain WHERE jenis=?', [jenis]);
    const rencanaLain: { id: number | null; nama: string; set: Baris; ubah: string[] }[] = [], lainTerpakai = new Set<number>();
    const angka = (v: unknown) => { const t = String(v ?? '').replace(/,\d{1,2}$/, '').replace(/\D/g, ''); return t ? parseInt(t, 10) : null; };
    const digit = (t: unknown) => String(t ?? '').replace(/\D/g, '');
    for (const b of baris) {
      const no = Number(b._baris) || 0, nama = String(b.nama ?? '').trim();
      const nikMentah = String(b.ktp ?? '').trim(), nikHris = /[a-z]/i.test(nikMentah) ? nikMentah : '';
      const ktp = nikHris ? '' : nikMentah.replace(/\D/g, ''), kartu = String(b.kartu ?? '').replace(/[^\d.-]/g, '');
      // 1) KTP / NIK karyawan, 2) nomor kartu, 3) nama sama, 4) nama mirip (perlu konfirmasi HC)
      let kar = ktp ? semua.find((x) => x.no_ktp && x.no_ktp === ktp) : nikHris ? semua.find((x) => String(x.nik).toLowerCase() === nikHris.toLowerCase()) : undefined, cara = nikHris ? 'NIK karyawan' : 'KTP';
      if (!kar && kartu) { kar = semua.find((x) => x[K.no] && String(x[K.no]).replace(/[^\d]/g, '') === kartu.replace(/[^\d]/g, '')); cara = 'nomor kartu'; }
      if (!kar && nama) { const c = semua.filter((x) => token(x.nama).join(' ') === token(nama).join(' ')); const a = c.filter((x) => Number(x.aktif) === 1); kar = a.length === 1 ? a[0] : c.length === 1 ? c[0] : undefined; cara = 'nama sama'; }
      if (!kar) {
        const ada = lainSemua.find((x) => !lainTerpakai.has(x.id) && ((kartu && x.kartu && digit(x.kartu) === digit(kartu)) || (ktp && x.no_ktp === ktp) || (nama && token(x.nama).join(' ') === token(nama).join(' '))));
        if (ada || Number(pasangan[String(no)]) === -1) {
          const upah = angka(b.upah), lahir = String(b.lahir ?? '').slice(0, 10), catatan: string[] = [], set: Baris = {}, ubah: string[] = [];
          if (!ada && !(upah && upah > 0)) { hasil.push({ baris: no, namaFile: nama, aksi: 'gagal', lainPilih: true, pesan: 'Upah kosong, tidak bisa didaftarkan' }); continue; }
          if (ktp && ktp.length !== 16) catatan.push(`NIK KTP di file ${ktp.length} digit (${ktp}) — tidak disimpan, periksa file`);
          const ktpSah = ktp.length === 16 ? ktp : '', lahirSah = POLA_TGL.test(lahir) ? lahir : '';
          if (!ada) {
            Object.assign(set, { nama: namaRapi(nama).slice(0, 150), kartu, no_ktp: ktpSah, tgl_lahir: lahirSah || null, upah });
            ubah.push('Didaftarkan sebagai peserta bukan karyawan', `Upah BPJS ${rupiah(upah!)}`);
          } else {
            lainTerpakai.add(ada.id);
            if (kartu && digit(kartu) !== digit(ada.kartu)) { set.kartu = kartu; ubah.push(`No. kartu ${ada.kartu || '—'} → ${kartu}`); }
            if (ktpSah && ktpSah !== ada.no_ktp) { set.no_ktp = ktpSah; ubah.push(`NIK KTP ${ada.no_ktp || '—'} → ${ktpSah}`); }
            if (lahirSah && lahirSah !== tglTeks(ada.tgl_lahir)) { set.tgl_lahir = lahirSah; ubah.push(`Tgl lahir ${tglTeks(ada.tgl_lahir) || '—'} → ${lahirSah}`); }
            if (upah && upah !== Number(ada.upah)) { set.upah = upah; ubah.push(`Upah BPJS ${rupiah(Number(ada.upah))} → ${rupiah(upah)}`); }
          }
          hasil.push({ baris: no, namaFile: nama, lain: true, lainPilih: !ada, nama: ada?.nama ?? namaRapi(nama), cara: ada ? 'peserta bukan karyawan' : 'didaftarkan bukan karyawan',
            aksi: ubah.length ? 'ubah' : 'sama', perubahan: ubah, catatan });
          if (ubah.length) rencanaLain.push({ id: ada?.id ?? null, nama: ada?.nama ?? namaRapi(nama), set, ubah });
          continue;
        }
      }
      const kandidat = kar ? [] : orang.map((x) => ({ id: x.id as number, nama: x.nama as string, nik: x.nik as string, skor: miripNama(nama, x.nama) }))
        .filter((x) => x.skor >= 0.6).sort((a, z) => z.skor - a.skor).slice(0, 3).map((x) => ({ ...x, skor: Math.round(x.skor * 100) }));
      let perluKonfirmasi = false;
      if (!kar) {
        const pilih = pasangan[String(no)];
        if (pilih !== undefined) { kar = pilih ? semua.find((x) => x.id === Number(pilih)) : undefined; cara = 'dipilih HC'; if (!pilih) { hasil.push({ baris: no, namaFile: nama, aksi: 'lewati', kandidat, pesan: 'Dilewati' }); continue; } }
        else if (kandidat.length && kandidat[0].skor >= 75) { kar = semua.find((x) => x.id === kandidat[0].id); cara = `nama mirip ${kandidat[0].skor}%`; perluKonfirmasi = true; }
      }
      // saran nama mirip baru disimpan setelah dikonfirmasi HC (dikirim lewat pasangan)
      if (simpan && perluKonfirmasi) { hasil.push({ baris: no, namaFile: nama, aksi: 'gagal', kandidat, pesan: 'Belum dikonfirmasi' }); continue; }
      if (!kar) { hasil.push({ baris: no, namaFile: nama, aksi: 'gagal', kandidat, pesan: kandidat.length ? 'Nama tidak pasti — pilih karyawannya' : 'Tidak ditemukan di HRIS' }); continue; }
      if (terpakai.has(kar.id)) { hasil.push({ baris: no, namaFile: nama, userId: kar.id, nama: kar.nama, aksi: 'gagal', pesan: `Karyawan ini sudah dipakai baris ${terpakai.get(kar.id)}` }); continue; }
      terpakai.set(kar.id, no);
      const lama = orang.find((x) => x.id === kar!.id) ?? (await q1(`SELECT u.*, g.user_id gid, g.ikut_bpjs_tk, g.ikut_bpjs_kes, g.upah_bpjs_tk, g.upah_bpjs_kes FROM users u LEFT JOIN gaji_karyawan g ON g.user_id=u.id WHERE u.id=?`, [kar.id]))!;
      const set: Baris = {}, gaji: Baris = {}, ubah: string[] = [], salah: string[] = [], catatan: string[] = [];
      if (kartu && kartu !== (lama[K.no] ?? '')) { set[K.no] = kartu; ubah.push(`No. kartu ${lama[K.no] || '—'} → ${kartu}`); }
      // KTP / tanggal lahir yang tidak sah hanya dilewati (diberi catatan); KPJ & upah tetap diimpor
      if (ktp) { if (ktp.length !== 16) catatan.push(`NIK KTP di file ${ktp.length} digit (${ktp}) — tidak disimpan, periksa file`); else if (ktp !== (lama.no_ktp ?? '')) { set.no_ktp = ktp; ubah.push(`NIK KTP ${lama.no_ktp || '—'} → ${ktp}`); } }
      const lahir = String(b.lahir ?? '').slice(0, 10);
      if (lahir) { if (!POLA_TGL.test(lahir)) catatan.push('Tanggal lahir tidak terbaca — tidak disimpan'); else if (lahir !== (lama.tgl_lahir ?? '')) { set.tgl_lahir = lahir; ubah.push(`Tgl lahir ${lama.tgl_lahir || '—'} → ${lahir}`); } }
      const upah = angka(b.upah);
      if (upah !== null && upah !== (lama[K.upah] === null || lama[K.upah] === undefined ? null : Number(lama[K.upah]))) { gaji[K.upah] = upah; ubah.push(`Upah BPJS ${lama[K.upah] == null ? 'ikut gaji' : rupiah(Number(lama[K.upah]))} → ${rupiah(upah)}`); }
      if (!ya(lama[K.ikut]) || lama.gid == null) { gaji[K.ikut] = 1; if (!ya(lama[K.ikut])) ubah.push('Status: tidak ikut → ikut'); }
      if (salah.length) { hasil.push({ baris: no, namaFile: nama, userId: kar.id, nama: kar.nama, nik: kar.nik, aksi: 'gagal', pesan: salah.join('; ') }); continue; }
      hasil.push({ baris: no, namaFile: nama, userId: kar.id, nama: kar.nama, nik: kar.nik, cara, perluKonfirmasi, kandidat, aksi: ubah.length ? 'ubah' : 'sama', perubahan: ubah, catatan });
      if (ubah.length || Object.keys(gaji).length) rencana.push({ uid: kar.id, nama: kar.nama, set, gaji, ubah });
    }
    // karyawan aktif yang tidak ada di file -> tidak ikut (opsional); JP dimatikan untuk semua (opsional, khusus TK)
    const tidakAda = m.nonaktifLain ? orang.filter((x) => !terpakai.has(x.id) && ya(x[K.ikut])) : [];
    const jpAktif = jenis === 'tk' && m.matikanJp ? orang.filter((x) => ya(x.ikut_jp)) : [];
    if (simpan) {
      await transaksi(async () => {
        for (const r of rencana) {
          const kg = Object.keys(r.gaji);
          if (kg.length) await exec(`INSERT INTO gaji_karyawan (user_id,gaji_pokok,${kg.join(',')},diubah_oleh) VALUES (?,0,${kg.map(() => '?').join(',')},?)
            ON DUPLICATE KEY UPDATE ${kg.map((k) => `${k}=VALUES(${k})`).join(', ')}, diubah_oleh=VALUES(diubah_oleh)`, [r.uid, ...kg.map((k) => r.gaji[k]), u.nama + ' (impor BPJS)']);
          const ku = Object.keys(r.set);
          if (ku.length) await exec(`UPDATE users SET ${ku.map((k) => k + '=?').join(', ')} WHERE id=?`, [...ku.map((k) => r.set[k]), r.uid]);
        }
        for (const x of tidakAda) await exec(`INSERT INTO gaji_karyawan (user_id,gaji_pokok,${K.ikut},diubah_oleh) VALUES (?,0,0,?) ON DUPLICATE KEY UPDATE ${K.ikut}=0, diubah_oleh=VALUES(diubah_oleh)`, [x.id, u.nama + ' (impor BPJS)']);
        for (const x of jpAktif) await exec(`INSERT INTO gaji_karyawan (user_id,gaji_pokok,ikut_jp,diubah_oleh) VALUES (?,0,0,?) ON DUPLICATE KEY UPDATE ikut_jp=0, diubah_oleh=VALUES(diubah_oleh)`, [x.id, u.nama + ' (impor BPJS)']);
        for (const r of rencanaLain) {
          const data = { ...r.set, diubah_oleh: (u.nama + ' (impor BPJS)').slice(0, 150) }, k = Object.keys(data);
          if (r.id) await exec(`UPDATE bpjs_peserta_lain SET ${k.map((x) => x + '=?').join(', ')} WHERE id=?`, [...Object.values(data), r.id]);
          else await exec(`INSERT INTO bpjs_peserta_lain (jenis, ${k.join(', ')}) VALUES (?, ${k.map(() => '?').join(', ')})`, [jenis, ...Object.values(data)]);
        }
      });
      await logAksi(u.id, 'impor_bpjs', `${K.nama}: ${rencana.length} karyawan diperbarui${rencanaLain.length ? `, ${rencanaLain.length} peserta bukan karyawan` : ''}${tidakAda.length ? `, ${tidakAda.length} diset tidak ikut` : ''}${jpAktif.length ? `, JP dimatikan untuk ${jpAktif.length}` : ''}`);
      for (const r of rencana) await logAksi(u.id, 'ubah_bpjs', `${K.nama} ${r.nama} (impor): ${r.ubah.join('; ')}`.slice(0, 1000));
      for (const r of rencanaLain) await logAksi(u.id, 'ubah_bpjs', `${K.nama} non-karyawan ${r.nama} (impor): ${r.ubah.join('; ')}`.slice(0, 1000));
    }
    return { hasil, jumlahUbah: rencana.length + rencanaLain.length, tidakAda: tidakAda.map((x) => x.nama), jpDimatikan: jpAktif.length, disimpan: simpan,
      pilihan: orang.map((x) => ({ id: x.id, nama: x.nama, nik: x.nik })) };
  },
};

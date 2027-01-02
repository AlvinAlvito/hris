/* Status pengajuan milik karyawan untuk kartu geser di Beranda (di atas menu Layanan).
   Berisi pengajuan yang masih berjalan + yang sudah diputus / selesai dalam 7 hari terakhir, supaya karyawan tidak perlu
   bolak-balik bertanya ke Finance / HC. Urutan: Pengajuan Dana, Refund, Cashback dulu, lalu cuti, izin, dinas, lembur, dll. */
import { q } from '@/lib/db';
import { labelJenis, labelKet, need } from '@/lib/aturan';
import type { KumpulanAksi } from '../daftar';

/* label status versi pendek agar muat di kartu HP (label lengkap tetap di halaman detail) */
const PENDEK: Record<string, string> = {
  draf: 'Draf', menunggu_atasan: 'Menunggu atasan', ditolak_atasan: 'Ditolak atasan', dikirim: 'Dikirim ke Finance', verifikasi: 'Diverifikasi Finance',
  revisi: 'Perlu revisi', direktur: 'Menunggu Direktur', pencairan: 'Menunggu pencairan', lpj: 'Cair · buat LPJ', lpj_review: 'LPJ ditinjau',
  selesai: 'Selesai', ditolak: 'Ditolak Finance',
};
const HARI_SELESAI = 7, MAKS_KEUANGAN = 8, MAKS_LAIN = 8;
/* nada: proses (sedang berjalan) · aksi (perlu tindakan pengaju) · ok (disetujui / selesai) · tolak (ditolak) */
type Nada = 'proses' | 'aksi' | 'ok' | 'tolak';
type Kartu = { kunci: string; grup: 'keuangan' | 'lain'; jenis: string; nama: string; status: string; nada: Nada; tautan: string; waktu: string };

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tgl = (t: unknown) => { const x = String(t ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? `${Number(x.slice(8))} ${BULAN[Number(x.slice(5, 7)) - 1]}` : ''; };
const rentang = (a: unknown, b: unknown) => (String(a).slice(0, 10) === String(b ?? a).slice(0, 10) ? tgl(a) : `${tgl(a)} – ${tgl(b)}`);
const rupiah = (n: unknown) => 'Rp' + Math.round(Number(n ?? 0)).toLocaleString('id-ID');
const waktu = (v: unknown) => String(v ?? '');
/* status HC (cuti, izin, pengajuan absen) */
function nadaHc(s: string): Nada { return s === 'Disetujui' ? 'ok' : /^Ditolak/.test(s) ? 'tolak' : 'proses'; }
function labelHc(s: string) { return s === 'Menunggu HR' || s === 'Menunggu' ? 'Menunggu' : s === 'Menunggu Rekomendasi' ? 'Menunggu atasan' : /^Ditolak/.test(s) ? 'Ditolak' : s; }

export const aksiBerandaPengajuan: KumpulanAksi = {
  async beranda_pengajuan() {
    const u = await need();
    const kartu: Kartu[] = [];

    // Pengajuan Dana
    for (const d of await q(`SELECT id, nama_kebutuhan, total, status, updated_at FROM dana_pengajuan WHERE user_id=? AND status<>'batal'
        AND (status NOT IN ('selesai','ditolak','ditolak_atasan','draf') OR updated_at >= DATE_SUB(NOW(), INTERVAL ${HARI_SELESAI} DAY))
        ORDER BY updated_at DESC LIMIT ${MAKS_KEUANGAN}`, [u.id])) {
      const s = String(d.status);
      kartu.push({ kunci: 'dana' + d.id, grup: 'keuangan', jenis: 'Pengajuan Dana', nama: `${d.nama_kebutuhan || 'Tanpa nama'} · ${rupiah(d.total)}`,
        status: PENDEK[s] ?? s, nada: s === 'selesai' ? 'ok' : /ditolak/.test(s) ? 'tolak' : ['revisi', 'lpj', 'draf'].includes(s) ? 'aksi' : 'proses',
        tautan: `/dana?id=${d.id}`, waktu: waktu(d.updated_at) });
    }
    // Refund & Cashback
    for (const k of await q(`SELECT id, jenis, penerima_nama, sekolah, kompetisi, nominal, status, updated_at FROM klaim_pengajuan WHERE user_id=? AND status<>'batal'
        AND (status NOT IN ('selesai','ditolak','draf') OR updated_at >= DATE_SUB(NOW(), INTERVAL ${HARI_SELESAI} DAY))
        ORDER BY updated_at DESC LIMIT ${MAKS_KEUANGAN}`, [u.id])) {
      const s = String(k.status), refund = k.jenis === 'refund';
      const siapa = refund ? [k.penerima_nama, k.kompetisi].filter(Boolean).join(' · ') : k.sekolah || k.penerima_nama;
      kartu.push({ kunci: 'klaim' + k.id, grup: 'keuangan', jenis: refund ? 'Pengajuan Refund' : 'Pengajuan Cashback', nama: `${siapa || 'Tanpa nama'} · ${rupiah(k.nominal)}`,
        status: s === 'pencairan' ? 'Menunggu transfer' : PENDEK[s] ?? s, nada: s === 'selesai' ? 'ok' : s === 'ditolak' ? 'tolak' : ['revisi', 'draf'].includes(s) ? 'aksi' : 'proses',
        tautan: `/${refund ? 'refund' : 'cashback'}?id=${k.id}`, waktu: waktu(k.updated_at) });
    }

    const baru = `tgl_putusan >= DATE_SUB(NOW(), INTERVAL ${HARI_SELESAI} DAY)`;
    // Cuti
    for (const c of await q(`SELECT id, jenis, mulai, selesai, hari, status, created_at, tgl_putusan FROM cuti WHERE user_id=?
        AND (status='Menunggu' OR (status IN ('Disetujui','Ditolak') AND ${baru})) ORDER BY COALESCE(tgl_putusan, created_at) DESC LIMIT ${MAKS_LAIN}`, [u.id]))
      kartu.push({ kunci: 'cuti' + c.id, grup: 'lain', jenis: c.jenis, nama: `${rentang(c.mulai, c.selesai)} · ${c.hari} hari`, status: labelHc(c.status), nada: nadaHc(c.status),
        tautan: '/pengajuan', waktu: waktu(c.tgl_putusan ?? c.created_at) });
    // Izin, sakit, WFH, dinas luar kota, setengah hari
    for (const k of await q(`SELECT id, tanggal, jenis, sesi, status, created_at, tgl_putusan FROM ketidakhadiran WHERE user_id=?
        AND (status IN ('Menunggu HR','Menunggu Rekomendasi') OR (status NOT IN ('Dibatalkan') AND ${baru})) ORDER BY COALESCE(tgl_putusan, created_at) DESC LIMIT ${MAKS_LAIN}`, [u.id]))
      kartu.push({ kunci: 'ket' + k.id, grup: 'lain', jenis: labelKet(k.jenis), nama: `${tgl(k.tanggal)}${k.sesi ? ` · sesi ${k.sesi}` : ''}`, status: labelHc(k.status), nada: nadaHc(k.status),
        tautan: '/pengajuan', waktu: waktu(k.tgl_putusan ?? k.created_at) });
    // Lembur, lupa clock in/out, izin terlambat, pulang lebih awal
    for (const p of await q(`SELECT id, tanggal, jenis, jam_mulai, menit, status, created_at, tgl_putusan FROM pengajuan WHERE user_id=?
        AND (status IN ('Menunggu HR','Menunggu Rekomendasi') OR (status NOT IN ('Dibatalkan') AND ${baru})) ORDER BY COALESCE(tgl_putusan, created_at) DESC LIMIT ${MAKS_LAIN}`, [u.id])) {
      const det = p.jenis === 'lembur' && Number(p.menit) ? ` · ${Math.floor(Number(p.menit) / 60)}j ${Number(p.menit) % 60}m` : p.jam_mulai ? ` · ${String(p.jam_mulai).slice(0, 5)}` : '';
      kartu.push({ kunci: 'pj' + p.id, grup: 'lain', jenis: labelJenis(p.jenis), nama: `${tgl(p.tanggal)}${det}`, status: labelHc(p.status), nada: nadaHc(p.status),
        tautan: '/pengajuan', waktu: waktu(p.tgl_putusan ?? p.created_at) });
    }

    // dalam tiap grup: yang perlu tindakan dulu, lalu yang berjalan, lalu yang sudah diputus; terbaru lebih dulu
    const urutNada: Record<Nada, number> = { aksi: 0, proses: 1, tolak: 2, ok: 3 };
    const urut = (a: Kartu, b: Kartu) => urutNada[a.nada] - urutNada[b.nada] || b.waktu.localeCompare(a.waktu);
    const keu = kartu.filter((x) => x.grup === 'keuangan').sort(urut).slice(0, MAKS_KEUANGAN);
    const lain = kartu.filter((x) => x.grup === 'lain').sort(urut).slice(0, MAKS_LAIN);
    return { item: [...keu, ...lain], hariSelesai: HARI_SELESAI };
  },
};

'use client';
/* Aturan & Kebijakan (HC / Super Admin): semua aturan yang dipakai sistem di satu tempat — absensi & jam kerja, potongan gaji,
   lembur, cuti & dinas, BPJS & slip. Setiap perubahan tercatat (siapa, kapan, nilai lama → baru). */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { rentangPeriodeGaji, rupiah, todayStr } from '@/lib/klien/format';

type Data = Record<string, any>;
const TAB: [string, string, string, string[]][] = [
  ['absen', 'fingerprint', 'Absensi & Jam Kerja', ['toleransi', 'tanggal_mulai_hris', 'libur_nasional_aktif', 'batas_jam_terbuka', 'wajib_foto', 'titik_awal_oleh_admin', 'min_jarak_default', 'rekomendasi_atasan']],
  ['potong', 'receipt', 'Potongan Gaji', ['periode_tutup', 'telat_bebas_menit', 'telat_blok_menit', 'telat_denda', 'potong_izin_persen', 'potong_alpa_persen', 'potong_sakit_persen', 'potong_batas_tkeh']],
  ['lembur', 'alarm-clock', 'Lembur', ['lembur_jam_pertama', 'lembur_jam_berikut', 'lembur_minggu', 'lembur_event_onsite', 'lembur_event_rumah', 'lembur_maks_jam', 'lembur_min_menit']],
  ['cuti', 'plane', 'Cuti & Dinas', ['jatah_default', 'dlk_kompensasi', 'dlk_kompensasi_minggu']],
  ['bpjs', 'shield-check', 'BPJS & Slip', ['bpjs_kes_p', 'bpjs_kes_k', 'bpjs_kes_batas', 'jht_p', 'jht_k', 'jkk', 'jkm', 'jp_p', 'jp_k', 'jp_batas', 'bpjs_npp', 'bpjs_kes_kode', 'slip_catatan']],
];
const HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const durasi = (a: string, b: string) => { const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); return h2 * 60 + m2 - (h1 * 60 + m1); };
const angkaRp = (x: unknown) => { const n = parseInt(String(x ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : 0; };

export default function Aturan() {
  const { galat, toast, setSettings } = useAplikasi();
  const [tab, setTab] = useState('absen');
  const [d, setD] = useState<Data | null>(null), [v, setV] = useState<Data>({}), [jk, setJk] = useState<Data>({});
  const [riwayat, setRiwayat] = useState<Data[] | null>(null), [kirim, setKirim] = useState(false), [mulaiJk, setMulaiJk] = useState('');
  const muat = useCallback(() => {
    api<Data>('kb_ambil', {}, true).then((x) => { setD(x); setV(x.nilai); setJk(x.jadwalKerja); setMulaiJk(''); }).catch(galat);
    api<Data[]>('kb_riwayat', {}, true).then(setRiwayat).catch(() => setRiwayat([]));
  }, [galat]);
  useEffect(() => { muat(); }, [muat]);
  useEffect(() => { const t = new URLSearchParams(window.location.search).get('tab'); if (t && TAB.some((x) => x[0] === t)) setTab(t); }, []);
  if (!d) return <div className="card"><div className="skel" style={{ height: 320 }} /></div>;

  const kunci = TAB.find((t) => t[0] === tab)![3];
  const berubah = kunci.some((k) => String(v[k]) !== String(d.nilai[k])) || (tab === 'absen' && (JSON.stringify(jk) !== JSON.stringify(d.jadwalKerja) || !!mulaiJk));
  const set = (k: string, x: unknown) => setV((y) => ({ ...y, [k]: x }));
  const simpan = async () => {
    setKirim(true);
    try {
      const r = await api<{ pesan: string; settings: Data; ubah?: string[] }>('kb_simpan', { nilai: Object.fromEntries(kunci.map((k) => [k, v[k]])), ...(tab === 'absen' ? { jadwalKerja: jk, jadwalMulai: mulaiJk } : {}) });
      setSettings(r.settings as any); toast(r.pesan); muat();
    } catch (e) { galat(e); }
    setKirim(false);
  };
  const bawaan = () => setV((y) => ({ ...y, ...Object.fromEntries(kunci.map((k) => [k, d.bawaan[k]])) }));
  const p = { v, set, d };

  return (<>
    <div className="card"><h3 style={{ margin: 0 }}><Ikon n="scale" />Aturan & Kebijakan</h3>
      <div className="tiny muted" style={{ marginTop: 4 }}>Semua aturan yang dipakai HRIS ada di sini: absensi, potongan gaji, lembur, cuti, dan BPJS. Perubahan langsung berlaku untuk
        perhitungan berikutnya (slip yang sudah <b>final</b> tidak berubah) dan tercatat di Riwayat Perubahan di bawah.</div></div>
    <div className="seg at-tab" style={{ marginBottom: 12 }}>{TAB.map(([k, ic, t]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ikon n={ic} />{t}</button>)}</div>

    <div className="card at-isi">
      {tab === 'absen' && <TabAbsen {...p} jk={jk} setJk={setJk} mulai={mulaiJk} setMulai={setMulaiJk} terjadwal={d.jadwalTerjadwal ?? []} sekarang={d.jadwalKerja}
        batal={(m) => api<{ pesan: string }>('kb_batal_jadwal', { mulai: m }).then((r) => { toast(r.pesan); muat(); }).catch(galat)} />}
      {tab === 'potong' && <TabPotong {...p} />}
      {tab === 'lembur' && <TabLembur {...p} />}
      {tab === 'cuti' && <TabCuti {...p} />}
      {tab === 'bpjs' && <TabBpjs {...p} />}
      <div className="at-aksi">
        <button className="btn ghost" onClick={bawaan}><Ikon n="undo-2" />Isi nilai bawaan</button>
        <button className="btn" disabled={kirim || !berubah} onClick={simpan}><Ikon n="check" />{kirim ? 'Menyimpan…' : berubah ? 'Simpan perubahan' : 'Tidak ada perubahan'}</button>
      </div>
    </div>

    <div className="card"><h3><Ikon n="history" />Riwayat Perubahan Aturan</h3>
      {!riwayat ? <div className="skel" style={{ height: 80 }} /> : !riwayat.length ? <div className="tiny muted">Belum ada perubahan tercatat.</div>
        : <ul className="at-riwayat">{riwayat.map((r) => <li key={r.id}><small>{String(r.waktu).slice(0, 16).replace('T', ' ')} · <b>{r.oleh}</b></small>
          <span>{String(r.isi).split('; ').map((x, i) => <div key={i}>{x}</div>)}</span></li>)}</ul>}
    </div>
  </>);
}

type P = { v: Data; set: (k: string, x: unknown) => void; d: Data };
function Angka({ v, set, k, label, ket, rp, satuan, langkah }: { v: Data; set: P['set']; k: string; label: string; ket?: ReactNode; rp?: boolean; satuan?: string; langkah?: string }) {
  return (<div><label>{label}</label>
    <div className="at-isian">{rp && <span>Rp</span>}
      <input inputMode={langkah ? 'decimal' : 'numeric'} value={rp ? (v[k] === '' ? '' : angkaRp(v[k]).toLocaleString('id-ID')) : v[k] ?? ''}
        onChange={(e) => set(k, rp ? (e.target.value.replace(/\D/g, '') === '' ? '' : angkaRp(e.target.value)) : e.target.value)} />{satuan && <span>{satuan}</span>}</div>
    {ket && <div className="tiny muted" style={{ marginTop: 3 }}>{ket}</div>}</div>);
}
function Saklar({ v, set, k, judul, ket }: { v: Data; set: P['set']; k: string; judul: string; ket: ReactNode }) {
  const on = !!v[k];
  return <div className="switch"><div><b>{judul}</b><div className="tiny muted">{ket}</div></div>
    <div className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} tabIndex={0} onClick={() => set(k, !on)}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(k, !on); } }} /></div>;
}

/* ---------------- absensi & jam kerja ---------------- */
const ringkasJadwal = (j: Data) => {
  const teks = [1, 2, 3, 4, 5, 6, 7].map((h) => (j[h] ? `${j[h][0]}–${j[h][1]}` : 'libur'));
  const grup: string[] = [];
  for (let a = 0; a < 7;) { let b = a; while (b + 1 < 7 && teks[b + 1] === teks[a]) b++; grup.push(`${HARI[a + 1]}${b > a ? '–' + HARI[b + 1] : ''} ${teks[a]}`); a = b + 1; }
  return grup.join(' · ');
};
const tglPanjang = (t: string) => new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
function TabAbsen({ v, set, jk, setJk, mulai, setMulai, terjadwal, sekarang, batal }: P & { jk: Data; setJk: (f: (x: Data) => Data) => void; mulai: string; setMulai: (x: string) => void;
  terjadwal: { mulai: string; jadwal: Data }[]; sekarang: Data; batal: (mulai: string) => void }) {
  const besok = new Date(Date.now() + 864e5 + 7 * 36e5).toISOString().slice(0, 10);
  const [ingat, setIngat] = useState<Data>({});
  const ubah = (h: number, i: 0 | 1, x: string) => setJk((y) => ({ ...y, [h]: i === 0 ? [x, y[h][1]] : [y[h][0], x] }));
  const saklar = (h: number) => setJk((y) => { if (y[h]) { setIngat((g) => ({ ...g, [h]: y[h] })); return { ...y, [h]: null }; } return { ...y, [h]: ingat[h] ?? ['08:00', '17:00'] }; });
  const total = [1, 2, 3, 4, 5, 6, 7].reduce((n, h) => n + (jk[h] ? Math.max(0, durasi(jk[h][0], jk[h][1])) : 0), 0);
  return (<>
    <h3 style={{ marginTop: 0 }}><Ikon n="clock" />Jam kerja per hari</h3>
    <div className="tiny muted" style={{ marginBottom: 8 }}>Untuk karyawan berpola jam <b>Tetap</b>. Hari yang dimatikan menjadi libur mingguan (tidak wajib absen, tidak dihitung hari kerja / cuti).</div>
    <div className="jk-tabel">{[1, 2, 3, 4, 5, 6, 7].map((h) => {
      const j = jk[h], m = j ? durasi(j[0], j[1]) : 0;
      return (<div key={h} className={'jk-baris' + (j ? '' : ' libur')}>
        <div className="jk-hari"><div className={'sw' + (j ? ' on' : '')} role="switch" aria-checked={!!j} tabIndex={0} onClick={() => saklar(h)}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); saklar(h); } }} /><b>{HARI[h]}</b></div>
        {j ? (<><input type="time" value={j[0]} onChange={(e) => ubah(h, 0, e.target.value)} aria-label={'Jam masuk ' + HARI[h]} /><span className="muted">–</span>
          <input type="time" value={j[1]} onChange={(e) => ubah(h, 1, e.target.value)} aria-label={'Jam pulang ' + HARI[h]} />
          <span className={'badge ' + (m > 0 ? 'b-gray' : 'b-red')}>{m > 0 ? `${Math.floor(m / 60)}j${m % 60 ? ` ${m % 60}m` : ''}` : 'jam salah'}</span></>)
          : <span className="badge b-gray jk-libur">Libur</span>}</div>);
    })}</div>
    <div className="jk-berlaku">
      <label className="jk-cek"><input type="checkbox" checked={!!mulai} onChange={(e) => { if (e.target.checked) setMulai(terjadwal[0]?.mulai ?? besok); else { setMulai(''); setJk(() => sekarang); } }} />
        Jadwalkan: jam kerja di atas baru berlaku mulai tanggal tertentu</label>
      {mulai && <><input type="date" min={besok} value={mulai} onChange={(e) => setMulai(e.target.value)} />
        <span className="tiny muted">Hari sebelum tanggal ini tetap memakai jam kerja lama (keterlambatan, kapasitas beban kerja, dll. tidak ikut berubah).</span></>}
    </div>
    {terjadwal.length > 0 && <div className="jk-jadwal">{terjadwal.map((x) => (
      <div key={x.mulai} className="note jk-jadwal-item"><Ikon n="calendar-days" /><div><b>Jam kerja baru mulai {tglPanjang(x.mulai)}</b><div className="tiny">{ringkasJadwal(x.jadwal)}</div>
        <div className="tiny muted">Sekarang: {ringkasJadwal(sekarang)}</div></div>
        <button className="btn ghost sm auto" onClick={() => { setJk(() => x.jadwal); setMulai(x.mulai); }}><Ikon n="pencil" />Ubah</button>
        <button className="btn ghost sm auto" onClick={() => batal(x.mulai)}><Ikon n="x" />Batalkan</button></div>))}</div>}
    <div className="note" style={{ marginTop: 10 }}>Total <b>{Math.floor(total / 60)} jam{total % 60 ? ` ${total % 60} menit` : ''}</b> per minggu · {[1, 2, 3, 4, 5, 6, 7].filter((h) => jk[h]).length} hari kerja</div>
    <h3><Ikon n="fingerprint" />Absensi</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="toleransi" label="Toleransi keterlambatan" satuan="menit" ket="Masuk lewat dari jam masuk + toleransi dicatat terlambat." />
      <Angka v={v} set={set} k="batas_jam_terbuka" label="Batas lupa clock out" satuan="jam" ket="Lewat sekian jam sejak clock in tanpa clock out dicatat lupa clock out." />
      <Angka v={v} set={set} k="min_jarak_default" label="Jarak minimum mode lapangan" satuan="km" langkah="0.1" ket="Bawaan untuk karyawan mode Lapangan." />
      <div><label>Tanggal mulai pemakaian HRIS</label><input type="date" value={v.tanggal_mulai_hris ?? ''} onChange={(e) => set('tanggal_mulai_hris', e.target.value)} />
        <div className="tiny muted" style={{ marginTop: 3 }}>Hari sebelumnya tidak dihitung hadir maupun alpa.</div></div>
    </div>
    <Saklar v={v} set={set} k="libur_nasional_aktif" judul="Libur nasional & cuti bersama" ket="Tanggal di Kalender Libur tidak dihitung hari kerja" />
    <Saklar v={v} set={set} k="wajib_foto" judul="Wajib foto saat absen" ket="Foto hanya dari kamera langsung" />
    <Saklar v={v} set={set} k="titik_awal_oleh_admin" judul="Titik awal lapangan hanya diatur HC" ket="Karyawan lapangan tidak bisa mengubah titik awalnya sendiri" />
    <Saklar v={v} set={set} k="rekomendasi_atasan" judul="Rekomendasi atasan sebelum HC" ket="Pengajuan karyawan direkomendasikan atasan dulu, lalu diputus HC" />
  </>);
}

/* ---------------- potongan gaji ---------------- */
function TabPotong({ v, set }: P) {
  const [tk, setTk] = useState(600000), [hk, setHk] = useState(22);
  const bebas = +v.telat_bebas_menit || 0, blok = Math.max(1, +v.telat_blok_menit || 1), denda = angkaRp(v.telat_denda);
  const dendaTelat = (m: number) => (m <= bebas ? 0 : Math.ceil((m - bebas) / blok) * denda);
  const perHari = hk > 0 ? tk / hk : 0;
  const tutup = Math.min(28, Math.max(1, +v.periode_tutup || 26)), contohPeriode = todayStr().slice(0, 7);
  return (<>
    <h3 style={{ marginTop: 0 }}><Ikon n="calendar" />Periode gaji</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="periode_tutup" label="Tanggal tutup periode" ket={<>Periode {contohPeriode.split('-').reverse().join('/')}: <b>{rentangPeriodeGaji(contohPeriode, tutup)}</b>. Dipakai payroll & semua rekap Excel Finance.</>} />
    </div>
    <h3><Ikon n="alarm-clock" />Potongan keterlambatan</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="telat_bebas_menit" label="Tanpa potongan sampai" satuan="menit" />
      <Angka v={v} set={set} k="telat_denda" label="Potongan" rp />
      <Angka v={v} set={set} k="telat_blok_menit" label="Untuk setiap" satuan="menit berikutnya" />
    </div>
    <div className="note tiny" style={{ marginTop: 8 }}>Dihitung per hari terlambat. Contoh: {[15, 25, 45, 70, 120].map((m) => `${m} menit = ${rupiah(dendaTelat(m))}`).join(' · ')}</div>
    <h3><Ikon n="user-x" />Potongan ketidakhadiran</h3>
    <div className="tiny muted" style={{ marginBottom: 6 }}>Per hari = tunjangan kehadiran ÷ hari kerja periode, dikali persentase berikut.</div>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="potong_izin_persen" label="Izin" satuan="% per hari" />
      <Angka v={v} set={set} k="potong_alpa_persen" label="Alpa / tanpa keterangan" satuan="% per hari" />
      <Angka v={v} set={set} k="potong_sakit_persen" label="Sakit" satuan="% per hari" />
    </div>
    <Saklar v={v} set={set} k="potong_batas_tkeh" judul="Total potongan maksimal sebesar tunjangan kehadiran"
      ket="Bila aktif, potongan keterlambatan + ketidakhadiran tidak pernah melebihi tunjangan kehadiran (gaji pokok tidak ikut terpotong)" />
    <div className="note tiny" style={{ marginTop: 10 }}>
      <b>Simulasi</b> — tunjangan kehadiran <input className="at-mini" inputMode="numeric" value={tk.toLocaleString('id-ID')} onChange={(e) => setTk(angkaRp(e.target.value))} />,
      {' '}hari kerja <input className="at-mini" style={{ width: 56 }} inputMode="numeric" value={hk} onChange={(e) => setHk(angkaRp(e.target.value))} />:
      {' '}per hari {rupiah(Math.round(perHari))} · izin 1 hari {rupiah(Math.round(perHari * (+v.potong_izin_persen || 0) / 100))}
      {' '}· alpa 1 hari {rupiah(Math.round(perHari * (+v.potong_alpa_persen || 0) / 100))} · sakit 1 hari {rupiah(Math.round(perHari * (+v.potong_sakit_persen || 0) / 100))}
      {v.potong_batas_tkeh && <> · paling banyak {rupiah(tk)} per periode</>}</div>
  </>);
}

/* ---------------- lembur ---------------- */
function TabLembur({ v, set }: P) {
  const maks = Math.max(1, +v.lembur_maks_jam || 8), a = angkaRp(v.lembur_jam_pertama), b = angkaRp(v.lembur_jam_berikut);
  const biasa = (j: number) => { const x = Math.min(j, maks); return Math.round(x <= 1 ? x * a : a + (x - 1) * b); };
  return (<>
    <h3 style={{ marginTop: 0 }}><Ikon n="alarm-clock" />Tarif lembur</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="lembur_jam_pertama" label="Senin–Sabtu — jam pertama" rp />
      <Angka v={v} set={set} k="lembur_jam_berikut" label="Senin–Sabtu — per jam berikutnya" rp />
      <Angka v={v} set={set} k="lembur_maks_jam" label="Maksimal per lembur" satuan="jam" ket="Pengajuan lebih lama ditolak; data lama dibayar sebatas ini. Driver (diatur di Payroll → Data gaji) tanpa batas." />
      <Angka v={v} set={set} k="lembur_minggu" label="Minggu — lembur biasa" rp satuan="/jam" />
      <Angka v={v} set={set} k="lembur_event_onsite" label="Minggu — event online di kantor" rp satuan="/jam" />
      <Angka v={v} set={set} k="lembur_event_rumah" label="Minggu — event online di rumah" rp satuan="/jam" />
      <Angka v={v} set={set} k="lembur_min_menit" label="Kelebihan jam tercatat lembur di absensi" satuan="menit" ket="Hanya penanda di rekap absensi; yang dibayar tetap pengajuan lembur yang disetujui." />
    </div>
    <div className="note tiny" style={{ marginTop: 10 }}>Karyawan memilih lokasi (rumah / kantor) dan, untuk hari Minggu, lembur biasa atau event online saat mengajukan. Aturan hari Minggu &amp; driver berlaku untuk lembur tanggal 27 Nov 2026 ke atas.
      Lembur dibayar di periode gaji tanggal <b>disetujui</b>.<br />
      Contoh: biasa 1 jam = {rupiah(biasa(1))} · 3 jam = {rupiah(biasa(3))} · 10 jam (dibatasi {maks} jam) = {rupiah(biasa(10))} · di kantor 4 jam = {rupiah(Math.min(4, maks) * angkaRp(v.lembur_event_onsite))}
      {' '}· di rumah 4 jam = {rupiah(Math.min(4, maks) * angkaRp(v.lembur_event_rumah))} · Minggu biasa 4 jam = {rupiah(Math.min(4, maks) * angkaRp(v.lembur_minggu))}</div>
  </>);
}

/* ---------------- cuti & dinas ---------------- */
function TabCuti({ v, set }: P) {
  return (<>
    <h3 style={{ marginTop: 0 }}><Ikon n="plane" />Cuti & dinas luar kota</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="jatah_default" label="Jatah cuti tahunan default" satuan="hari" ket="Untuk karyawan baru; jatah per orang tetap bisa diubah di Edit Karyawan. Hak cuti aktif setelah 12 bulan kerja. Mulai 2027 jatah kembali penuh tiap 1 Januari; tahun pertama berhak mendapat jatah sesuai sisa bulan (mis. bulan kerja ke-13 jatuh Juli = 6 hari)." />
      <Angka v={v} set={set} k="dlk_kompensasi" label="Kompensasi dinas luar kota" rp satuan="/hari" ket="Senin–Sabtu & tanggal merah. Dipakai di Laporan Dinas Luar Kota dan rekap Excel Finance." />
      <Angka v={v} set={set} k="dlk_kompensasi_minggu" label="Kompensasi dinas luar kota hari Minggu" rp satuan="/hari" ket="Khusus hari dinas yang jatuh pada hari Minggu." />
    </div>
  </>);
}

/* ---------------- BPJS & slip ---------------- */
function TabBpjs({ v, set }: P) {
  return (<>
    <div className="warn">Nilai bawaan mengikuti aturan per September 2026. Batas upah Jaminan Pensiun diperbarui BPJS setiap Maret — periksa ulang setiap tahun.</div>
    <h3>BPJS Kesehatan</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="bpjs_kes_p" label="Perusahaan" satuan="%" langkah="0.01" /><Angka v={v} set={set} k="bpjs_kes_k" label="Karyawan" satuan="%" langkah="0.01" />
      <Angka v={v} set={set} k="bpjs_kes_batas" label="Batas upah" rp /></div>
    <h3>BPJS Ketenagakerjaan</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <Angka v={v} set={set} k="jht_p" label="JHT perusahaan" satuan="%" langkah="0.01" /><Angka v={v} set={set} k="jht_k" label="JHT karyawan" satuan="%" langkah="0.01" />
      <Angka v={v} set={set} k="jkk" label="JKK" satuan="%" langkah="0.01" ket="0,24–1,74% sesuai tingkat risiko" /><Angka v={v} set={set} k="jkm" label="JKM" satuan="%" langkah="0.01" />
      <Angka v={v} set={set} k="jp_p" label="Jaminan Pensiun perusahaan" satuan="%" langkah="0.01" /><Angka v={v} set={set} k="jp_k" label="Jaminan Pensiun karyawan" satuan="%" langkah="0.01" />
      <Angka v={v} set={set} k="jp_batas" label="Batas upah Jaminan Pensiun" rp /></div>
    <h3>Identitas badan usaha</h3>
    <div className="grid-3" style={{ gap: 12 }}>
      <div><label>NPP BPJS Ketenagakerjaan</label><input value={v.bpjs_npp ?? ''} maxLength={30} onChange={(e) => set('bpjs_npp', e.target.value)} placeholder="mis. 23396902" /></div>
      <div><label>Kode badan usaha BPJS Kesehatan</label><input value={v.bpjs_kes_kode ?? ''} maxLength={30} onChange={(e) => set('bpjs_kes_kode', e.target.value)} /></div></div>
    <div className="tiny muted" style={{ marginTop: 4 }}>Ditampilkan di rekap Excel menu BPJS. Kepesertaan & upah BPJS per karyawan diatur di menu <a href="/bpjs">BPJS</a>.</div>
    <h3>Slip gaji</h3>
    <label>Catatan kaki slip gaji</label><input value={v.slip_catatan ?? ''} maxLength={255} onChange={(e) => set('slip_catatan', e.target.value)} />
  </>);
}

'use client';
/* Proyek & Tugas (ala Notion): database to-do dengan tampilan Per Proyek, Board, Tabel, dan daftar Proyek.
   Staff melihat to-do miliknya; Supervisor / HC / Super Admin melihat timnya, membuat proyek, dan memberi tugas.
   Data to-do sama dengan Pekerjaan Saya (log kerja), jadi Beban Kerja tetap konsisten. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useAplikasi } from '@/components/Aplikasi';
import { Avatar } from '@/components/Avatar';
import { Ikon } from '@/components/Ikon';
import { FormLog, NAMA_HARIAN, STATUS, jam, type Kategori, type Log } from '@/components/LogKerja';
import { api } from '@/lib/klien/api';
import { NAMA_BULAN, tglPendek } from '@/lib/klien/format';

type Tugas = Log & { userId: number; nama: string; foto: string; dept: string; milikSaya: boolean; bolehAtur: boolean; bolehKomentar: boolean; bolehHapus: boolean };
type Proyek = { id: number; nama: string; jalur: string; indukId: number | null; tingkat: number; ikon: string; status: string; statusLabel: string; prioritas: string; prioritasLabel: string; pemilikId: number; pemilik: string;
  pemilikFoto: string; untukSemua: boolean; mulai: string | null; selesai: string | null; ringkasan: string; total: number; tuntas: number; orang: number; menit: number; bolehUbah: boolean;
  progres: number | null; divisi: string };
type Orang = { id: number; nama: string; foto: string; dept: string; jabatan: string };
type Data = { tugas: Tugas[]; proyek: Proyek[]; orang: Orang[]; kategori: Kategori[]; divisi: string[]; perDivisi: Record<string, number>; kelola: boolean; admin: boolean; saya: number; catat: boolean;
  tim: boolean; hariIni: string; dari: string; terpotong: boolean };
type Tampilan = 'proyek' | 'board' | 'tabel' | 'daftar';
type Saring = { cari: string; orang: number; proyek: number; status: string; prioritas: string; periode: Periode; divisi: string; lingkup: 'tim' | 'saya' };

/* ---------- periode: 30 hari terakhir, per hari, per minggu (Senin–Minggu), per bulan, atau rentang tanggal ---------- */
type ModePeriode = '30' | 'hari' | 'minggu' | 'bulan' | 'rentang';
type Periode = { mode: ModePeriode; acuan: string; dari: string; sampai: string };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hariIniLokal = () => iso(new Date());
const geser = (t: string, n: number) => { const d = new Date(t + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
function rentangPeriode(p: Periode): { dari: string; sampai: string } | null {
  const a = p.acuan;
  if (p.mode === 'hari') return { dari: a, sampai: a };
  if (p.mode === 'minggu') { const senin = geser(a, -((new Date(a + 'T00:00:00').getDay() + 6) % 7)); return { dari: senin, sampai: geser(senin, 6) }; }
  if (p.mode === 'bulan') { const [y, m] = a.split('-').map(Number); return { dari: a.slice(0, 7) + '-01', sampai: iso(new Date(y, m, 0)) }; }
  if (p.mode === 'rentang') return p.dari && p.sampai && p.dari <= p.sampai ? { dari: p.dari, sampai: p.sampai } : null;
  return null;
}
const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
function labelPeriode(p: Periode) {
  const r = rentangPeriode(p);
  if (!r) return '';
  const d = (t: string) => new Date(t + 'T00:00:00'), b3 = (t: string) => NAMA_BULAN[d(t).getMonth()].slice(0, 3);
  if (p.mode === 'hari') return `${HARI_PENDEK[d(r.dari).getDay()]}, ${tglPendek(r.dari)}`;
  if (p.mode === 'bulan') return `${NAMA_BULAN[d(r.dari).getMonth()]} ${r.dari.slice(0, 4)}`;
  return `${d(r.dari).getDate()} ${b3(r.dari)}${r.dari.slice(0, 4) !== r.sampai.slice(0, 4) ? ' ' + r.dari.slice(0, 4) : ''} – ${tglPendek(r.sampai)}`;
}
function langkahPeriode(p: Periode, arah: number): string {
  if (p.mode === 'hari') return geser(p.acuan, arah);
  if (p.mode === 'minggu') return geser(p.acuan, arah * 7);
  const [y, m] = p.acuan.split('-').map(Number);
  return iso(new Date(y, m - 1 + arah, 1));
}
const MODE_PERIODE: [ModePeriode, string][] = [['30', '30 hari'], ['hari', 'Hari'], ['minggu', 'Minggu'], ['bulan', 'Bulan'], ['rentang', 'Tanggal']];
const LABEL_KINI: Record<string, string> = { hari: 'Hari ini', minggu: 'Minggu ini', bulan: 'Bulan ini' };

const TAMPILAN: [Tampilan, string, string][] = [['proyek', 'layers', 'Per Proyek'], ['board', 'kanban', 'Board'], ['tabel', 'table', 'Tabel'], ['daftar', 'folder-kanban', 'Proyek']];
const KUNCI = 'posi.proyek.tampilan';
/* urutan kolom Board mengikuti Notion: belum mulai → ditunda → dikerjakan → selesai */
const KOLOM = ['rencana', 'tertunda', 'proses', 'selesai'] as const;
const LABEL_ST: Record<string, string> = Object.fromEntries(STATUS);
const WARNA_ST: Record<string, string> = { rencana: 'abu', tertunda: 'pink', proses: 'biru', selesai: 'hijau' };
const PRIO: [string, string][] = [['', 'Kosong'], ['rendah', 'Rendah'], ['sedang', 'Sedang'], ['tinggi', 'Tinggi']];
const WARNA_PRIO: Record<string, string> = { rendah: 'hijau', sedang: 'kuning', tinggi: 'merah' };
const STATUS_PR: [string, string][] = [['backlog', 'Backlog'], ['rencana', 'Perencanaan'], ['berjalan', 'Berjalan'], ['ditunda', 'Ditunda'], ['selesai', 'Selesai'], ['batal', 'Dibatalkan']];
const WARNA_PR: Record<string, string> = { backlog: 'abu', rencana: 'ungu', berjalan: 'biru', ditunda: 'kuning', selesai: 'hijau', batal: 'merah' };
const WARNA_TAG = ['abu', 'coklat', 'oranye', 'kuning', 'hijau', 'biru', 'ungu', 'pink', 'merah'];
const warnaTag = (t: string) => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) % 997; return WARNA_TAG[h % WARNA_TAG.length]; };
const IKON_PILIH = ['🚀', '📚', '🎓', '🏫', '📣', '💼', '🧪', '🏆', '🛠️', '📊', '🤝', '🌱', '🏡', '💡', '🎯', '🗓️'];
const URUT_ST: Record<string, number> = { proses: 0, rencana: 1, tertunda: 2, selesai: 3 };
const URUT_PR: Record<string, number> = { tinggi: 0, sedang: 1, rendah: 2, '': 3 };
const tgl = (t?: string | null) => (t ? tglPendek(t) : '');
const ikonProyek = (p: { ikon?: string; id?: number }) => p.ikon || (p.id ? '📁' : '🗂️');

function Pil({ w, titik, children }: { w: string; titik?: boolean; children: ReactNode }) {
  return <span className={'nt-pil w-' + w}>{titik && <i className="nt-titik" />}{children}</span>;
}
function Orangnya({ nama, foto }: { nama: string; foto?: string }) {
  return <span className="nt-orang"><Avatar u={{ nama, foto }} ukuran={20} /><span>{nama}</span></span>;
}
const StatusPil = ({ s }: { s: string }) => <Pil w={WARNA_ST[s] ?? 'abu'} titik>{LABEL_ST[s] ?? s}</Pil>;
const PrioPil = ({ p }: { p: string }) => (p ? <Pil w={WARNA_PRIO[p]}>{PRIO.find((x) => x[0] === p)?.[1]}</Pil> : null);

export default function HalamanProyek() {
  const { galat, toast, bukaSheet, tutupSheet } = useAplikasi();
  const [d, setD] = useState<Data | null>(null);
  const [tampil, setTampil] = useState<Tampilan>('proyek');
  const [f, setF] = useState<Saring>({ cari: '', orang: 0, proyek: -1, status: '', prioritas: '', periode: { mode: '30', acuan: hariIniLokal(), dari: geser(hariIniLokal(), -6), sampai: hariIniLokal() }, divisi: '', lingkup: 'tim' });
  const [bukaFilter, setBukaFilter] = useState(false), [menuBaru, setMenuBaru] = useState(false);
  const dibuka = useRef(false);
  useEffect(() => { try { const t = localStorage.getItem(KUNCI) as Tampilan | null; if (t && TAMPILAN.some((x) => x[0] === t)) setTampil(t); } catch { /* */ } }, []);
  const pilihTampil = (t: Tampilan) => { setTampil(t); try { localStorage.setItem(KUNCI, t); } catch { /* */ } };
  const kunciPeriode = JSON.stringify(rentangPeriode(f.periode));
  const muat = useCallback(() => api<Data>('pr_data', { hari: 30, ...(JSON.parse(kunciPeriode) ?? {}), divisi: f.divisi, lingkup: f.lingkup }, true).then(setD).catch(galat),
    [kunciPeriode, f.divisi, f.lingkup, galat]);
  useEffect(() => { muat(); }, [muat]);

  const tugas = useMemo(() => {
    if (!d) return [];
    const c = f.cari.trim().toLowerCase();
    const dalam = f.proyek > 0 ? new Set([f.proyek, ...pohon(d).turunan(f.proyek)]) : null;   // proyek + seluruh sub proyeknya
    return d.tugas.filter((t) => (!f.orang || t.userId === f.orang) && (f.proyek < 0 || (dalam ? dalam.has(t.proyekId) : t.proyekId === 0)) && (!f.status || t.status === f.status)
      && (!f.prioritas || t.prioritas === f.prioritas) && (!c || [t.uraian, t.nama, t.proyek, t.kategori, t.keterangan].some((v) => String(v ?? '').toLowerCase().includes(c))));
  }, [d, f]);

  /* ---------- lembar (sheet) ---------- */
  const bukaTugas = useCallback((t: Tugas) => { if (d) bukaSheet(<DetailTugas awal={t} d={d} segarkan={muat} />, { besar: true, saatTutup: muat }); }, [d, bukaSheet, muat]);
  const refBuka = useRef<(p: Proyek) => void>(() => undefined);
  const bukaProyek = useCallback((p: Proyek) => { if (d) bukaSheet(<DetailProyek p={p} d={d} segarkan={muat} bukaTugas={bukaTugas} bukaProyek={(x) => refBuka.current(x)} />, { besar: true, saatTutup: muat }); }, [d, bukaSheet, muat, bukaTugas]);
  refBuka.current = bukaProyek;
  const tugasBaru = (awal: Partial<{ proyekId: number; status: string }> = {}) => {
    if (!d) return;
    setMenuBaru(false);
    if (d.kelola) bukaSheet(<FormTugas d={d} proyekId={awal.proyekId ?? (f.proyek > 0 ? f.proyek : 0)} selesai={() => { tutupSheet(); muat(); }} batal={tutupSheet} />);
    else catatSaya(awal);
  };
  const catatSaya = (awal: Partial<{ proyekId: number; status: string }> = {}) => {
    if (!d) return;
    setMenuBaru(false);
    bukaSheet(<><h3><Ikon n="plus" />Catat Pekerjaan</h3>
      <FormLog kategori={d.kategori} proyek={pilihanProyek(d)} hariIni={d.hariIni} awal={{ proyekId: awal.proyekId ?? 0, status: awal.status }}
        selesai={() => { tutupSheet(); muat(); }} batal={tutupSheet} /></>);
  };
  const proyekBaru = () => { if (!d) return; setMenuBaru(false); bukaSheet(<FormProyek d={d} selesai={() => { tutupSheet(); muat(); }} batal={tutupSheet} />); };

  // dari notifikasi: /proyek?tugas=ID atau /proyek?proyek=ID
  useEffect(() => {
    if (!d || dibuka.current) return;
    dibuka.current = true;
    const u = new URLSearchParams(window.location.search);
    const t = d.tugas.find((x) => x.id === Number(u.get('tugas'))), p = d.proyek.find((x) => x.id === Number(u.get('proyek')));
    if (t) bukaTugas(t); else if (p) bukaProyek(p);
  }, [d, bukaTugas, bukaProyek]);

  const aktifFilter = (f.orang ? 1 : 0) + (f.proyek >= 0 ? 1 : 0) + (f.status ? 1 : 0) + (f.prioritas ? 1 : 0);
  const bisaBaru = !!d && (d.kelola || d.catat);
  // HC / Super Admin: semua divisi ditampilkan berkelompok per divisi agar rapi
  const grup = !!d?.admin && !f.divisi && f.proyek < 0;
  const totalDivisi = d ? Object.values(d.perDivisi ?? {}).reduce((a, x) => a + x, 0) : 0;
  return (
    <div className="nt">
      <div className="nt-kepala">
        <div className="nt-judul"><span className="nt-ikon-besar"><Ikon n="check-check" /></span><h1>Proyek &amp; Tugas</h1></div>
        <p className="nt-sub">{!d ? 'Memuat…' : d.kelola ? 'To-do tim Anda per proyek. Buat proyek agar pekerjaan tim punya arah yang jelas.'
          : <>To-do Anda per proyek dari atasan. Catat pekerjaan baru lewat tombol <b>Baru</b> atau <Link href="/pekerjaan">Pekerjaan Saya</Link>.</>}</p>
      </div>

      <div className="nt-bar">
        <div className="nt-view">{TAMPILAN.map(([k, ic, t]) =>
          <button key={k} type="button" className={tampil === k ? 'on' : ''} onClick={() => pilihTampil(k)}><Ikon n={ic} />{t}</button>)}</div>
        <div className="nt-alat">
          <label className="nt-cari"><Ikon n="search" /><input value={f.cari} onChange={(e) => setF((x) => ({ ...x, cari: e.target.value }))} placeholder="Cari…" aria-label="Cari tugas" /></label>
          <button type="button" className={'nt-ikon-btn' + (bukaFilter || aktifFilter ? ' on' : '')} onClick={() => setBukaFilter((x) => !x)} aria-label="Filter">
            <Ikon n="sliders-horizontal" />{aktifFilter ? <b>{aktifFilter}</b> : null}</button>
          {bisaBaru && <div className="nt-baru">
            <button type="button" className="nt-baru-utama" onClick={() => tugasBaru()}>Baru</button>
            {d!.kelola && <button type="button" className="nt-baru-panah" onClick={() => setMenuBaru((x) => !x)} aria-label="Pilihan lain"><Ikon n="chevron-down" /></button>}
            {menuBaru && d!.kelola && <div className="nt-menu" onMouseLeave={() => setMenuBaru(false)}>
              {d!.kelola && <button type="button" onClick={() => tugasBaru()}><Ikon n="user-plus" />Beri tugas</button>}
              {d!.catat && <button type="button" onClick={() => catatSaya()}><Ikon n="pencil" />Catat pekerjaan saya</button>}
              {d!.kelola && <button type="button" onClick={proyekBaru}><Ikon n="folder-kanban" />Proyek baru</button>}
            </div>}
          </div>}
        </div>
      </div>

      {bukaFilter && d && <div className="nt-filter">
        {d.tim && <select value={f.lingkup} onChange={(e) => setF((x) => ({ ...x, lingkup: e.target.value as Saring['lingkup'] }))} aria-label="Lingkup">
          <option value="tim">Semua tim</option><option value="saya">Tugas saya</option></select>}
        {d.orang.length > 1 && f.lingkup === 'tim' && <select value={f.orang} onChange={(e) => setF((x) => ({ ...x, orang: +e.target.value }))} aria-label="Penanggung jawab">
          <option value={0}>Semua orang</option>{d.orang.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</select>}
        <select value={f.proyek} onChange={(e) => setF((x) => ({ ...x, proyek: +e.target.value }))} aria-label="Proyek">
          <option value={-1}>Semua proyek</option><option value={0}>🗂️ {NAMA_HARIAN}</option>
          {daftarBertingkat(d, true).map((p) => <option key={p.id} value={p.id}>{labelPilih(p)}</option>)}</select>
        <select value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value }))} aria-label="Status">
          <option value="">Semua status</option>{KOLOM.map((k) => <option key={k} value={k}>{LABEL_ST[k]}</option>)}</select>
        <select value={f.prioritas} onChange={(e) => setF((x) => ({ ...x, prioritas: e.target.value }))} aria-label="Prioritas">
          <option value="">Semua prioritas</option>{PRIO.slice(1).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        {aktifFilter > 0 && <button type="button" className="nt-reset" onClick={() => setF((x) => ({ ...x, orang: 0, proyek: -1, status: '', prioritas: '' }))}>Reset</button>}
      </div>}

      <PilihPeriode p={f.periode} ubah={(periode) => setF((x) => ({ ...x, periode }))} />
      {d?.admin && d.divisi.length > 0 && <div className="nt-divisi" role="tablist" aria-label="Divisi">
        <button type="button" role="tab" aria-selected={!f.divisi} className={!f.divisi ? 'on' : ''} onClick={() => setF((x) => ({ ...x, divisi: '', orang: 0 }))}>
          <Ikon n="layers" />Semua divisi<span>{totalDivisi}</span></button>
        {d.divisi.map((x) => <button key={x} type="button" role="tab" aria-selected={f.divisi === x} className={f.divisi === x ? 'on' : ''} onClick={() => setF((y) => ({ ...y, divisi: x, orang: 0 }))}>
          {x}<span>{d.perDivisi?.[x] ?? 0}</span></button>)}
      </div>}

      {!d ? <div className="nt-muat"><div className="skel" style={{ height: 38 }} /><div className="skel" style={{ height: 220 }} /></div>
        : tampil === 'proyek' ? <PerProyek d={d} tugas={tugas} f={f} grup={grup} bukaTugas={bukaTugas} bukaProyek={bukaProyek} baru={tugasBaru} />
        : tampil === 'board' ? <Board d={d} tugas={tugas} grup={grup} bukaTugas={bukaTugas} baru={tugasBaru} segarkan={muat} toast={toast} galat={galat} />
        : tampil === 'tabel' ? <TabelSemua tugas={tugas} divisi={d.admin} bukaTugas={bukaTugas} />
        : <DaftarProyek d={d} f={f} grup={grup} bukaProyek={bukaProyek} baru={proyekBaru} />}
      {d?.terpotong && <div className="tiny muted nt-catatan">Menampilkan 3.000 tugas terbaru. Persempit periode atau divisi untuk melihat sisanya.</div>}
    </div>
  );
}

/* pilihan periode di atas daftar tugas */
function PilihPeriode({ p, ubah }: { p: Periode; ubah: (p: Periode) => void }) {
  const kini = hariIniLokal(), ref = useRef<HTMLInputElement>(null);
  const diKini = p.mode !== '30' && p.mode !== 'rentang' && JSON.stringify(rentangPeriode(p)) === JSON.stringify(rentangPeriode({ ...p, acuan: kini }));
  const pilihMode = (mode: ModePeriode) => ubah({ ...p, mode, acuan: mode === p.mode ? p.acuan : kini });
  return (
    <div className="nt-periode">
      <div className="nt-seg" role="tablist" aria-label="Periode">{MODE_PERIODE.map(([k, t]) =>
        <button key={k} type="button" role="tab" aria-selected={p.mode === k} className={p.mode === k ? 'on' : ''} onClick={() => pilihMode(k)}>{t}</button>)}</div>
      {(p.mode === 'hari' || p.mode === 'minggu' || p.mode === 'bulan') && <div className="nt-navper">
        <button type="button" className="nt-ikon-btn" onClick={() => ubah({ ...p, acuan: langkahPeriode(p, -1) })} aria-label="Sebelumnya"><Ikon n="chevron-left" /></button>
        <button type="button" className="nt-navper-label" onClick={() => { try { ref.current?.showPicker(); } catch { ref.current?.focus(); } }}>
          <Ikon n="calendar" />{labelPeriode(p)}
          <input ref={ref} type={p.mode === 'bulan' ? 'month' : 'date'} tabIndex={-1} aria-hidden value={p.mode === 'bulan' ? p.acuan.slice(0, 7) : p.acuan}
            onChange={(e) => e.target.value && ubah({ ...p, acuan: p.mode === 'bulan' ? e.target.value + '-01' : e.target.value })} /></button>
        <button type="button" className="nt-ikon-btn" onClick={() => ubah({ ...p, acuan: langkahPeriode(p, 1) })} aria-label="Berikutnya"><Ikon n="chevron-right" /></button>
        {!diKini && <button type="button" className="nt-kini" onClick={() => ubah({ ...p, acuan: kini })}>{LABEL_KINI[p.mode]}</button>}
      </div>}
      {p.mode === 'rentang' && <div className="nt-navper">
        <input type="date" className="nt-input" value={p.dari} max={p.sampai || undefined} onChange={(e) => ubah({ ...p, dari: e.target.value })} aria-label="Dari tanggal" />
        <span className="nt-kecil">s.d.</span>
        <input type="date" className="nt-input" value={p.sampai} min={p.dari || undefined} onChange={(e) => ubah({ ...p, sampai: e.target.value })} aria-label="Sampai tanggal" />
      </div>}
      {p.mode === '30' && <span className="nt-kecil nt-per-ket">30 hari terakhir + tugas terbuka yang punya tenggat</span>}
    </div>
  );
}

/* progres proyek: manual untuk proyek tanpa sub proyek; proyek yang punya sub proyek = rata-rata progres sub proyeknya (yang diisi) */
function progresSemua(d: Data) {
  const { anak } = pohon(d), m = new Map<number, { n: number | null; otomatis: boolean }>();
  const hit = (p: Proyek): number | null => {
    const ada = m.get(p.id); if (ada) return ada.n;
    const subs = anak(p.id).filter((x) => x.status !== 'batal');
    let n: number | null = p.progres;
    if (subs.length) { const l = subs.map(hit).filter((x): x is number => x !== null); n = l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null; }
    m.set(p.id, { n, otomatis: subs.length > 0 });
    return n;
  };
  d.proyek.forEach(hit);
  return m;
}
function BarProgres({ n, kecil, otomatis }: { n: number; kecil?: boolean; otomatis?: boolean }) {
  const tingkat = n >= 100 ? 'penuh' : n >= 67 ? 'tinggi' : n >= 34 ? 'sedang' : 'rendah';
  return (
    <span className={'nt-pg ' + tingkat + (kecil ? ' kecil' : '')} title={`Progres ${n}%${otomatis ? ' · rata-rata sub proyek' : ''}`} role="progressbar" aria-valuenow={n} aria-valuemin={0} aria-valuemax={100}>
      <span className="nt-pg-rel"><i style={{ width: n + '%' }} /></span><b>{n >= 100 && <Ikon n="check" />}{n}%</b></span>);
}
/* pengatur progres manual di halaman proyek (pembuat proyek / HC) */
function AturProgres({ p, segarkan }: { p: Proyek; segarkan: () => void }) {
  const { toast, galat } = useAplikasi();
  const [simpanan, setSimpanan] = useState<number | null>(p.progres), [v, setV] = useState(p.progres ?? 0), [edit, setEdit] = useState(false), [kirim, setKirim] = useState(false);
  const simpan = async (nilai: number | null) => {
    setKirim(true);
    try { const r = await api<{ pesan: string; progres: number | null }>('pr_progres', { id: p.id, progres: nilai }); setSimpanan(r.progres); setEdit(false); toast(r.pesan); segarkan(); }
    catch (e) { galat(e); } finally { setKirim(false); }
  };
  if (!edit) return simpanan === null
    ? <button type="button" className="nt-pg-tambah" onClick={() => { setV(0); setEdit(true); }}><Ikon n="plus" />Tampilkan bar progres</button>
    : <button type="button" className="nt-pg-klik" onClick={() => { setV(simpanan); setEdit(true); }} title="Ubah progres"><BarProgres n={simpanan} /><Ikon n="pencil" /></button>;
  return (
    <div className="nt-pg-edit">
      <div className="nt-pg-atas"><BarProgres n={v} />
        <label className="nt-pg-angka"><input type="number" min={0} max={100} value={v} onChange={(e) => setV(Math.max(0, Math.min(100, Math.round(+e.target.value || 0))))} aria-label="Persen" />%</label></div>
      <input type="range" className="nt-pg-geser" min={0} max={100} step={5} value={v} onChange={(e) => setV(+e.target.value)} aria-label="Geser progres"
        style={{ ['--n' as string]: v + '%' }} />
      <div className="nt-pg-cepat">{[0, 25, 50, 75, 100].map((x) => <button key={x} type="button" className={v === x ? 'on' : ''} onClick={() => setV(x)}>{x}%</button>)}</div>
      <div className="nt-pg-aksi">
        <button type="button" className="btn sm auto" disabled={kirim} onClick={() => simpan(v)}><Ikon n="check" />Simpan</button>
        <button type="button" className="btn ghost sm auto" onClick={() => setEdit(false)}>Batal</button>
        {simpanan !== null && <button type="button" className="btn ghost sm auto" disabled={kirim} onClick={() => simpan(null)}><Ikon n="eye-off" />Sembunyikan bar</button>}
      </div>
    </div>);
}
/* kelompokkan menurut divisi (urut nama, tanpa divisi paling akhir) */
function perDivisi<T>(l: T[], kunci: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of l) { const k = kunci(x) || ''; if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
  return m;
}
const urutDivisi = (l: string[]) => [...new Set(l)].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b, 'id'));
const namaDivisi = (k: string) => k || 'Tanpa divisi';
const terbaru = (a: Tugas, b: Tugas) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id;

/* proyek yang boleh dipilih untuk to-do milik seseorang (server tetap memeriksa ulang) */
function pilihanProyek(d: Data) { return daftarBertingkat(d, false); }

/* pohon proyek di sisi klien: anak langsung, seluruh turunan; sub proyek yang induknya tidak terlihat dianggap proyek utama */
const URUT_STATUS_PR: Record<string, number> = { berjalan: 0, rencana: 1, backlog: 2, ditunda: 3, selesai: 4, batal: 5 };
const urutProyek = (l: Proyek[]) => [...l].sort((a, b) => (URUT_STATUS_PR[a.status] - URUT_STATUS_PR[b.status]) || a.nama.localeCompare(b.nama, 'id'));
function pohon(d: Data) {
  const ada = new Set(d.proyek.map((p) => p.id)), per = new Map<number, Proyek[]>();
  for (const p of d.proyek) { const k = p.indukId && ada.has(p.indukId) ? p.indukId : 0; if (!per.has(k)) per.set(k, []); per.get(k)!.push(p); }
  const anak = (id: number) => urutProyek(per.get(id) ?? []);
  const turunan = (id: number): number[] => anak(id).flatMap((x) => [x.id, ...turunan(x.id)]);
  return { anak, akar: anak(0), turunan };
}
/* daftar proyek berurutan seperti folder (induk lalu sub proyeknya), untuk pilihan di form & filter */
type PilihBertingkat = { id: number; nama: string; ikon: string; tingkat: number; jalur: string };
function daftarBertingkat(d: Data, semua: boolean): PilihBertingkat[] {
  const { anak, akar } = pohon(d), hasil: PilihBertingkat[] = [];
  const jalan = (l: Proyek[], t: number) => { for (const p of l) {
    if (semua || (p.status !== 'selesai' && p.status !== 'batal')) hasil.push({ id: p.id, nama: p.nama, ikon: p.ikon, tingkat: t, jalur: p.jalur });
    jalan(anak(p.id), t + 1);
  } };
  jalan(akar, 0);
  return hasil;
}
const labelPilih = (p: { nama: string; ikon: string; tingkat?: number }) => `${'\u00A0\u00A0\u00A0'.repeat(p.tingkat ?? 0)}${p.tingkat ? '↳ ' : ''}${p.ikon || '📁'} ${p.nama}`;
/* rekap proyek + seluruh sub proyeknya */
function rekapPohon(d: Data, p: Proyek) {
  const ids = new Set([p.id, ...pohon(d).turunan(p.id)]), l = d.proyek.filter((x) => ids.has(x.id));
  return { total: l.reduce((a, x) => a + x.total, 0), tuntas: l.reduce((a, x) => a + x.tuntas, 0), menit: l.reduce((a, x) => a + x.menit, 0), sub: ids.size - 1 };
}

/* ================= TABEL TUGAS (dipakai Per Proyek, Tabel, dan halaman proyek) ================= */
type Kolom = 'nama' | 'status' | 'orang' | 'tanggal' | 'prioritas' | 'ringkasan' | 'tag' | 'berkas' | 'proyek' | 'divisi';
const JUDUL_KOLOM: Record<Kolom, [string, string]> = { nama: ['halaman', 'Nama tugas'], status: ['circle-check', 'Status'], orang: ['users', 'Penanggung jawab'],
  tanggal: ['calendar', 'Tanggal'], prioritas: ['flag', 'Prioritas'], ringkasan: ['file-text', 'Ringkasan'], tag: ['tag', 'Tag'], berkas: ['paperclip', 'Berkas'], proyek: ['folder-kanban', 'Proyek'], divisi: ['building-2', 'Divisi'] };

function TabelTugas({ tugas, kolom, bukaTugas, awalTampil = 10, urut, ubahUrut }: {
  tugas: Tugas[]; kolom: Kolom[]; bukaTugas: (t: Tugas) => void; awalTampil?: number; urut?: { k: Kolom; naik: boolean }; ubahUrut?: (k: Kolom) => void;
}) {
  const [n, setN] = useState(awalTampil);
  return (
    <div className="nt-gulir">
      <table className="nt-tabel">
        <thead><tr>{kolom.map((k) => <th key={k} className={'k-' + k} onClick={() => ubahUrut?.(k)} style={ubahUrut ? { cursor: 'pointer' } : undefined}>
          <Ikon n={JUDUL_KOLOM[k][0]} />{JUDUL_KOLOM[k][1]}{urut?.k === k && <span className="nt-urut">{urut.naik ? '↑' : '↓'}</span>}</th>)}</tr></thead>
        <tbody>{tugas.slice(0, n).map((t) => (
          <tr key={t.id} onClick={() => bukaTugas(t)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && bukaTugas(t)}>
            {kolom.map((k) => <td key={k} className={'k-' + k}>{sel(t, k)}</td>)}</tr>))}</tbody>
      </table>
      {tugas.length > n && <button type="button" className="nt-lagi" onClick={() => setN((x) => x + 25)}><Ikon n="chevron-down" />Muat lagi <span>· {tugas.length - n} lagi</span></button>}
    </div>
  );
}
function sel(t: Tugas, k: Kolom) {
  switch (k) {
    case 'nama': return <span className="nt-nama"><Ikon n="halaman" /><span>{t.uraian}</span>{t.komentar.length > 0 && <span className="nt-kom"><Ikon n="message-circle" />{t.komentar.length}</span>}</span>;
    case 'status': return <StatusPil s={t.status} />;
    case 'orang': return <Orangnya nama={t.nama} foto={t.foto} />;
    case 'tanggal': return <span className="nt-tgl">{tgl(t.tanggal)}{t.tenggat && t.status !== 'selesai' && <small className={t.tenggat < new Date().toISOString().slice(0, 10) ? 'lewat' : ''}>Tenggat {tgl(t.tenggat)}</small>}</span>;
    case 'prioritas': return <PrioPil p={t.prioritas} />;
    case 'ringkasan': return <span className="nt-ringkas">{t.keterangan || (t.durasi ? `${jam(t.durasi)}` : '')}</span>;
    case 'tag': return t.kategori ? <Pil w={warnaTag(t.kategori)}>{t.kategori}</Pil> : null;
    case 'berkas': return t.tautan ? <a className="nt-berkas" href={t.tautan} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}><Ikon n="paperclip" />{t.tautan.replace(/^https?:\/\/(www\.)?/, '').slice(0, 22)}</a> : null;
    case 'divisi': return <span className="nt-ringkas">{t.dept || '—'}</span>;
    case 'proyek': return <span className="nt-proyek-sel">{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</span>;
  }
}

/* ================= TAMPILAN: PER PROYEK ================= */
/* proyek tampil bertingkat seperti folder: sub proyek berada di dalam induknya (hanya bila ada).
   HC / Super Admin (semua divisi): dikelompokkan per divisi — Kerjaan Harian menurut divisi penanggung jawab, proyek menurut divisi pembuatnya. */
function PerProyek({ d, tugas, f, grup, bukaTugas, bukaProyek, baru }: { d: Data; tugas: Tugas[]; f: Saring; grup: boolean; bukaTugas: (t: Tugas) => void; bukaProyek: (p: Proyek) => void;
  baru: (a?: { proyekId?: number }) => void }) {
  const [tutup, setTutup] = useState<Record<string, boolean>>({});
  const lipat = (k: string) => setTutup((x) => ({ ...x, [k]: !x[k] }));
  const { anak, akar } = useMemo(() => pohon(d), [d]);
  const pg = useMemo(() => progresSemua(d), [d]);
  const per = useMemo(() => { const m = new Map<number, Tugas[]>(); for (const t of tugas) { const k = t.proyekId || 0; if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); } return m; }, [tugas]);
  const saringan = !!(f.cari || f.orang || f.status || f.prioritas);
  const jumlah = (id: number): number => (per.get(id)?.length ?? 0) + anak(id).reduce((a, x) => a + jumlah(x.id), 0);
  const tuntasPohon = (id: number): number => (per.get(id) ?? []).filter((t) => t.status === 'selesai').length + anak(id).reduce((a, x) => a + tuntasPohon(x.id), 0);
  // proyek kosong tetap tampil bila masih aktif (kecuali sedang mencari / menyaring); saat satu divisi dipilih, proyek kosong hanya dari divisi itu
  const aktif = (p: Proyek) => p.status !== 'selesai' && p.status !== 'batal';
  const terlihat = (p: Proyek) => jumlah(p.id) > 0 || (!saringan && aktif(p));
  const akarTerlihat = (p: Proyek) => jumlah(p.id) > 0 || (!saringan && aktif(p) && (!f.divisi || p.divisi === f.divisi));
  const akarTampil = (f.proyek > 0 ? d.proyek.filter((p) => p.id === f.proyek) : f.proyek === 0 ? [] : akar).filter(f.proyek > 0 ? terlihat : akarTerlihat);
  const harian = f.proyek <= 0 && (!!per.get(0)?.length || (!saringan && !grup));
  const kolom: Kolom[] = d.tim ? ['nama', 'status', 'orang', 'tanggal', 'prioritas', 'ringkasan', 'tag', 'berkas'] : ['nama', 'status', 'tanggal', 'prioritas', 'ringkasan', 'tag', 'berkas'];
  if (!harian && !akarTampil.length) return <div className="nt-kosong"><Ikon n="list-checks" />Tidak ada tugas yang cocok pada periode ini.</div>;

  const kelompok = (kunci: string, id: number, p: Proyek | null, isiKhusus?: Tugas[]): ReactNode => {
    const isi = isiKhusus ?? per.get(id) ?? [], subs = p ? anak(p.id).filter(terlihat) : [];
    const urut = [...isi].sort(terbaru);   // terbaru di atas
    const tuntas = isi.filter((t) => t.status === 'selesai').length, ditutup = tutup[kunci], g = p ? pg.get(p.id) : undefined;
    return (
      <section key={kunci} className={'nt-kelompok' + (p?.tingkat ? ' sub' : '')}>
        <div className="nt-kelompok-kepala">
          <button type="button" className={'nt-lipat' + (ditutup ? ' tutup' : '')} onClick={() => lipat(kunci)} aria-label={ditutup ? 'Buka' : 'Lipat'}><Ikon n="chevron-down" /></button>
          <button type="button" className="nt-kelompok-nama" onClick={() => p && bukaProyek(p)} disabled={!p}>
            <span className="nt-emoji">{p ? ikonProyek(p) : '🗂️'}</span><b>{p ? p.nama : NAMA_HARIAN}</b></button>
          <span className="nt-jml">{isi.length}</span>
          {subs.length > 0 && <span className="nt-sub-jml"><Ikon n="folder-kanban" />{subs.length} sub</span>}
          {p && <Pil w={WARNA_PR[p.status]} titik>{p.statusLabel}</Pil>}
          {g && g.n !== null && <BarProgres n={g.n} kecil otomatis={g.otomatis} />}
          {p && d.tim && <span className="nt-pemilik"><Avatar u={{ nama: p.pemilik, foto: p.pemilikFoto }} ukuran={18} /></span>}
        </div>
        {!ditutup && <>
          {urut.length ? <TabelTugas tugas={urut} kolom={kolom} bukaTugas={bukaTugas} />
            : !subs.length && <div className="nt-kosong kecil">Belum ada tugas di proyek ini pada periode ini.</div>}
          {(urut.length > 0 || !subs.length) && <div className="nt-kaki">
            {(d.kelola || d.catat) ? <button type="button" className="nt-tambah" onClick={() => baru({ proyekId: id })}><Ikon n="plus" />Tugas baru</button> : <span />}
            <span className="nt-rekap">SELESAI <b>{tuntas}/{isi.length}</b></span>
          </div>}
          {subs.length > 0 && <div className="nt-sub-daftar">{subs.map((x) => kelompok(String(x.id), x.id, x))}</div>}
        </>}
      </section>);
  };
  if (!grup) return <div className="nt-kelompok-daftar">{harian && kelompok('0', 0, null)}{akarTampil.map((p) => kelompok(String(p.id), p.id, p))}</div>;

  // ---- dikelompokkan per divisi ----
  const harianDiv = perDivisi(per.get(0) ?? [], (t) => t.dept), proyekDiv = perDivisi(akarTampil, (p) => p.divisi);
  const urutan = urutDivisi([...harianDiv.keys(), ...proyekDiv.keys()]);
  return (
    <div className="nt-kelompok-daftar">{urutan.map((k) => {
      const h = harianDiv.get(k) ?? [], pr = proyekDiv.get(k) ?? [], kunci = 'div:' + k, ditutup = tutup[kunci];
      const n = h.length + pr.reduce((a, x) => a + jumlah(x.id), 0), sel = h.filter((t) => t.status === 'selesai').length + pr.reduce((a, x) => a + tuntasPohon(x.id), 0);
      return (
        <section key={kunci} className="nt-divisi-bagian">
          <button type="button" className="nt-div-kepala" onClick={() => lipat(kunci)} aria-expanded={!ditutup}>
            <span className={'nt-lipat' + (ditutup ? ' tutup' : '')}><Ikon n="chevron-down" /></span>
            <span className="nt-div-ikon"><Ikon n="building-2" /></span><b>{namaDivisi(k)}</b>
            <span className="nt-div-info">{n} tugas{pr.length ? ` · ${pr.length} proyek` : ''}</span>
            {n > 0 && <span className="nt-div-sel">selesai {sel}/{n}</span>}
          </button>
          {!ditutup && <div className="nt-div-isi">
            {h.length > 0 && kelompok('h:' + k, 0, null, h)}
            {pr.map((p) => kelompok(String(p.id), p.id, p))}
          </div>}
        </section>);
    })}</div>);
}

/* ================= TAMPILAN: BOARD ================= */
/* HC / Super Admin (semua divisi): satu lajur board per divisi */
function Board({ d, tugas, grup, bukaTugas, baru, segarkan, toast, galat }: { d: Data; tugas: Tugas[]; grup: boolean; bukaTugas: (t: Tugas) => void; baru: (a?: { status?: string }) => void;
  segarkan: () => void; toast: (s: string) => void; galat: (e: unknown) => void }) {
  const [seret, setSeret] = useState<Tugas | null>(null), [atas, setAtas] = useState('');
  const [n, setN] = useState<Record<string, number>>({}), [tutup, setTutup] = useState<Record<string, boolean>>({});
  const pindah = async (t: Tugas, st: string) => {
    if (t.status === st) return;
    if (!t.milikSaya) { toast('Status diubah oleh pemilik tugas'); return; }
    try { const r = await api<{ pesan: string }>('log_status', { id: t.id, status: st }); toast(r.pesan); segarkan(); } catch (e) { galat(e); }
  };
  const papan = (isi0: Tugas[], lajur: string, awal: number) => (
    <div className="nt-board">{KOLOM.map((k) => {
      const kunci = lajur + '|' + k, isi = isi0.filter((t) => t.status === k).sort(terbaru), batas = n[kunci] ?? awal;
      return (
        <div key={k} className={'nt-kolom w-' + WARNA_ST[k] + (atas === kunci ? ' atas' : '')}
          onDragOver={(e) => { if (seret) { e.preventDefault(); setAtas(kunci); } }} onDragLeave={() => setAtas('')}
          onDrop={(e) => { e.preventDefault(); setAtas(''); if (seret) pindah(seret, k); setSeret(null); }}>
          <div className="nt-kolom-kepala"><StatusPil s={k} /><span className="nt-jml">{isi.length}</span></div>
          <div className="nt-kartu-daftar">
            {isi.slice(0, batas).map((t) => (
              <div key={t.id} className="nt-kartu" draggable={t.milikSaya} onDragStart={() => setSeret(t)} onDragEnd={() => setSeret(null)}
                onClick={() => bukaTugas(t)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && bukaTugas(t)}>
                <div className="nt-kartu-judul"><Ikon n="halaman" /><span>{t.uraian}</span></div>
                {d.tim && <Orangnya nama={t.nama} foto={t.foto} />}
                <div className="nt-kartu-proyek">{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</div>
                <div className="nt-kartu-bawah"><span className="nt-kecil"><Ikon n="calendar" />{tgl(t.tanggal)}</span><PrioPil p={t.prioritas} />{t.kategori && <Pil w={warnaTag(t.kategori)}>{t.kategori}</Pil>}
                  {t.tenggat && t.status !== 'selesai' && <span className="nt-kecil"><Ikon n="calendar-clock" />{tgl(t.tenggat)}</span>}
                  {t.komentar.length > 0 && <span className="nt-kecil"><Ikon n="message-circle" />{t.komentar.length}</span>}</div>
              </div>))}
            {isi.length > batas && <button type="button" className="nt-lagi" onClick={() => setN((x) => ({ ...x, [kunci]: batas + 20 }))}>Muat lagi · {isi.length - batas}</button>}
            {!isi.length && <div className="nt-kolom-kosong">Kosong</div>}
            {k === 'rencana' && (d.kelola || d.catat) && <button type="button" className="nt-tambah" onClick={() => baru({ status: 'rencana' })}><Ikon n="plus" />Tugas baru</button>}
          </div>
        </div>);
    })}</div>);
  if (!grup) return papan(tugas, '', 20);
  const m = perDivisi(tugas, (t) => t.dept), urutan = urutDivisi([...m.keys()]);
  if (!urutan.length) return <div className="nt-kosong"><Ikon n="list-checks" />Tidak ada tugas yang cocok pada periode ini.</div>;
  return (
    <div className="nt-kelompok-daftar">{urutan.map((k) => {
      const isi = m.get(k) ?? [], ditutup = tutup[k];
      return (
        <section key={k} className="nt-divisi-bagian">
          <button type="button" className="nt-div-kepala" onClick={() => setTutup((x) => ({ ...x, [k]: !x[k] }))} aria-expanded={!ditutup}>
            <span className={'nt-lipat' + (ditutup ? ' tutup' : '')}><Ikon n="chevron-down" /></span>
            <span className="nt-div-ikon"><Ikon n="building-2" /></span><b>{namaDivisi(k)}</b>
            <span className="nt-div-info">{isi.length} tugas</span>
            <span className="nt-div-status">{KOLOM.map((s) => { const j = isi.filter((t) => t.status === s).length; return j ? <Pil key={s} w={WARNA_ST[s]} titik>{LABEL_ST[s]} {j}</Pil> : null; })}</span>
          </button>
          {!ditutup && papan(isi, k, 5)}
        </section>);
    })}</div>);
}

/* ================= TAMPILAN: TABEL ================= */
function TabelSemua({ tugas, divisi, bukaTugas }: { tugas: Tugas[]; divisi: boolean; bukaTugas: (t: Tugas) => void }) {
  const [urut, setUrut] = useState<{ k: Kolom; naik: boolean }>({ k: 'tanggal', naik: false });
  const daftar = useMemo(() => {
    const nilai = (t: Tugas): string | number => ({ nama: t.uraian.toLowerCase(), status: URUT_ST[t.status], orang: t.nama, tanggal: t.tanggal, prioritas: URUT_PR[t.prioritas],
      ringkasan: t.keterangan, tag: t.kategori, berkas: t.tautan, proyek: t.proyek, divisi: t.dept } as Record<Kolom, string | number>)[urut.k];
    return [...tugas].sort((a, b) => { const x = nilai(a), y = nilai(b); const h = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'id'); return (urut.naik ? h : -h) || b.id - a.id; });
  }, [tugas, urut]);
  if (!tugas.length) return <div className="nt-kosong"><Ikon n="list-checks" />Tidak ada tugas yang cocok pada periode ini.</div>;
  return (<div className="nt-kelompok">
    <TabelTugas key={urut.k + urut.naik} tugas={daftar} kolom={['nama', 'status', 'orang', ...(divisi ? ['divisi'] : []), 'tanggal', 'prioritas', 'tag', 'proyek', 'ringkasan', 'berkas'] as Kolom[]} bukaTugas={bukaTugas} awalTampil={50}
      urut={urut} ubahUrut={(k) => setUrut((x) => ({ k, naik: x.k === k ? !x.naik : k === 'nama' || k === 'orang' || k === 'proyek' || k === 'divisi' }))} />
    <div className="nt-kaki"><span /><span className="nt-rekap">JUMLAH <b>{tugas.length}</b></span></div>
  </div>);
}

/* ================= TAMPILAN: DAFTAR PROYEK ================= */
function DaftarProyek({ d, f, grup, bukaProyek, baru }: { d: Data; f: Saring; grup: boolean; bukaProyek: (p: Proyek) => void; baru: () => void }) {
  const pg = useMemo(() => progresSemua(d), [d]);
  const akar = pohon(d).akar.filter((p) => !f.divisi || p.divisi === f.divisi || rekapPohon(d, p).total > 0);
  if (!akar.length) return (<div className="nt-kosong"><Ikon n="folder-kanban" />Belum ada proyek{f.divisi ? ` di divisi ${f.divisi}` : ''}.
    {d.kelola ? <button type="button" className="btn sm auto" onClick={baru}><Ikon n="plus" />Buat proyek</button>
      : <span className="tiny">To-do Anda masuk ke <b>{NAMA_HARIAN}</b> sampai atasan membuat proyek.</span>}</div>);
  const kartu = (p: Proyek) => {
    const g = rekapPohon(d, p), persen = g.total ? Math.round((g.tuntas / g.total) * 100) : 0, pr = pg.get(p.id);
    return (
      <button key={p.id} type="button" className="nt-proyek-kartu" onClick={() => bukaProyek(p)}>
        <div className="nt-proyek-atas"><span className="nt-emoji besar">{ikonProyek(p)}</span><Pil w={WARNA_PR[p.status]} titik>{p.statusLabel}</Pil></div>
        <b className="nt-proyek-nama">{p.nama}</b>
        {p.ringkasan && <span className="nt-proyek-ringkas">{p.ringkasan}</span>}
        <div className="nt-proyek-prop">
          <Orangnya nama={p.pemilik} foto={p.pemilikFoto} />
          {(p.mulai || p.selesai) && <span className="nt-kecil"><Ikon n="calendar" />{tgl(p.mulai) || '…'} → {tgl(p.selesai) || '…'}</span>}
          <PrioPil p={p.prioritas} />
          {p.untukSemua && <Pil w="biru">Untuk semua</Pil>}
          {g.sub > 0 && <span className="nt-sub-jml"><Ikon n="folder-kanban" />{g.sub} sub proyek</span>}
        </div>
        {pr && pr.n !== null ? <><span className="nt-pg-label">Progres{pr.otomatis ? ' · rata-rata sub proyek' : ''}</span><BarProgres n={pr.n} otomatis={pr.otomatis} /></>
          : <div className="nt-progres"><i style={{ width: persen + '%' }} /></div>}
        <span className="nt-kecil">{g.tuntas}/{g.total} tugas selesai{pr && pr.n !== null ? '' : ` · ${persen}%`}{p.orang && !g.sub ? ` · ${p.orang} orang` : ''}{g.menit ? ` · ${jam(g.menit)}` : ''}</span>
      </button>);
  };
  if (grup) {
    const m = perDivisi(akar, (p) => p.divisi);
    return (<div className="nt-kelompok-daftar">{urutDivisi([...m.keys()]).map((k) => (
      <section key={k} className="nt-divisi-bagian">
        <div className="nt-div-kepala statis"><span className="nt-div-ikon"><Ikon n="building-2" /></span><b>{namaDivisi(k)}</b><span className="nt-div-info">{m.get(k)!.length} proyek</span></div>
        <div className="nt-proyek-grid">{m.get(k)!.map(kartu)}</div>
      </section>))}
      {d.kelola && <div className="nt-proyek-grid"><button type="button" className="nt-proyek-kartu baru" onClick={baru}><Ikon n="plus" />Proyek baru</button></div>}
    </div>);
  }
  return (<div className="nt-proyek-grid">{akar.map(kartu)}
    {d.kelola && <button type="button" className="nt-proyek-kartu baru" onClick={baru}><Ikon n="plus" />Proyek baru</button>}
  </div>);
}

/* ================= HALAMAN PROYEK ================= */
function DetailProyek({ p, d, segarkan, bukaTugas, bukaProyek }: { p: Proyek; d: Data; segarkan: () => void; bukaTugas: (t: Tugas) => void; bukaProyek: (p: Proyek) => void }) {
  const { bukaSheet, tutupSheet, yakin, toast, galat } = useAplikasi();
  const { anak, turunan } = pohon(d), subs = anak(p.id), dalam = new Set([p.id, ...turunan(p.id)]), g = rekapPohon(d, p);
  const isi = d.tugas.filter((t) => dalam.has(t.proyekId)).sort(terbaru);
  const pg = progresSemua(d), pgIni = pg.get(p.id);
  // jalur induk (breadcrumb) seperti Notion
  const leluhur: Proyek[] = [];
  for (let x = d.proyek.find((y) => y.id === p.indukId); x && leluhur.length < 8; x = d.proyek.find((y) => y.id === x!.indukId)) leluhur.unshift(x);
  const ubah = () => bukaSheet(<FormProyek d={d} awal={p} selesai={() => { tutupSheet(); segarkan(); }} batal={tutupSheet} />);
  const subBaru = () => bukaSheet(<FormProyek d={d} indukAwal={p.id} selesai={() => { tutupSheet(); segarkan(); }} batal={tutupSheet} />);
  const hapus = async () => {
    if (await yakin('Hapus proyek ini?', p.nama, { ya: 'Hapus' })) api<{ pesan: string }>('pr_hapus', { id: p.id }).then((r) => { toast(r.pesan); tutupSheet(); segarkan(); }).catch(galat);
  };
  const beri = () => bukaSheet(<FormTugas d={d} proyekId={p.id} selesai={() => { tutupSheet(); segarkan(); }} batal={tutupSheet} />);
  return (
    <div className="nt-halaman">
      {leluhur.length > 0 && <div className="nt-remah">{leluhur.map((x) => <span key={x.id}><button type="button" onClick={() => bukaProyek(x)}>{ikonProyek(x)} {x.nama}</button> / </span>)}</div>}
      <span className="nt-emoji raksasa">{ikonProyek(p)}</span>
      <h2 className="nt-halaman-judul">{p.nama}</h2>
      <div className="nt-prop-daftar">
        <Prop ic="circle-check" k="Status"><Pil w={WARNA_PR[p.status]} titik>{p.statusLabel}</Pil></Prop>
        <Prop ic="user" k="Pemilik"><Orangnya nama={p.pemilik} foto={p.pemilikFoto} /></Prop>
        <Prop ic="calendar" k="Tanggal">{p.mulai || p.selesai ? `${tgl(p.mulai) || '…'} → ${tgl(p.selesai) || '…'}` : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
        <Prop ic="flag" k="Prioritas">{p.prioritas ? <PrioPil p={p.prioritas} /> : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
        <Prop ic="list-checks" k="Tugas selesai"><span className="nt-progres-teks"><span className="nt-progres kecil"><i style={{ width: (g.total ? (g.tuntas / g.total) * 100 : 0) + '%' }} /></span>{g.tuntas}/{g.total}{g.sub ? ' (termasuk sub proyek)' : ''}</span></Prop>
        <Prop ic="users" k="Terlihat oleh">{p.untukSemua ? 'Semua karyawan' : `Tim ${p.pemilik}`}</Prop>
      </div>
      <div className="nt-pg-blok">
        <div className="nt-pg-blok-k"><Ikon n="chart-pie" />Progres proyek
          <span className="nt-kecil">{subs.length ? 'rata-rata dari progres sub proyek' : p.bolehUbah ? 'diisi manual oleh pembuat proyek · opsional' : ''}</span></div>
        {subs.length ? (pgIni && pgIni.n !== null ? <BarProgres n={pgIni.n} otomatis /> : <span className="nt-kosong-nilai">Belum ada sub proyek yang mengisi progres.</span>)
          : p.bolehUbah ? <AturProgres key={p.id} p={p} segarkan={segarkan} />
          : p.progres !== null ? <BarProgres n={p.progres} /> : <span className="nt-kosong-nilai">Tidak ditampilkan.</span>}
      </div>
      {p.ringkasan && <p className="nt-halaman-ringkas">{p.ringkasan}</p>}
      <div className="nt-halaman-aksi">
        {d.kelola && p.status !== 'selesai' && p.status !== 'batal' && <button type="button" className="btn sm auto" onClick={beri}><Ikon n="plus" />Tugas baru</button>}
        {p.bolehUbah && <button type="button" className="btn ghost sm auto" onClick={ubah}><Ikon n="pencil" />Ubah proyek</button>}
        {d.kelola && p.tingkat < 4 && <button type="button" className="btn ghost sm auto" onClick={subBaru}><Ikon n="folder-kanban" />Sub proyek baru</button>}
        {p.bolehUbah && !p.total && !subs.length && <button type="button" className="btn ghost sm auto" onClick={hapus}><Ikon n="trash-2" />Hapus</button>}
      </div>
      {subs.length > 0 && <>
        <h4 className="nt-sub-judul"><Ikon n="folder-kanban" />Sub proyek <span>{subs.length}</span></h4>
        <div className="nt-sub-baris">{subs.map((x) => { const gx = rekapPohon(d, x), px = pg.get(x.id); return (
          <button key={x.id} type="button" onClick={() => bukaProyek(x)}>
            <span className="nt-emoji">{ikonProyek(x)}</span><b>{x.nama}</b>
            {gx.sub > 0 && <span className="nt-sub-jml"><Ikon n="folder-kanban" />{gx.sub}</span>}
            <Pil w={WARNA_PR[x.status]} titik>{x.statusLabel}</Pil>
            {px && px.n !== null && <BarProgres n={px.n} kecil otomatis={px.otomatis} />}
            <span className="nt-kecil">{gx.tuntas}/{gx.total}</span><Ikon n="chevron-right" /></button>); })}</div>
      </>}
      <h4 className="nt-sub-judul"><Ikon n="list-checks" />Tugas <span>{isi.length}</span></h4>
      {isi.length ? <TabelTugas tugas={isi} kolom={[...(d.tim ? ['nama', 'status', 'orang'] : ['nama', 'status']), 'tanggal', 'prioritas', 'tag', ...(subs.length ? ['proyek'] : [])] as Kolom[]} bukaTugas={bukaTugas} awalTampil={25} />
        : <div className="nt-kosong kecil">Belum ada tugas pada periode ini.</div>}
    </div>
  );
}

function Prop({ ic, k, children }: { ic: string; k: string; children: ReactNode }) {
  return <div className="nt-prop"><span className="nt-prop-k"><Ikon n={ic} />{k}</span><div className="nt-prop-v">{children}</div></div>;
}

/* ================= HALAMAN TUGAS (peek) ================= */
function DetailTugas({ awal, d, segarkan }: { awal: Tugas; d: Data; segarkan: () => void }) {
  const { toast, galat, yakin, tanya, bukaSheet, tutupSheet } = useAplikasi();
  const [t, setT] = useState(awal), [kom, setKom] = useState(''), [kirim, setKirim] = useState(false);
  const atur = async (isi: Record<string, unknown>, lokal: Partial<Tugas>) => {
    try { const r = await api<{ pesan: string }>('pr_tugas_atur', { id: t.id, ...isi }); setT((x) => ({ ...x, ...lokal })); toast(r.pesan); segarkan(); } catch (e) { galat(e); }
  };
  const status = async (st: string) => {
    try { const r = await api<{ pesan: string }>('log_status', { id: t.id, status: st }); setT((x) => ({ ...x, status: st, statusLabel: LABEL_ST[st] })); toast(r.pesan); segarkan(); } catch (e) { galat(e); }
  };
  const kirimKomentar = async () => {
    if (!kom.trim()) return;
    setKirim(true);
    try { const r = await api<{ pesan: string }>('log_komentar', { id: t.id, isi: kom }); toast(r.pesan);
      setT((x) => ({ ...x, komentar: [...x.komentar, { id: Date.now(), oleh: 'Anda', isi: kom.trim(), waktu: new Date().toISOString() }] })); setKom(''); segarkan();
    } catch (e) { galat(e); } finally { setKirim(false); }
  };
  const ubahCatatan = () => bukaSheet(<><h3><Ikon n="pencil" />Ubah Catatan</h3>
    <FormLog kategori={d.kategori} proyek={pilihanProyek(d)} awal={t} hariIni={d.hariIni} selesai={() => { tutupSheet(); segarkan(); }} batal={tutupSheet} /></>, { saatTutup: segarkan });
  const hapus = async () => {
    if (!(await yakin('Hapus tugas ini?', t.uraian, { ya: 'Hapus' }))) return;
    api<{ pesan: string }>(t.milikSaya ? 'log_hapus' : 'pr_tugas_hapus', { id: t.id }).then((r) => { toast(r.pesan); tutupSheet(); segarkan(); }).catch(galat);
  };
  const ubahNama = async () => {
    const baru = await tanya('Nama tugas', t.uraian, { judul: 'Ubah nama tugas', wajib: true, ikon: 'pencil' });
    if (baru && baru.trim() !== t.uraian) atur({ uraian: baru }, { uraian: baru.trim() });
  };
  const pilihan = [{ id: 0, nama: NAMA_HARIAN, ikon: '🗂️' }, ...pilihanProyek(d)];
  if (t.proyekId && !pilihan.some((p) => p.id === t.proyekId)) pilihan.push({ id: t.proyekId, nama: t.proyek, ikon: t.proyekIkon });
  const penulis = t.bolehHapus;   // pemberi tugas & belum dikerjakan
  return (
    <div className="nt-halaman">
      <div className="nt-remah">{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</div>
      <h2 className="nt-halaman-judul">{t.uraian}{penulis && <button type="button" className="nt-ikon-btn kecil" onClick={ubahNama} aria-label="Ubah nama"><Ikon n="pencil" /></button>}</h2>
      <div className="nt-prop-daftar">
        <Prop ic="circle-check" k="Status">{t.milikSaya
          ? <select className={'nt-pilih w-' + WARNA_ST[t.status]} value={t.status} onChange={(e) => status(e.target.value)}>{KOLOM.map((k) => <option key={k} value={k}>{LABEL_ST[k]}</option>)}</select>
          : <StatusPil s={t.status} />}</Prop>
        <Prop ic="users" k="Penanggung jawab"><Orangnya nama={t.nama} foto={t.foto} />{t.dept && <span className="nt-kecil"> · {t.dept}</span>}</Prop>
        <Prop ic="calendar" k="Tanggal">{tgl(t.tanggal)}{t.jamMulai && t.jamSelesai ? ` · ${t.jamMulai}–${t.jamSelesai}` : ''}</Prop>
        <Prop ic="calendar-clock" k="Tenggat">{t.bolehAtur
          ? <input type="date" className="nt-input" value={t.tenggat ?? ''} onChange={(e) => atur({ tenggat: e.target.value }, { tenggat: e.target.value || null })} />
          : t.tenggat ? tgl(t.tenggat) : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
        <Prop ic="flag" k="Prioritas">{t.bolehAtur
          ? <select className={'nt-pilih w-' + (WARNA_PRIO[t.prioritas] ?? 'abu')} value={t.prioritas} onChange={(e) => atur({ prioritas: e.target.value }, { prioritas: e.target.value })}>
            {PRIO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          : t.prioritas ? <PrioPil p={t.prioritas} /> : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
        <Prop ic="folder-kanban" k="Proyek">{t.bolehAtur
          ? <select className="nt-pilih" value={t.proyekId} onChange={(e) => { const p = pilihan.find((x) => x.id === +e.target.value); atur({ proyekId: +e.target.value }, { proyekId: +e.target.value, proyek: p?.nama ?? NAMA_HARIAN, proyekIkon: p?.id ? p.ikon : '' }); }}>
            {pilihan.map((p) => <option key={p.id} value={p.id}>{p.id ? labelPilih(p) : `${p.ikon} ${p.nama}`}</option>)}</select>
          : <span>{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</span>}</Prop>
        <Prop ic="tag" k="Tag">{t.kategori ? <Pil w={warnaTag(t.kategori)}>{t.kategori}</Pil> : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
        <Prop ic="timer" k="Durasi">{t.durasi ? jam(t.durasi) : <span className="nt-kosong-nilai">Belum diisi</span>}</Prop>
        {t.dariAtasan && <Prop ic="user-check" k="Diberikan oleh">{t.dariAtasan}</Prop>}
        <Prop ic="paperclip" k="Berkas">{t.tautan ? <a className="nt-berkas" href={t.tautan} target="_blank" rel="noreferrer noopener"><Ikon n="external-link" />{t.tautan.replace(/^https?:\/\//, '').slice(0, 40)}</a>
          : <span className="nt-kosong-nilai">Kosong</span>}</Prop>
      </div>
      <div className="nt-blok"><span className="nt-prop-k"><Ikon n="file-text" />Ringkasan</span>
        <p>{t.keterangan || <span className="nt-kosong-nilai">Belum ada ringkasan.</span>}</p></div>
      <div className="nt-halaman-aksi">
        {t.milikSaya && <button type="button" className="btn sm auto" onClick={ubahCatatan}><Ikon n="pencil" />{t.status === 'rencana' && t.dariAtasan ? 'Kerjakan / isi durasi' : 'Ubah catatan'}</button>}
        {(t.milikSaya || t.bolehHapus) && <button type="button" className="btn ghost sm auto" onClick={hapus}><Ikon n="trash-2" />Hapus</button>}
      </div>
      <h4 className="nt-sub-judul"><Ikon n="message-circle" />Komentar <span>{t.komentar.length}</span></h4>
      <div className="nt-komentar-daftar">
        {t.komentar.map((k) => <div key={k.id} className="nt-komentar"><Avatar u={{ nama: k.oleh }} ukuran={24} /><div><b>{k.oleh}</b><p>{k.isi}</p></div></div>)}
        {!t.komentar.length && <div className="nt-kosong-nilai">Belum ada komentar.</div>}
      </div>
      {t.bolehKomentar && <div className="nt-tulis">
        <textarea rows={2} value={kom} maxLength={1000} onChange={(e) => setKom(e.target.value)} placeholder="Tulis komentar untuk penanggung jawab…" />
        <button type="button" className="btn sm auto" disabled={kirim || !kom.trim()} onClick={kirimKomentar}><Ikon n="send" />Kirim</button></div>}
    </div>
  );
}

/* ================= FORM: BERI TUGAS ================= */
function FormTugas({ d, proyekId, selesai, batal }: { d: Data; proyekId: number; selesai: () => void; batal: () => void }) {
  const { toast, galat } = useAplikasi();
  const awalOrang = d.orang.find((o) => o.id === d.saya)?.id ?? d.orang[0]?.id ?? 0;
  const [v, setV] = useState({ uraian: '', userId: awalOrang, proyekId, prioritas: '', tenggat: '', kategoriId: 0, keterangan: '', tautan: '' });
  const [kirim, setKirim] = useState(false);
  const set = (k: keyof typeof v, x: string | number) => setV((y) => ({ ...y, [k]: x }));
  const proyek = pilihanProyek(d);
  const simpan = async () => {
    setKirim(true);
    try { const r = await api<{ pesan: string }>('pr_tugas_baru', v); toast(r.pesan); selesai(); } catch (e) { galat(e); } finally { setKirim(false); }
  };
  return (
    <div className="lk-form nt-form">
      <h3><Ikon n="user-plus" />Tugas Baru</h3>
      <input className="nt-judul-input" value={v.uraian} maxLength={500} onChange={(e) => set('uraian', e.target.value)} placeholder="Nama tugas" autoFocus />
      <label>Penanggung jawab *</label>
      <select value={v.userId} onChange={(e) => set('userId', +e.target.value)}>
        {d.orang.map((o) => <option key={o.id} value={o.id}>{o.id === d.saya ? `${o.nama} (saya)` : o.nama}{o.dept ? ` · ${o.dept}` : ''}</option>)}</select>
      <div className="row">
        <div><label>Proyek</label><select value={v.proyekId} onChange={(e) => set('proyekId', +e.target.value)}>
          <option value={0}>🗂️ {NAMA_HARIAN}</option>{proyek.map((p) => <option key={p.id} value={p.id}>{labelPilih(p)}</option>)}</select></div>
        <div><label>Tenggat</label><input type="date" value={v.tenggat} min={d.hariIni} onChange={(e) => set('tenggat', e.target.value)} /></div>
      </div>
      <label>Prioritas</label>
      <div className="seg">{PRIO.map(([k, t]) => <button key={k} type="button" className={v.prioritas === k ? 'on' : ''} onClick={() => set('prioritas', k)}>{k ? t : 'Tanpa'}</button>)}</div>
      <div className="row">
        <div><label>Tag</label><select value={v.kategoriId} onChange={(e) => set('kategoriId', +e.target.value)}>
          <option value={0}>— opsional —</option>{d.kategori.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}</select></div>
        <div><label>Tautan / berkas</label><input value={v.tautan} onChange={(e) => set('tautan', e.target.value)} placeholder="https://" /></div>
      </div>
      <label>Ringkasan</label>
      <textarea rows={2} value={v.keterangan} maxLength={500} onChange={(e) => set('keterangan', e.target.value)} placeholder="Detail atau arahan singkat (opsional)" />
      <div className="tiny muted" style={{ marginTop: 8 }}>Tugas masuk ke Pekerjaan Saya penanggung jawab sebagai <b>Rencana</b> dan mereka mendapat notifikasi. Jam kerja dihitung saat mereka mengerjakannya.</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn ghost" onClick={batal}>Batal</button>
        <button type="button" className="btn" disabled={kirim || v.uraian.trim().length < 3 || !v.userId} onClick={simpan}><Ikon n="check" />Simpan Tugas</button>
      </div>
    </div>
  );
}

/* ================= FORM: PROYEK ================= */
function FormProyek({ d, awal, indukAwal, selesai, batal }: { d: Data; awal?: Proyek; indukAwal?: number; selesai: () => void; batal: () => void }) {
  const { toast, galat } = useAplikasi();
  const admin = d.admin, indukSemula = d.proyek.find((x) => x.id === indukAwal);
  const [v, setV] = useState({ nama: awal?.nama ?? '', ikon: awal?.ikon ?? (indukSemula ? '📂' : '🚀'), status: awal?.status ?? 'berjalan', prioritas: awal?.prioritas ?? '', mulai: awal?.mulai ?? '',
    selesai: awal?.selesai ?? '', ringkasan: awal?.ringkasan ?? '', untukSemua: awal?.untukSemua ?? indukSemula?.untukSemua ?? false, indukId: awal?.indukId ?? indukAwal ?? 0 });
  // calon induk: semua proyek kecuali dirinya sendiri & sub proyeknya (agar tidak berputar)
  const larang = awal ? new Set([awal.id, ...pohon(d).turunan(awal.id)]) : new Set<number>();
  const calonInduk = daftarBertingkat(d, false).filter((x) => !larang.has(x.id) && x.tingkat < 4);
  const [kirim, setKirim] = useState(false);
  const set = (k: keyof typeof v, x: string | boolean | number) => setV((y) => ({ ...y, [k]: x }));
  const simpan = async () => {
    setKirim(true);
    try { const r = await api<{ pesan: string }>('pr_simpan', { ...v, id: awal?.id ?? 0 }); toast(r.pesan); selesai(); } catch (e) { galat(e); } finally { setKirim(false); }
  };
  return (
    <div className="lk-form nt-form">
      <h3><Ikon n="folder-kanban" />{awal ? 'Ubah Proyek' : v.indukId ? 'Sub Proyek Baru' : 'Proyek Baru'}</h3>
      <div className="nt-emoji-pilih">{IKON_PILIH.map((e) => <button key={e} type="button" className={v.ikon === e ? 'on' : ''} onClick={() => set('ikon', e)}>{e}</button>)}
        <input value={IKON_PILIH.includes(v.ikon) ? '' : v.ikon} onChange={(e) => set('ikon', e.target.value)} placeholder="emoji lain" aria-label="Emoji lain" maxLength={8} /></div>
      <input className="nt-judul-input" value={v.nama} maxLength={150} onChange={(e) => set('nama', e.target.value)} placeholder="Nama proyek" autoFocus />
      <label>Letak</label>
      <select value={v.indukId} onChange={(e) => set('indukId', +e.target.value)} aria-label="Di dalam proyek">
        <option value={0}>📁 Proyek utama (bukan sub proyek)</option>
        {calonInduk.map((x) => <option key={x.id} value={x.id}>{labelPilih(x)}</option>)}</select>
      <div className="row">
        <div><label>Status</label><select value={v.status} onChange={(e) => set('status', e.target.value)}>{STATUS_PR.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div><label>Prioritas</label><select value={v.prioritas} onChange={(e) => set('prioritas', e.target.value)}>{PRIO.map(([k, t]) => <option key={k} value={k}>{k ? t : 'Tanpa'}</option>)}</select></div>
      </div>
      <div className="row">
        <div><label>Mulai</label><input type="date" value={v.mulai} onChange={(e) => set('mulai', e.target.value)} /></div>
        <div><label>Target selesai</label><input type="date" value={v.selesai} onChange={(e) => set('selesai', e.target.value)} /></div>
      </div>
      <label>Ringkasan</label>
      <textarea rows={3} value={v.ringkasan} maxLength={1000} onChange={(e) => set('ringkasan', e.target.value)} placeholder="Tujuan atau gambaran proyek (opsional)" />
      {admin && <label className="nt-centang"><input type="checkbox" checked={v.untukSemua} onChange={(e) => set('untukSemua', e.target.checked)} />
        Bisa dipilih semua karyawan (bukan hanya tim saya)</label>}
      <div className="tiny muted" style={{ marginTop: 8 }}>Proyek bisa dipilih oleh bawahan Anda (langsung maupun tidak langsung) saat mencatat to-do. Status <b>Selesai</b> / <b>Dibatalkan</b> membuat proyek tidak bisa dipilih lagi.</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn ghost" onClick={batal}>Batal</button>
        <button type="button" className="btn" disabled={kirim || v.nama.trim().length < 2} onClick={simpan}><Ikon n="check" />Simpan Proyek</button>
      </div>
    </div>
  );
}

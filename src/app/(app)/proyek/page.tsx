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
import { tglPendek } from '@/lib/klien/format';

type Tugas = Log & { userId: number; nama: string; foto: string; dept: string; milikSaya: boolean; bolehAtur: boolean; bolehKomentar: boolean; bolehHapus: boolean };
type Proyek = { id: number; nama: string; jalur: string; indukId: number | null; tingkat: number; ikon: string; status: string; statusLabel: string; prioritas: string; prioritasLabel: string; pemilikId: number; pemilik: string;
  pemilikFoto: string; untukSemua: boolean; mulai: string | null; selesai: string | null; ringkasan: string; total: number; tuntas: number; orang: number; menit: number; bolehUbah: boolean };
type Orang = { id: number; nama: string; foto: string; dept: string; jabatan: string };
type Data = { tugas: Tugas[]; proyek: Proyek[]; orang: Orang[]; kategori: Kategori[]; divisi: string[]; kelola: boolean; admin: boolean; saya: number; catat: boolean;
  tim: boolean; hariIni: string; dari: string; terpotong: boolean };
type Tampilan = 'proyek' | 'board' | 'tabel' | 'daftar';
type Saring = { cari: string; orang: number; proyek: number; status: string; prioritas: string; hari: number; divisi: string; lingkup: 'tim' | 'saya' };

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
  const [f, setF] = useState<Saring>({ cari: '', orang: 0, proyek: -1, status: '', prioritas: '', hari: 30, divisi: '', lingkup: 'tim' });
  const [bukaFilter, setBukaFilter] = useState(false), [menuBaru, setMenuBaru] = useState(false);
  const dibuka = useRef(false);
  useEffect(() => { try { const t = localStorage.getItem(KUNCI) as Tampilan | null; if (t && TAMPILAN.some((x) => x[0] === t)) setTampil(t); } catch { /* */ } }, []);
  const pilihTampil = (t: Tampilan) => { setTampil(t); try { localStorage.setItem(KUNCI, t); } catch { /* */ } };
  const muat = useCallback(() => api<Data>('pr_data', { hari: f.hari, divisi: f.divisi, lingkup: f.lingkup }, true).then(setD).catch(galat), [f.hari, f.divisi, f.lingkup, galat]);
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

  const aktifFilter = (f.orang ? 1 : 0) + (f.proyek >= 0 ? 1 : 0) + (f.status ? 1 : 0) + (f.prioritas ? 1 : 0) + (f.divisi ? 1 : 0) + (f.hari !== 30 ? 1 : 0);
  const bisaBaru = !!d && (d.kelola || d.catat);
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
        <select value={f.hari} onChange={(e) => setF((x) => ({ ...x, hari: +e.target.value }))} aria-label="Periode">
          {[[7, '7 hari terakhir'], [30, '30 hari terakhir'], [90, '3 bulan terakhir'], [365, '1 tahun terakhir'], [0, 'Semua waktu']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {d.admin && <select value={f.divisi} onChange={(e) => setF((x) => ({ ...x, divisi: e.target.value }))} aria-label="Divisi">
          <option value="">Semua divisi</option>{d.divisi.map((x) => <option key={x}>{x}</option>)}</select>}
        {aktifFilter > 0 && <button type="button" className="nt-reset" onClick={() => setF((x) => ({ ...x, orang: 0, proyek: -1, status: '', prioritas: '', hari: 30, divisi: '' }))}>Reset</button>}
      </div>}

      {!d ? <div className="nt-muat"><div className="skel" style={{ height: 38 }} /><div className="skel" style={{ height: 220 }} /></div>
        : tampil === 'proyek' ? <PerProyek d={d} tugas={tugas} f={f} bukaTugas={bukaTugas} bukaProyek={bukaProyek} baru={tugasBaru} />
        : tampil === 'board' ? <Board d={d} tugas={tugas} bukaTugas={bukaTugas} baru={tugasBaru} segarkan={muat} toast={toast} galat={galat} />
        : tampil === 'tabel' ? <TabelSemua tugas={tugas} bukaTugas={bukaTugas} />
        : <DaftarProyek d={d} bukaProyek={bukaProyek} baru={proyekBaru} />}
      {d?.terpotong && <div className="tiny muted nt-catatan">Menampilkan 3.000 tugas terbaru. Persempit periode atau divisi untuk melihat sisanya.</div>}
    </div>
  );
}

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
type Kolom = 'nama' | 'status' | 'orang' | 'tanggal' | 'prioritas' | 'ringkasan' | 'tag' | 'berkas' | 'proyek';
const JUDUL_KOLOM: Record<Kolom, [string, string]> = { nama: ['halaman', 'Nama tugas'], status: ['circle-check', 'Status'], orang: ['users', 'Penanggung jawab'],
  tanggal: ['calendar', 'Tanggal'], prioritas: ['flag', 'Prioritas'], ringkasan: ['file-text', 'Ringkasan'], tag: ['tag', 'Tag'], berkas: ['paperclip', 'Berkas'], proyek: ['folder-kanban', 'Proyek'] };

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
    case 'proyek': return <span className="nt-proyek-sel">{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</span>;
  }
}

/* ================= TAMPILAN: PER PROYEK ================= */
/* proyek tampil bertingkat seperti folder: sub proyek berada di dalam induknya (hanya bila ada) */
function PerProyek({ d, tugas, f, bukaTugas, bukaProyek, baru }: { d: Data; tugas: Tugas[]; f: Saring; bukaTugas: (t: Tugas) => void; bukaProyek: (p: Proyek) => void;
  baru: (a?: { proyekId?: number }) => void }) {
  const [tutup, setTutup] = useState<Record<number, boolean>>({});
  const { anak, akar } = useMemo(() => pohon(d), [d]);
  const per = useMemo(() => { const m = new Map<number, Tugas[]>(); for (const t of tugas) { const k = t.proyekId || 0; if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); } return m; }, [tugas]);
  const saringan = !!(f.cari || f.orang || f.status || f.prioritas);
  const jumlah = (id: number): number => (per.get(id)?.length ?? 0) + anak(id).reduce((a, x) => a + jumlah(x.id), 0);
  // proyek kosong tetap tampil bila masih aktif (kecuali sedang mencari / menyaring)
  const terlihat = (p: Proyek) => jumlah(p.id) > 0 || (!saringan && p.status !== 'selesai' && p.status !== 'batal');
  const akarTampil = (f.proyek > 0 ? d.proyek.filter((p) => p.id === f.proyek) : f.proyek === 0 ? [] : akar).filter(terlihat);
  const harian = f.proyek <= 0 && (!!per.get(0)?.length || !saringan);
  const kolom: Kolom[] = d.tim ? ['nama', 'status', 'orang', 'tanggal', 'prioritas', 'ringkasan', 'tag', 'berkas'] : ['nama', 'status', 'tanggal', 'prioritas', 'ringkasan', 'tag', 'berkas'];
  if (!harian && !akarTampil.length) return <div className="nt-kosong"><Ikon n="list-checks" />Tidak ada tugas yang cocok.</div>;

  const kelompok = (id: number, p: Proyek | null): ReactNode => {
    const isi = per.get(id) ?? [], subs = p ? anak(p.id).filter(terlihat) : [];
    const urut = [...isi].sort((a, b) => (URUT_ST[a.status] - URUT_ST[b.status]) || b.tanggal.localeCompare(a.tanggal) || b.id - a.id);
    const tuntas = isi.filter((t) => t.status === 'selesai').length, ditutup = tutup[id];
    return (
      <section key={id} className={'nt-kelompok' + (p?.tingkat ? ' sub' : '')}>
        <div className="nt-kelompok-kepala">
          <button type="button" className={'nt-lipat' + (ditutup ? ' tutup' : '')} onClick={() => setTutup((x) => ({ ...x, [id]: !x[id] }))} aria-label={ditutup ? 'Buka' : 'Lipat'}><Ikon n="chevron-down" /></button>
          <button type="button" className="nt-kelompok-nama" onClick={() => p && bukaProyek(p)} disabled={!p}>
            <span className="nt-emoji">{p ? ikonProyek(p) : '🗂️'}</span><b>{p ? p.nama : NAMA_HARIAN}</b></button>
          <span className="nt-jml">{isi.length}</span>
          {subs.length > 0 && <span className="nt-sub-jml"><Ikon n="folder-kanban" />{subs.length} sub</span>}
          {p && <Pil w={WARNA_PR[p.status]} titik>{p.statusLabel}</Pil>}
          {p && d.tim && <span className="nt-pemilik"><Avatar u={{ nama: p.pemilik, foto: p.pemilikFoto }} ukuran={18} /></span>}
        </div>
        {!ditutup && <>
          {urut.length ? <TabelTugas tugas={urut} kolom={kolom} bukaTugas={bukaTugas} />
            : !subs.length && <div className="nt-kosong kecil">Belum ada tugas di proyek ini.</div>}
          {(urut.length > 0 || !subs.length) && <div className="nt-kaki">
            {(d.kelola || d.catat) ? <button type="button" className="nt-tambah" onClick={() => baru({ proyekId: id })}><Ikon n="plus" />Tugas baru</button> : <span />}
            <span className="nt-rekap">SELESAI <b>{tuntas}/{isi.length}</b></span>
          </div>}
          {subs.length > 0 && <div className="nt-sub-daftar">{subs.map((x) => kelompok(x.id, x))}</div>}
        </>}
      </section>);
  };
  return <div className="nt-kelompok-daftar">{harian && kelompok(0, null)}{akarTampil.map((p) => kelompok(p.id, p))}</div>;
}

/* ================= TAMPILAN: BOARD ================= */
function Board({ d, tugas, bukaTugas, baru, segarkan, toast, galat }: { d: Data; tugas: Tugas[]; bukaTugas: (t: Tugas) => void; baru: (a?: { status?: string }) => void;
  segarkan: () => void; toast: (s: string) => void; galat: (e: unknown) => void }) {
  const [seret, setSeret] = useState<Tugas | null>(null), [atas, setAtas] = useState('');
  const [n, setN] = useState<Record<string, number>>({});
  const pindah = async (t: Tugas, st: string) => {
    if (t.status === st) return;
    if (!t.milikSaya) { toast('Status diubah oleh pemilik tugas'); return; }
    try { const r = await api<{ pesan: string }>('log_status', { id: t.id, status: st }); toast(r.pesan); segarkan(); } catch (e) { galat(e); }
  };
  return (
    <div className="nt-board">{KOLOM.map((k) => {
      const isi = tugas.filter((t) => t.status === k).sort((a, b) => (URUT_PR[a.prioritas] - URUT_PR[b.prioritas]) || b.tanggal.localeCompare(a.tanggal)), batas = n[k] ?? 20;
      return (
        <div key={k} className={'nt-kolom w-' + WARNA_ST[k] + (atas === k ? ' atas' : '')}
          onDragOver={(e) => { if (seret) { e.preventDefault(); setAtas(k); } }} onDragLeave={() => setAtas('')}
          onDrop={(e) => { e.preventDefault(); setAtas(''); if (seret) pindah(seret, k); setSeret(null); }}>
          <div className="nt-kolom-kepala"><StatusPil s={k} /><span className="nt-jml">{isi.length}</span></div>
          <div className="nt-kartu-daftar">
            {isi.slice(0, batas).map((t) => (
              <div key={t.id} className="nt-kartu" draggable={t.milikSaya} onDragStart={() => setSeret(t)} onDragEnd={() => setSeret(null)}
                onClick={() => bukaTugas(t)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && bukaTugas(t)}>
                <div className="nt-kartu-judul"><Ikon n="halaman" /><span>{t.uraian}</span></div>
                {d.tim && <Orangnya nama={t.nama} foto={t.foto} />}
                <div className="nt-kartu-proyek">{ikonProyek({ ikon: t.proyekIkon, id: t.proyekId })} {t.proyek || NAMA_HARIAN}</div>
                <div className="nt-kartu-bawah"><PrioPil p={t.prioritas} />{t.kategori && <Pil w={warnaTag(t.kategori)}>{t.kategori}</Pil>}
                  {t.tenggat && t.status !== 'selesai' && <span className="nt-kecil"><Ikon n="calendar-clock" />{tgl(t.tenggat)}</span>}
                  {t.komentar.length > 0 && <span className="nt-kecil"><Ikon n="message-circle" />{t.komentar.length}</span>}</div>
              </div>))}
            {isi.length > batas && <button type="button" className="nt-lagi" onClick={() => setN((x) => ({ ...x, [k]: batas + 20 }))}>Muat lagi · {isi.length - batas}</button>}
            {!isi.length && <div className="nt-kolom-kosong">Kosong</div>}
            {k === 'rencana' && (d.kelola || d.catat) && <button type="button" className="nt-tambah" onClick={() => baru({ status: 'rencana' })}><Ikon n="plus" />Tugas baru</button>}
          </div>
        </div>);
    })}</div>
  );
}

/* ================= TAMPILAN: TABEL ================= */
function TabelSemua({ tugas, bukaTugas }: { tugas: Tugas[]; bukaTugas: (t: Tugas) => void }) {
  const [urut, setUrut] = useState<{ k: Kolom; naik: boolean }>({ k: 'tanggal', naik: false });
  const daftar = useMemo(() => {
    const nilai = (t: Tugas): string | number => ({ nama: t.uraian.toLowerCase(), status: URUT_ST[t.status], orang: t.nama, tanggal: t.tanggal, prioritas: URUT_PR[t.prioritas],
      ringkasan: t.keterangan, tag: t.kategori, berkas: t.tautan, proyek: t.proyek } as Record<Kolom, string | number>)[urut.k];
    return [...tugas].sort((a, b) => { const x = nilai(a), y = nilai(b); const h = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id'); return (urut.naik ? h : -h) || b.id - a.id; });
  }, [tugas, urut]);
  if (!tugas.length) return <div className="nt-kosong"><Ikon n="list-checks" />Tidak ada tugas yang cocok.</div>;
  return (<div className="nt-kelompok">
    <TabelTugas key={urut.k + urut.naik} tugas={daftar} kolom={['nama', 'status', 'orang', 'tanggal', 'prioritas', 'tag', 'proyek', 'ringkasan', 'berkas']} bukaTugas={bukaTugas} awalTampil={50}
      urut={urut} ubahUrut={(k) => setUrut((x) => ({ k, naik: x.k === k ? !x.naik : k === 'nama' || k === 'orang' || k === 'proyek' }))} />
    <div className="nt-kaki"><span /><span className="nt-rekap">JUMLAH <b>{tugas.length}</b></span></div>
  </div>);
}

/* ================= TAMPILAN: DAFTAR PROYEK ================= */
function DaftarProyek({ d, bukaProyek, baru }: { d: Data; bukaProyek: (p: Proyek) => void; baru: () => void }) {
  if (!d.proyek.length) return (<div className="nt-kosong"><Ikon n="folder-kanban" />Belum ada proyek.
    {d.kelola ? <button type="button" className="btn sm auto" onClick={baru}><Ikon n="plus" />Buat proyek pertama</button>
      : <span className="tiny">To-do Anda masuk ke <b>{NAMA_HARIAN}</b> sampai atasan membuat proyek.</span>}</div>);
  return (<div className="nt-proyek-grid">{pohon(d).akar.map((p) => {
    const g = rekapPohon(d, p), persen = g.total ? Math.round((g.tuntas / g.total) * 100) : 0;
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
        <div className="nt-progres"><i style={{ width: persen + '%' }} /></div>
        <span className="nt-kecil">{g.tuntas}/{g.total} tugas selesai · {persen}%{p.orang && !g.sub ? ` · ${p.orang} orang` : ''}{g.menit ? ` · ${jam(g.menit)}` : ''}</span>
      </button>);
  })}
  {d.kelola && <button type="button" className="nt-proyek-kartu baru" onClick={baru}><Ikon n="plus" />Proyek baru</button>}
  </div>);
}

/* ================= HALAMAN PROYEK ================= */
function DetailProyek({ p, d, segarkan, bukaTugas, bukaProyek }: { p: Proyek; d: Data; segarkan: () => void; bukaTugas: (t: Tugas) => void; bukaProyek: (p: Proyek) => void }) {
  const { bukaSheet, tutupSheet, yakin, toast, galat } = useAplikasi();
  const { anak, turunan } = pohon(d), subs = anak(p.id), dalam = new Set([p.id, ...turunan(p.id)]), g = rekapPohon(d, p);
  const isi = d.tugas.filter((t) => dalam.has(t.proyekId)).sort((a, b) => (URUT_ST[a.status] - URUT_ST[b.status]) || b.tanggal.localeCompare(a.tanggal));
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
        <Prop ic="chart-pie" k="Progres"><span className="nt-progres-teks"><span className="nt-progres kecil"><i style={{ width: (g.total ? (g.tuntas / g.total) * 100 : 0) + '%' }} /></span>{g.tuntas}/{g.total}{g.sub ? ' (termasuk sub proyek)' : ''}</span></Prop>
        <Prop ic="users" k="Terlihat oleh">{p.untukSemua ? 'Semua karyawan' : `Tim ${p.pemilik}`}</Prop>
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
        <div className="nt-sub-baris">{subs.map((x) => { const gx = rekapPohon(d, x); return (
          <button key={x.id} type="button" onClick={() => bukaProyek(x)}>
            <span className="nt-emoji">{ikonProyek(x)}</span><b>{x.nama}</b>
            {gx.sub > 0 && <span className="nt-sub-jml"><Ikon n="folder-kanban" />{gx.sub}</span>}
            <Pil w={WARNA_PR[x.status]} titik>{x.statusLabel}</Pil>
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

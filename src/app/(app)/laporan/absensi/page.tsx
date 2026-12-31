'use client';
/* Laporan absensi per tanggal / rentang tanggal: status setiap pegawai, bisa difilter & diekspor */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { NavigasiHalaman } from '@/components/NavigasiHalaman';
import { api } from '@/lib/klien/api';
import { keExcel } from '@/lib/klien/excel';
import { analisis, gambarGrafik, gambarPersen, INFO_KAT, namaFileLaporan, persen, type Analisis, type BarisAbs } from '@/lib/klien/laporanGrafik';
import { geserTgl, jamKerjaTeks, tglIndo, tglPendek, todayStr } from '@/lib/klien/format';

type Data = Record<string, any>;
const KAT: [string, string, string][] = [['hadir', 'Hadir', 'circle-check'], ['telat', 'Terlambat', 'clock-alert'], ['wfh', 'WFH', 'house'],
  ['dlk', 'Dinas', 'map-pin'], ['cuti', 'Cuti', 'plane'], ['izin', 'Izin / Sakit', 'file-heart'], ['alpa', 'Tanpa Ket.', 'circle-x'], ['libur', 'Libur', 'coffee']];
const WARNA: Record<string, string> = { hadir: 'b-green', cuti: 'b-purple', izin: 'b-amber', libur: 'b-gray', alpa: 'b-red', belum: 'b-gray' };

export default function LaporanAbsensi() {
  const { galat } = useAplikasi();
  const [dari, setDari] = useState(todayStr()), [sampai, setSampai] = useState(todayStr());
  const [data, setData] = useState<Data | null>(null);
  const [kat, setKat] = useState(''), [cari, setCari] = useState('');
  const [page, setPage] = useState(1);
  const muat = useCallback((a: string, b: string, kategori = kat, search = cari, halaman = page, all = false) => {
    setData(null);
    api<Data>('lap_harian', { dari: a, sampai: b || a, kategori, search, page: halaman, all }).then(setData).catch(galat);
  }, [galat, kat, cari, page]);
  useEffect(() => { muat(dari, sampai, kat, cari, page); }, [dari, sampai, kat, cari, page]);
  const cepat = (p: string) => {
    const h = todayStr();
    const [a, b] = p === 'kemarin' ? [geserTgl(h, -1), geserTgl(h, -1)] : p === 'bulan' ? [h.slice(0, 8) + '01', h] : [h, h];
    setDari(a); setSampai(b); setKat(''); setPage(1);
  };
  const baris = data?.baris ?? [];
  const banyakHari = data && data.dari !== data.sampai;
  const ekspor = async () => {
    try { const semua = await api<Data>('lap_harian', { dari: data?.dari, sampai: data?.sampai, kategori: kat, search: cari, all: true });
    await keExcel((semua.baris ?? []).map((b: Data) => ({ Tanggal: b.tanggal, NIK: b.nik, Nama: b.nama, Divisi: b.divisi, Jabatan: b.jabatan, Status: b.status,
    Masuk: b.masuk, Pulang: b.pulang, 'Telat (menit)': b.menitTelat, 'Jam Kerja': b.menitKerja ? jamKerjaTeks(b.menitKerja) : '', Catatan: b.catatan })),
  'Absensi', 'laporan-absensi-' + data?.dari + (banyakHari ? '_sd_' + data?.sampai : '')); } catch (e) { galat(e); }
  };

  return (<>
    <div className="card">
      <div className="lap-filter">
        <div><label style={{ marginTop: 0 }}>Dari</label><input type="date" value={dari} onChange={(e) => setDari(e.target.value)} /></div>
        <div><label style={{ marginTop: 0 }}>Sampai</label><input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} /></div>
        <button className="btn sm auto" onClick={() => muat(dari, sampai)}><Ikon n="search" />Tampilkan</button>
      </div>
      <div className="seg" style={{ marginTop: 12 }}>{[['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['bulan', 'Bulan ini']].map(([k, t]) =>
        <button key={k} onClick={() => cepat(k)}>{t}</button>)}</div>
    </div>
    <div className="kpis lap-kpi">{KAT.map(([k, t, ic]) => (
      <button key={k} className={'kpi lap-k' + (kat === k ? ' on' : '')} onClick={() => { setKat(kat === k ? '' : k); setPage(1); }}>
        <div className="ico"><Ikon n={ic} /></div><div className="v">{data?.ringkas[k] ?? 0}</div><div className="k">{t}</div></button>))}</div>
    {kat && data && <GrafikKategori dari={data.dari} sampai={data.sampai} kat={kat} />}
    <div className="card">
      <div className="page-head" style={{ margin: 0 }}><h3 style={{ margin: 0 }}><Ikon n="file-spreadsheet" />Absensi
        {data && <span className="m">{data.dari === data.sampai ? tglIndo(data.dari) : `${tglPendek(data.dari)} – ${tglPendek(data.sampai)}`}</span>}</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input placeholder="Cari nama / NIK / divisi" style={{ width: 220 }} value={cari} onChange={(e) => { setCari(e.target.value); setPage(1); }} />
          <button className="btn ghost sm auto" onClick={ekspor}><Ikon n="download" />Excel</button></div></div>
      {!data ? <div className="skel" style={{ height: 120, marginTop: 12 }} /> : baris.length ? (
        <div className="tblwrap"><table><thead><tr>{banyakHari && <th>Tanggal</th>}<th>NIK</th><th>Nama</th><th>Divisi</th><th>Status</th><th>Masuk</th>
          <th>Pulang</th><th className="r">Telat</th><th>Catatan</th></tr></thead><tbody>
          {baris.map((b: Data, i: number) => (
            <tr key={i}>{banyakHari && <td>{tglPendek(b.tanggal)}</td>}<td>{b.nik}</td><td><b>{b.nama}</b></td><td>{b.divisi || '-'}</td>
              <td><span className={'badge ' + (b.status === 'WFH' || b.status === 'Dinas Luar Kota' ? 'b-blue' : WARNA[b.kategori] ?? 'b-gray')}>{b.status}</span></td>
              <td className="num">{b.masuk || '-'}</td><td className="num">{b.pulang || '-'}</td>
              <td className="r num">{b.menitTelat ? <b style={{ color: 'var(--warning)' }}>{b.menitTelat} mnt</b> : '-'}</td>
              <td className="tiny muted" style={{ whiteSpace: 'normal', minWidth: 160 }}>{b.catatan}</td></tr>))}
      </tbody></table></div>) : <div className="empty"><Ikon n="inbox" />Tidak ada data.</div>}
      {data && <NavigasiHalaman page={data.page} total={data.total} totalPages={data.totalPages} ubah={setPage} />}
    </div>
  </>);
}

/* Grafik & persentase kategori terpilih untuk seluruh karyawan dalam periode; pratinjau = gambar JPG yang diunduh (2 halaman) */
function GrafikKategori({ dari, sampai, kat }: { dari: string; sampai: string; kat: string }) {
  const { galat } = useAplikasi();
  const [semua, setSemua] = useState<{ kunci: string; baris: BarisAbs[] } | null>(null);
  const [gambar, setGambar] = useState<{ kunci: string; url: [string, string]; blob: [Blob, Blob] } | null>(null);
  const kunciData = dari + '|' + sampai;
  useEffect(() => {
    if (semua?.kunci === kunciData) return;
    let batal = false;
    setSemua(null);
    api<Data>('lap_harian', { dari, sampai, all: true }).then((r) => { if (!batal) setSemua({ kunci: kunciData, baris: r.baris ?? [] }); }).catch(galat);
    return () => { batal = true; };
  }, [kunciData]);
  const a: Analisis | null = useMemo(() => (semua && semua.kunci === kunciData ? analisis(semua.baris, kat, dari, sampai) : null), [semua, kat, kunciData]);
  const kunciGambar = kunciData + '|' + kat;
  useEffect(() => {
    if (!a) return;
    let batal = false;
    Promise.all([gambarGrafik(a), gambarPersen(a)]).then(([g, p]) => {
      if (batal) return;
      setGambar((lama) => { lama?.url.forEach((u) => URL.revokeObjectURL(u)); return { kunci: kunciGambar, url: [URL.createObjectURL(g), URL.createObjectURL(p)], blob: [g, p] }; });
    }).catch(galat);
    return () => { batal = true; };
  }, [a]);
  useEffect(() => () => { setGambar((lama) => { lama?.url.forEach((u) => URL.revokeObjectURL(u)); return null; }); }, []);
  const siap = gambar?.kunci === kunciGambar && a;
  const unduh = (n: 0 | 1) => {
    if (!siap) return;
    const el = document.createElement('a');
    el.href = gambar.url[n]; el.download = namaFileLaporan(a, n ? '2-persentase' : '1-grafik');
    document.body.appendChild(el); el.click(); el.remove();
  };
  const info = INFO_KAT[kat];
  return (
    <div className="card">
      <div className="page-head" style={{ margin: 0 }}>
        <h3 style={{ margin: 0 }}><Ikon n="chart-pie" />Grafik &amp; Persentase · {info.judul}
          {a && <span className="m">{a.total.toLocaleString('id-ID')} {info.satuan} · {persen(a.total, a.basis)} · {a.orangKena} dari {a.orangTotal} karyawan</span>}</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost sm auto" disabled={!siap} onClick={() => unduh(0)}><Ikon n="image" />Hal. 1 Grafik</button>
          <button className="btn ghost sm auto" disabled={!siap} onClick={() => unduh(1)}><Ikon n="image" />Hal. 2 Persentase</button>
          <button className="btn sm auto" disabled={!siap} onClick={() => { unduh(0); setTimeout(() => unduh(1), 400); }}><Ikon n="download" />Unduh 2 halaman (JPG)</button>
        </div>
      </div>
      <p className="tiny muted" style={{ margin: '6px 0 0' }}>Seluruh karyawan dalam periode ini, tanpa filter pencarian. Pratinjau di bawah sama persis dengan gambar yang diunduh.</p>
      {!siap ? <div className="skel" style={{ height: 320, marginTop: 12 }} /> : (
        <div className="lap-grafik">
          <a href={gambar.url[0]} target="_blank" rel="noreferrer"><img src={gambar.url[0]} alt={`Grafik ${info.judul}`} /></a>
          <a href={gambar.url[1]} target="_blank" rel="noreferrer"><img src={gambar.url[1]} alt={`Persentase ${info.judul}`} /></a>
        </div>)}
    </div>);
}

'use client';
/* BPJS (HC / Finance / Super Admin): kepesertaan, nomor kartu, upah BPJS & iuran per karyawan — Ketenagakerjaan dan Kesehatan.
   Terintegrasi dengan payroll (slip memakai status ikut & upah di sini). Impor dari Excel rincian BPJS & ekspor rincian iuran. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { periodeTeks, rupiah, tglPendek, todayStr } from '@/lib/klien/format';
import { unduhRincianBpjs } from '@/lib/klien/excelBpjs';

type Data = Record<string, any>;
const NAMA = { tk: 'BPJS Ketenagakerjaan', kes: 'BPJS Kesehatan' } as const;

export default function Bpjs() {
  const { galat, bukaSheet } = useAplikasi();
  const [jenis, setJenis] = useState<'tk' | 'kes'>('tk');
  const [d, setD] = useState<Data | null>(null), [cari, setCari] = useState(''), [saring, setSaring] = useState('semua');
  const muat = useCallback(() => { setD(null); api<Data>('bp_daftar', { jenis }, true).then(setD).catch(galat); }, [jenis, galat]);
  useEffect(() => { muat(); }, [muat]);
  const tampil = useMemo(() => (d?.baris ?? []).filter((x: Data) => {
    if (saring === 'ikut' && !x.ikut) return false;
    if (saring === 'tidak' && x.ikut) return false;
    if (saring === 'tanpaKartu' && (!x.ikut || x.kartu)) return false;
    if (saring === 'lain' && !x.lain) return false;
    const q = cari.trim().toLowerCase();
    return !q || `${x.nama} ${x.nik} ${x.kartu} ${x.ktp} ${x.dept}`.toLowerCase().includes(q);
  }), [d, cari, saring]);
  const peserta = (d?.baris ?? []).filter((x: Data) => x.ikut);
  const jumlah = (k: string) => peserta.reduce((a: number, x: Data) => a + x[k], 0);
  const tk = jenis === 'tk', adaJp = tk && peserta.some((x: Data) => x.ikutJp);
  const s = d?.setelan, nLain = (d?.baris ?? []).filter((x: Data) => x.lain).length;

  return (<>
    <div className="seg" style={{ marginBottom: 12, maxWidth: 520 }}>
      <button className={tk ? 'on' : ''} onClick={() => setJenis('tk')}><Ikon n="briefcase" />BPJS Ketenagakerjaan</button>
      <button className={!tk ? 'on' : ''} onClick={() => setJenis('kes')}><Ikon n="heart-pulse" />BPJS Kesehatan</button></div>
    {!d ? <div className="card"><div className="skel" style={{ height: 240 }} /></div> : (<>
      <div className="kpis">{([['users', 'Peserta', String(peserta.length), 'c-blue'], ['wallet', 'Total upah', rupiah(jumlah('upah')), ''],
        ['building-2', 'Iuran perusahaan', rupiah(jumlah('perusahaan')), ''], ['user', 'Iuran karyawan (potong gaji)', rupiah(jumlah('karyawan')), ''],
        ['banknote', 'Total setoran / bulan', rupiah(jumlah('total')), 'c-green']] as string[][]).map(([ic, k, v, w]) =>
        <div key={k} className={'kpi ' + w}><div className="ico"><Ikon n={ic} /></div><div className="v" style={{ fontSize: 20 }}>{v}</div><div className="k">{k}</div></div>)}</div>
      {tk && (d.perluDaftar ?? []).length > 0 && <PerluDaftar l={d.perluDaftar} ubah={(id) => { const x = d.baris.find((b: Data) => b.id === id); if (x) bukaSheet(<FormPeserta jenis={jenis} x={x} selesai={muat} />); }} />}
      <div className="card">
        <div className="page-head" style={{ margin: 0 }}><h3 style={{ margin: 0 }}><Ikon n="shield-check" />{NAMA[jenis]}</h3>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm ghost auto" onClick={() => bukaSheet(<FormPesertaLain jenis={jenis} selesai={muat} />)} title="Peserta BPJS yang tidak punya akun karyawan di HRIS"><Ikon n="user-plus" />Tambah non-karyawan</button>
            <button className="btn sm ghost auto" onClick={() => bukaSheet(<ImportBpjs jenis={jenis} selesai={muat} />, { besar: true })}><Ikon n="upload" />Import Excel</button>
            <button className="btn sm ghost auto" onClick={() => unduhRincianBpjs(d, periodeTeks(todayStr().slice(0, 7))).catch(galat)}><Ikon n="download" />Rincian iuran (Excel)</button></div></div>
        <div className="tiny muted" style={{ marginTop: 6 }}>
          {tk ? <>Tarif: JKK {s.jkk}% · JKM {s.jkm}% · JHT {s.jht_p}% perusahaan + {s.jht_k}% karyawan{adaJp && <> · JP {s.jp_p}% + {s.jp_k}%</>}. NPP: <b>{d.npp || '— (isi di Aturan & Kebijakan)'}</b></>
            : <>Tarif: {s.bpjs_kes_p}% perusahaan + {s.bpjs_kes_k}% karyawan, batas upah {rupiah(s.bpjs_kes_batas)}.</>}
          {' '}Iuran karyawan otomatis dipotong di slip gaji. Upah BPJS kosong = gaji pokok + tunjangan tetap.
          {nLain > 0 && <> Termasuk {nLain} peserta bukan karyawan (tidak lewat slip gaji).</>}</div>
        <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
          <input placeholder="Cari nama, NIK, nomor kartu…" value={cari} onChange={(e) => setCari(e.target.value)} style={{ flex: '2 1 240px' }} />
          <select value={saring} onChange={(e) => setSaring(e.target.value)} style={{ flex: '1 1 180px' }}>
            <option value="semua">Semua ({d.baris.length})</option><option value="ikut">Peserta ({peserta.length})</option>
            <option value="tidak">Tidak ikut ({d.baris.length - peserta.length})</option><option value="tanpaKartu">Peserta tanpa nomor kartu</option>
            {nLain > 0 && <option value="lain">Bukan karyawan ({nLain})</option>}</select></div>
        <div className="tblwrap"><table><thead><tr><th>Karyawan</th><th>{tk ? 'No. KPJ' : 'No. Kartu'}</th><th>NIK KTP</th><th>Tgl lahir</th><th className="r">Upah</th>
          {tk ? <><th className="r">JKK</th><th className="r">JKM</th><th className="r">JHT perusahaan</th><th className="r">JHT karyawan</th>{adaJp && <><th className="r">JP perusahaan</th><th className="r">JP karyawan</th></>}</>
            : <><th className="r">Perusahaan</th><th className="r">Karyawan</th></>}
          <th className="r">Total</th><th /></tr></thead><tbody>
          {tampil.map((x: Data) => (
            <tr key={x.id} style={{ opacity: x.ikut ? 1 : 0.55 }}>
              <td><b>{x.nama}</b>{x.lain
                ? <div className="tiny muted"><span className="badge b-purple" style={{ marginRight: 6 }}>Bukan karyawan</span>{x.keterangan}</div>
                : <div className="tiny muted">{x.nik} · {x.jabatan || x.dept}</div>}</td>
              <td className="num">{x.kartu || (x.ikut ? <span className="badge b-amber">kosong</span> : '—')}</td>
              <td className="num tiny">{x.ktp || '—'}</td><td className="tiny">{x.lahir ? tglPendek(x.lahir) : '—'}</td>
              <td className="r num">{x.ikut ? <>{rupiah(x.upah)}{!x.upahKhusus && <div className="tiny muted">ikut gaji</div>}</> : <span className="badge b-gray">tidak ikut</span>}</td>
              {tk ? <><td className="r num">{x.ikut ? rupiah(x.iuran.jkk) : ''}</td><td className="r num">{x.ikut ? rupiah(x.iuran.jkm) : ''}</td>
                <td className="r num">{x.ikut ? rupiah(x.iuran.jhtP) : ''}</td><td className="r num">{x.ikut ? rupiah(x.iuran.jhtK) : ''}</td>
                {adaJp && <><td className="r num">{x.ikut && x.ikutJp ? rupiah(x.iuran.jpP) : ''}</td><td className="r num">{x.ikut && x.ikutJp ? rupiah(x.iuran.jpK) : ''}</td></>}</>
                : <><td className="r num">{x.ikut ? rupiah(x.iuran.kesP) : ''}</td><td className="r num">{x.ikut ? rupiah(x.iuran.kesK) : ''}</td></>}
              <td className="r num"><b>{x.ikut ? rupiah(x.total) : ''}</b></td>
              <td><button className="btn ghost sm auto" onClick={() => bukaSheet(x.lain ? <FormPesertaLain jenis={jenis} x={x} selesai={muat} /> : <FormPeserta jenis={jenis} x={x} selesai={muat} />)}><Ikon n="pencil" />Atur</button></td>
            </tr>))}
          {!tampil.length && <tr><td colSpan={12} className="muted" style={{ textAlign: 'center' }}>Tidak ada data.</td></tr>}
        </tbody></table></div>
      </div>
    </>)}
  </>);
}

function FormPeserta({ jenis, x, selesai }: { jenis: 'tk' | 'kes'; x: Data; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [v, setV] = useState({ ikut: !!x.ikut, ikutJp: !!x.ikutJp, kartu: x.kartu || '', ktp: x.ktp || '', lahir: x.lahir || '', upah: x.upahKhusus ? String(x.upah) : '' });
  const [kirim, setKirim] = useState(false);
  const simpan = () => { setKirim(true); api<{ pesan: string }>('bp_simpan', { jenis, userId: x.id, ...v }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch((e) => { galat(e); setKirim(false); }); };
  const sw = (on: boolean, ubah: () => void, judul: string, ket: string) => <div className="switch"><div><b>{judul}</b><div className="tiny muted">{ket}</div></div>
    <div className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} tabIndex={0} onClick={ubah} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); ubah(); } }} /></div>;
  return (<>
    <div className="dn-bar"><b>{NAMA[jenis]} · {x.nama}</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet}><Ikon n="x" />Tutup</button></div>
    {sw(v.ikut, () => setV({ ...v, ikut: !v.ikut }), `Ikut ${NAMA[jenis]}`, 'Bila tidak ikut, tidak ada iuran dan tidak dipotong di slip gaji')}
    {jenis === 'tk' && v.ikut && sw(v.ikutJp, () => setV({ ...v, ikutJp: !v.ikutJp }), 'Ikut Jaminan Pensiun (JP)', 'Iuran JP perusahaan + karyawan, dengan batas upah')}
    <label>{jenis === 'tk' ? 'Nomor KPJ' : 'Nomor kartu BPJS Kesehatan'}</label><input inputMode="numeric" value={v.kartu} onChange={(e) => setV({ ...v, kartu: e.target.value })} />
    <label>Upah BPJS (Rp) <span className="tiny muted">kosongkan = ikut gaji pokok + tunjangan tetap ({rupiah(x.upahGaji)})</span></label>
    <input inputMode="numeric" value={v.upah ? Number(v.upah.replace(/\D/g, '') || 0).toLocaleString('id-ID') : ''} onChange={(e) => setV({ ...v, upah: e.target.value.replace(/\D/g, '') })} placeholder={rupiah(x.upahGaji)} />
    <div className="row"><div><label>NIK KTP</label><input inputMode="numeric" maxLength={16} value={v.ktp} onChange={(e) => setV({ ...v, ktp: e.target.value.replace(/\D/g, '') })} /></div>
      <div><label>Tanggal lahir</label><input type="date" value={v.lahir} onChange={(e) => setV({ ...v, lahir: e.target.value })} /></div></div>
    <div className="tiny muted" style={{ marginTop: 6 }}>NIK KTP & tanggal lahir sama dengan data di Edit Karyawan (Biodata).</div>
    <button className="btn" disabled={kirim} onClick={simpan}><Ikon n="check" />Simpan</button>
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

/* peserta BPJS yang bukan karyawan HRIS: tanpa akun & tidak masuk payroll, tetapi ikut dihitung di daftar, total, dan Excel rincian */
function FormPesertaLain({ jenis, x, selesai }: { jenis: 'tk' | 'kes'; x?: Data; selesai: () => void }) {
  const { tutupSheet, toast, galat, yakin } = useAplikasi();
  const [v, setV] = useState({ nama: x?.nama ?? '', kartu: x?.kartu ?? '', ktp: x?.ktp ?? '', lahir: x?.lahir ?? '', upah: x ? String(x.upah) : '', ikutJp: !!x?.ikutJp, keterangan: x?.keterangan ?? '' });
  const [kirim, setKirim] = useState(false);
  const simpan = () => { setKirim(true); api<{ pesan: string }>('bp_lain_simpan', { jenis, id: x?.lainId ?? 0, ...v }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch((e) => { galat(e); setKirim(false); }); };
  const hapus = async () => {
    if (!x || !(await yakin(`Hapus ${x.nama} dari peserta ${NAMA[jenis]}?`, 'Hanya data BPJS ini yang dihapus.', { ya: 'Hapus' }))) return;
    api<{ pesan: string }>('bp_lain_hapus', { id: x.lainId }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch(galat);
  };
  return (<>
    <div className="dn-bar"><b>{x ? 'Ubah' : 'Tambah'} peserta bukan karyawan · {NAMA[jenis]}</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet}><Ikon n="x" />Tutup</button></div>
    <div className="note tiny">Untuk peserta BPJS yang <b>tidak punya akun karyawan</b> di HRIS. Ikut dihitung di jumlah peserta, total iuran, dan Excel rincian, tetapi tidak masuk payroll / slip gaji.</div>
    <label>Nama lengkap</label><input value={v.nama} onChange={(e) => setV({ ...v, nama: e.target.value })} placeholder="sesuai kartu BPJS" />
    <label>{jenis === 'tk' ? 'Nomor KPJ' : 'Nomor kartu BPJS Kesehatan'}</label><input inputMode="numeric" value={v.kartu} onChange={(e) => setV({ ...v, kartu: e.target.value })} />
    <label>Upah BPJS (Rp)</label>
    <input inputMode="numeric" value={v.upah ? Number(v.upah.replace(/\D/g, '') || 0).toLocaleString('id-ID') : ''} onChange={(e) => setV({ ...v, upah: e.target.value.replace(/\D/g, '') })} placeholder="mis. 2.500.000" />
    <div className="row"><div><label>NIK KTP</label><input inputMode="numeric" maxLength={16} value={v.ktp} onChange={(e) => setV({ ...v, ktp: e.target.value.replace(/\D/g, '') })} /></div>
      <div><label>Tanggal lahir</label><input type="date" value={v.lahir} onChange={(e) => setV({ ...v, lahir: e.target.value })} /></div></div>
    {jenis === 'tk' && <label className="bp-cek" style={{ marginTop: 10 }}><input type="checkbox" checked={v.ikutJp} onChange={(e) => setV({ ...v, ikutJp: e.target.checked })} /><span>Ikut Jaminan Pensiun (JP)</span></label>}
    <label>Keterangan <span className="tiny muted">(opsional)</span></label><input maxLength={200} value={v.keterangan} onChange={(e) => setV({ ...v, keterangan: e.target.value })} placeholder="mis. didaftarkan yayasan, bukan karyawan" />
    <button className="btn" disabled={kirim} onClick={simpan}><Ikon n="check" />{x ? 'Simpan' : 'Daftarkan'}</button>
    {x && <button className="btn ghost" style={{ color: 'var(--danger)' }} onClick={hapus}><Ikon n="trash-2" />Hapus peserta ini</button>}
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

/* ---------------- impor dari Excel rincian BPJS ---------------- */
const KOLOM: [string, string[]][] = [
  ['kartu', ['kpj', 'nokpj', 'nomorkpj', 'nokartu', 'nomorkartu', 'nobpjs', 'nomorbpjs', 'nokartubpjs', 'nomorpeserta', 'nopeserta']],
  ['ktp', ['nik', 'noktp', 'nomorktp', 'nikktp', 'nik ktp', 'nomorindukkependudukan']],
  ['nama', ['nama', 'namakaryawan', 'namapeserta', 'namalengkap', 'namatenagakerja']],
  ['lahir', ['tanggallahir', 'tgllahir', 'lahir', 'tgllhr']],
  ['upah', ['upah', 'upahbpjs', 'upahdilaporkan', 'gaji', 'upahtk', 'gajidilaporkan']],
];
const judul = (t: unknown) => String(t ?? '').toLowerCase().replace(/[^a-z]/g, '');
const tglIso = (v: unknown): string => {
  if (v instanceof Date && !isNaN(+v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const t = String(v ?? '').trim(), a = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (a) return `${a[3]}-${a[2].padStart(2, '0')}-${a[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : '';
};

function ImportBpjs({ jenis, selesai }: { jenis: 'tk' | 'kes'; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [baris, setBaris] = useState<Data[]>([]), [hasil, setHasil] = useState<Data | null>(null), [pasangan, setPasangan] = useState<Record<string, number>>({});
  const [proses, setProses] = useState(false), [salah, setSalah] = useState(''), [beres, setBeres] = useState(false), [info, setInfo] = useState<string[]>([]);
  const [nonaktifLain, setNonaktifLain] = useState(true), [matikanJp, setMatikanJp] = useState(true);
  const periksa = async (data: Data[], psg: Record<string, number>, simpan = 0) => {
    setProses(true);
    try {
      const r = await api<Data>('bp_impor', { jenis, baris: data, pasangan: psg, simpan, nonaktifLain, matikanJp: jenis === 'tk' && matikanJp });
      setHasil(r);
      if (!simpan) setPasangan((p) => { const o = { ...p }; for (const h of r.hasil) if (h.perluKonfirmasi && o[h.baris] === undefined) o[h.baris] = h.userId; return o; });
      if (simpan) { setBeres(true); toast(`${r.jumlahUbah} karyawan diperbarui`); selesai(); }
    } catch (e) { galat(e); }
    setProses(false);
  };
  const baca = async (file?: File) => {
    if (!file) return;
    setSalah(''); setHasil(null); setBeres(false); setPasangan({});
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      let rows: unknown[][] = [], iJ = -1;
      for (const n of wb.SheetNames) {
        const r = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: '', raw: true });
        const i = r.slice(0, 20).findIndex((x) => x.some((c) => judul(c) === 'nama') && x.some((c) => KOLOM.some(([k, al]) => k !== 'nama' && al.includes(judul(c)))));
        if (i >= 0) { rows = r; iJ = i; break; }
      }
      if (iJ < 0) throw new Error('Judul kolom (Nama, KPJ / No. Kartu, NIK, Tanggal Lahir, Upah) tidak ditemukan.');
      const kolom = rows[iJ].map((c) => KOLOM.find(([, al]) => al.includes(judul(c)))?.[0] ?? null);
      const data: Data[] = [];
      rows.slice(iJ + 1).forEach((r, i) => {
        const o: Data = { _baris: iJ + i + 2 };
        kolom.forEach((k, j) => {
          if (!k || o[k] !== undefined) return;
          const v = r[j];
          o[k] = k === 'lahir' ? tglIso(v) : typeof v === 'number' && k !== 'upah' ? String(Math.round(v)) : String(v ?? '').trim();
        });
        if (o.nama && !/^total/i.test(String(o.nama))) data.push(o);
      });
      if (!data.length) throw new Error('Tidak ada baris data.');
      const dikenal = [...new Set(kolom.filter(Boolean))];
      setInfo([`${data.length} baris · kolom terbaca: ${dikenal.join(', ')}`, ...(jenis === 'tk' && !rows[iJ].some((c) => /jp|pensiun/i.test(String(c))) ? ['File tidak memuat Jaminan Pensiun (JP).'] : [])]);
      setBaris(data); periksa(data, {});
    } catch (e) { setSalah(e instanceof Error ? e.message : 'File tidak bisa dibaca'); }
  };
  const pilih = (no: number, uid: number) => { const p = { ...pasangan, [no]: uid }; setPasangan(p); periksa(baris, p); };
  const H: Data[] = hasil?.hasil ?? [], n = (a: string) => H.filter((h) => h.aksi === a).length, konfirmasi = H.filter((h) => h.perluKonfirmasi).length;
  return (<>
    <div className="dn-bar"><b>Import {NAMA[jenis]}</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet}><Ikon n="x" />Tutup</button></div>
    <div className="note tiny">Untuk file rincian BPJS (mis. “Data BPJS TK.xlsx”): mengisi <b>nomor kartu, NIK KTP, tanggal lahir, upah BPJS</b> dan menandai karyawan sebagai peserta.
      Dicocokkan lewat NIK KTP, nomor kartu, lalu nama. Nama yang hanya <b>mirip</b> (ejaan berbeda / disingkat) perlu dikonfirmasi dulu.</div>
    {!beres && <label className="dn-unggah" style={{ marginTop: 12 }}><Ikon n="upload" /><span>{proses ? 'Memeriksa…' : 'Pilih file Excel (.xlsx / .xls / .csv)'}</span>
      <input type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { baca(e.target.files?.[0]); e.target.value = ''; }} /></label>}
    {salah && <div className="err" style={{ marginTop: 10 }}>{salah}</div>}
    {info.length > 0 && <div className="tiny muted" style={{ marginTop: 8 }}>{info.map((t, i) => <div key={i}>{t}</div>)}</div>}
    {hasil && !beres && <>
      <label className="bp-cek" style={{ marginTop: 10 }}><input type="checkbox" checked={nonaktifLain} onChange={(e) => { setNonaktifLain(e.target.checked); }} />
        <span>Karyawan aktif yang tidak ada di file dianggap <b>tidak ikut</b> {NAMA[jenis]}</span></label>
      {jenis === 'tk' && <label className="bp-cek"><input type="checkbox" checked={matikanJp} onChange={(e) => setMatikanJp(e.target.checked)} /><span>Matikan Jaminan Pensiun (JP) untuk semua karyawan</span></label>}
      <button type="button" className="btn ghost sm auto" disabled={proses} onClick={() => periksa(baris, pasangan)}><Ikon n="repeat" />Perbarui pratinjau</button>
    </>}
    {hasil && <>
      <div className="bp-ringkas">
        <span className="badge b-blue">{n('ubah')} {beres ? 'diperbarui' : 'akan diperbarui'}</span><span className="badge b-gray">{n('sama')} sudah sesuai</span>
        {konfirmasi > 0 && !beres && <span className="badge b-amber">{konfirmasi} nama mirip — periksa pilihannya</span>}
        {n('gagal') > 0 && <span className="badge b-red">{n('gagal')} belum cocok</span>}
        {H.some((h) => h.catatan?.length) && <span className="badge b-amber">{H.filter((h) => h.catatan?.length).length} baris perlu dicek di file</span>}
        {hasil.tidakAda?.length > 0 && <span className="badge b-gray" title={hasil.tidakAda.join(', ')}>{hasil.tidakAda.length} {beres ? 'diset' : 'akan diset'} tidak ikut</span>}
        {hasil.jpDimatikan > 0 && <span className="badge b-gray">JP {beres ? 'dimatikan' : 'akan dimatikan'} untuk {hasil.jpDimatikan}</span>}</div>
      <div className="tblwrap" style={{ marginTop: 8, maxHeight: 440 }}><table><thead><tr><th>Baris</th><th>Nama di file</th><th>Karyawan HRIS</th><th>Perubahan</th></tr></thead><tbody>
        {H.map((h) => {
          const bisaPilih = !beres && (h.perluKonfirmasi || (h.aksi === 'gagal' && !h.userId) || h.cara === 'dipilih HC' || h.aksi === 'lewati' || h.lainPilih);
          return (<tr key={h.baris} style={{ background: h.perluKonfirmasi ? 'var(--warning-soft, rgba(245,158,11,.08))' : undefined }}>
            <td>{h.baris}</td><td>{h.namaFile}</td>
            <td>{bisaPilih ? <select value={pasangan[h.baris] ?? 0} onChange={(e) => pilih(h.baris, +e.target.value)} style={{ minWidth: 220, margin: 0 }}>
              <option value={0}>— lewati —</option>
              <option value={-1}>＋ Daftarkan sebagai peserta bukan karyawan</option>
              {(h.kandidat ?? []).map((k: Data) => <option key={k.id} value={k.id}>{k.nama} ({k.skor}% mirip)</option>)}
              <optgroup label="Semua karyawan aktif">{(hasil.pilihan ?? []).map((k: Data) => <option key={'s' + k.id} value={k.id}>{k.nama} · {k.nik}</option>)}</optgroup></select>
              : h.userId ? <><b>{h.nama}</b><div className="tiny muted">{h.nik} · cocok lewat {h.cara}</div></>
                : h.lain ? <><b>{h.nama}</b><div className="tiny muted"><span className="badge b-purple">Bukan karyawan</span> {h.cara}</div></> : <span className="muted">—</span>}</td>
            <td className="tiny">{h.aksi === 'gagal' || h.aksi === 'lewati' ? <span className={h.aksi === 'gagal' ? 'red-teks' : 'muted'}>{h.pesan}</span>
              : h.aksi === 'sama' ? <span className="muted">Sudah sesuai</span> : (h.perubahan as string[]).map((p, j) => <div key={j}>{p}</div>)}
              {(h.catatan ?? []).map((c: string, j: number) => <div key={'c' + j} style={{ color: 'var(--warning)' }}>⚠ {c}</div>)}</td></tr>);
        })}
      </tbody></table></div>
      {!beres && <button className="btn" disabled={proses || !(n('ubah') + konfirmasi + (hasil.tidakAda?.length ?? 0) + (hasil.jpDimatikan ?? 0))} onClick={() => periksa(baris, pasangan, 1)}>
        <Ikon n="check" />{proses ? 'Menyimpan…' : 'Simpan semua'}</button>}
    </>}
    <button className="btn ghost" onClick={tutupSheet}>{beres ? 'Selesai' : 'Batal'}</button>
  </>);
}

/* Pengingat: karyawan yang (hampir) memasuki bulan kerja ke-4 tetapi belum punya nomor BPJS Ketenagakerjaan */
function PerluDaftar({ l, ubah }: { l: Data[]; ubah: (id: number) => void }) {
  const lewat = l.filter((k) => k.hari <= 0).length, [semua, setSemua] = useState(false), tampil = semua ? l : l.slice(0, 5);
  return (
    <div className="card" style={{ borderColor: 'var(--warning)' }}>
      <div className="page-head" style={{ margin: 0 }}><h3 style={{ margin: 0 }}><Ikon n="bell" />Perlu didaftarkan BPJS Ketenagakerjaan
        <span className="m">{lewat} sudah masuk bulan kerja ke-4{l.length - lewat ? ` · ${l.length - lewat} segera (≤ 7 hari)` : ''}</span></h3></div>
      <div className="tiny muted" style={{ marginTop: 4 }}>Karyawan wajib didaftarkan saat memasuki bulan kerja ke-4 (tanggal masuk + 3 bulan). HC &amp; Super Admin mendapat notifikasi H-7 dan saat bulan ke-4 dimulai.
        Daftar ini hilang sendiri setelah nomor kartu diisi.</div>
      <div className="tblwrap" style={{ marginTop: 10 }}><table><thead><tr><th>Nama</th><th>Divisi</th><th>Tgl masuk</th><th>Masuk bulan ke-4</th><th>Status</th><th /></tr></thead><tbody>
        {tampil.map((k) => (
          <tr key={k.id}><td><b>{k.nama}</b><div className="tiny muted">{k.nik}{k.jabatan ? ` · ${k.jabatan}` : ''}</div></td><td>{k.dept || '-'}</td>
            <td className="num">{tglPendek(k.tglMasuk)}</td><td className="num">{tglPendek(k.bulan4)}</td>
            <td><span className={'badge ' + (k.hari > 0 ? 'b-amber' : 'b-red')}>{k.hari > 0 ? `${k.hari} hari lagi` : k.hari === 0 ? 'Mulai hari ini' : (-k.hari > 60 ? `Lewat ${Math.floor(-k.hari / 30)} bulan` : `Lewat ${-k.hari} hari`)}</span>
              {k.ikut && <> <span className="badge b-gray" title="Tercatat ikut BPJS TK di payroll, tetapi nomor kartu masih kosong">Nomor belum diisi</span></>}</td>
            <td className="r"><button className="btn ghost sm auto" onClick={() => ubah(k.id)}><Ikon n="pencil" />Isi nomor</button></td></tr>))}
      </tbody></table></div>
      {l.length > 5 && <button className="btn ghost sm auto" style={{ marginTop: 8 }} onClick={() => setSemua(!semua)}>{semua ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${l.length})`}</button>}
    </div>);
}

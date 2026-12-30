'use client';
/* Slip gaji milik sendiri (hanya periode yang sudah final) */
import { useEffect, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { useLihatSlip } from '@/components/Keuangan';
import { api } from '@/lib/klien/api';
import { periodeTeks, rupiah } from '@/lib/klien/format';
import { NavigasiHalaman, type HalamanData } from '@/components/NavigasiHalaman';

type Data = Record<string, any>;
type SlipBerkas = { id: number; nama: string; url: string; mime: string; ukuran: number; periode: string; tanggal: string };
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export default function SlipSaya() {
  const { galat } = useAplikasi();
  const lihat = useLihatSlip();
  const [l, setL] = useState<HalamanData<Data> | null>(null), [page, setPage] = useState(1);
  const [th, setTh] = useState(''), [bl, setBl] = useState(''), [berkas, setBerkas] = useState<SlipBerkas[] | null>(null);
  const cari = th && bl ? `${th}-${bl}` : th || (bl ? `-${bl}` : '');
  useEffect(() => { setL(null); api<HalamanData<Data>>('py_slip_saya', { search: cari, page }).then(setL).catch(galat); }, [galat, cari, page]);
  useEffect(() => { setBerkas(null); api<SlipBerkas[]>('slipb_saya', { tahun: th, bulan: bl }).then(setBerkas).catch(galat); }, [galat, th, bl]);
  const tahunIni = new Date().getFullYear();
  const kosong = l && berkas && !l.items.length && !berkas.length;
  return (
    <div className="sempit">
      <div className="card"><h3><Ikon n="banknote" />Slip Gaji Saya</h3>
        <div className="tiny muted">Slip gaji dari Finance bisa dilihat dan diunduh di sini. Pilih bulan dan tahun untuk mencari slip tertentu.</div>
        <div className="row" style={{ marginTop: 12 }}>
          <div><label style={{ marginTop: 0 }}>Bulan</label><select aria-label="Bulan" value={bl} onChange={(e) => { setBl(e.target.value); setPage(1); }}>
            <option value="">Semua bulan</option>{BULAN.map((b, n) => <option key={b} value={String(n + 1).padStart(2, '0')}>{b}</option>)}</select></div>
          <div><label style={{ marginTop: 0 }}>Tahun</label><select aria-label="Tahun" value={th} onChange={(e) => { setTh(e.target.value); setPage(1); }}>
            <option value="">Semua tahun</option>{[0, 1, 2, 3].map((d) => String(tahunIni - d)).map((y) => <option key={y}>{y}</option>)}</select></div>
        </div>
        {!berkas ? <div className="skel" style={{ height: 70, marginTop: 12 }} /> : berkas.map((x) => (
          <div key={'b' + x.id} className="pg-item" style={{ marginTop: 10 }}>
            <div className="ic"><Ikon n="file-text" /></div>
            <div style={{ flex: 1, minWidth: 0 }}><div className="jd">{BULAN[+x.periode.slice(5, 7) - 1]} {x.periode.slice(0, 4)}</div>
              <div className="ringkas">{x.mime === 'application/pdf' ? 'PDF' : 'Gambar'} · {(x.ukuran / 1024).toFixed(0)} KB</div></div>
            <div className="row" style={{ gap: 6, flex: '0 0 auto' }}>
              <a className="btn ghost sm auto" href={x.url} target="_blank" rel="noopener noreferrer"><Ikon n="eye" />Lihat</a>
              <a className="btn sm auto" href={x.url + '&unduh=1'}><Ikon n="download" />Unduh</a></div>
          </div>))}
        {!l ? <div className="skel" style={{ height: 70, marginTop: 12 }} /> : l.items.length ? <>{l.items.map((x) => (
          <div key={x.id} className="pg-item" role="button" tabIndex={0} onClick={() => lihat(x.id)} onKeyDown={(e) => { if (e.key === 'Enter') lihat(x.id); }}>
            <div className="ic"><Ikon n="banknote" /></div>
            <div style={{ flex: 1, minWidth: 0 }}><div className="jd">{periodeTeks(x.periode)}</div>
              <div className="ringkas">Pendapatan {rupiah(x.totalPendapatan)} · potongan {rupiah(x.totalPotongan)}</div></div>
            <div style={{ textAlign: 'right' }}><div className="tiny muted">Diterima</div><b className="num" style={{ fontSize: 16 }}>{rupiah(x.thp)}</b></div>
          </div>))}<NavigasiHalaman page={l.page} total={l.total} totalPages={l.totalPages} ubah={setPage} /></> : kosong ? <div className="empty"><Ikon n="banknote" />{th || bl ? 'Belum ada slip gaji untuk bulan / tahun ini.' : 'Belum ada slip gaji.'}</div> : null}
      </div>
    </div>
  );
}

'use client';
/* Tanda "sudah direkap & dibayar" untuk lembur dan DLK (arahan HRD 18 Des 2026).
   Dipakai di tombol Rincian laporan Lembur dan Dinas Luar Kota: HC mencentang baris yang disetujui, lalu menandainya dibayar
   untuk periode gaji tertentu. Baris yang sudah ditandai tidak dihitung lagi di rekap Excel Finance periode lain. */
import { useState, type ReactNode } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { periodeTeks, tglPendek } from '@/lib/klien/format';

export type InfoBayar = { periode: string; waktu: string; oleh: string } | null;
type Baris = { id: number; status: string; dibayar: InfoBayar };

export function LencanaBayar({ b }: { b: InfoBayar }) {
  if (!b) return null;
  return (<div className="tb-lencana"><span className="badge b-green"><Ikon n="badge-check" />Dibayar · {periodeTeks(b.periode)}</span>
    <span className="tiny muted">ditandai {b.oleh || '-'}{b.waktu && ', ' + tglPendek(b.waktu.slice(0, 10))}</span></div>);
}

export function RincianBayar<T extends Baris>({ jenis, rows, periodeKini, admin, render, selesai }: {
  jenis: 'lembur' | 'dlk'; rows: T[]; periodeKini: string; admin: boolean; render: (r: T) => ReactNode; selesai: () => void;
}) {
  const { toast, galat, yakin, tutupSheet } = useAplikasi();
  const [pilih, setPilih] = useState<Set<number>>(new Set()), [periode, setPeriode] = useState(periodeKini), [kirim, setKirim] = useState(false);
  const nama = jenis === 'lembur' ? 'lembur' : 'hari DLK';
  const setuju = rows.filter((r) => r.status === 'Disetujui');
  const belum = setuju.filter((r) => !r.dibayar), sudah = setuju.filter((r) => r.dibayar);
  const idBelum = belum.filter((r) => pilih.has(r.id)).map((r) => r.id), idSudah = sudah.filter((r) => pilih.has(r.id)).map((r) => r.id);
  const ubah = (id: number) => setPilih((x) => { const b = new Set(x); if (b.has(id)) b.delete(id); else b.add(id); return b; });
  const jalan = async (batal: boolean) => {
    const ids = batal ? idSudah : idBelum;
    if (batal && !(await yakin(`Batalkan tanda dibayar untuk ${ids.length} ${nama}?`, 'Baris ini akan kembali dihitung di rekap Excel Finance.', { ya: 'Batalkan tanda' }))) return;
    setKirim(true);
    try {
      const r = await api<{ pesan: string }>('lap_tandai_bayar', { jenis, ids, periode, batal });
      toast(r.pesan); tutupSheet(); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (<>
    {setuju.length > 0 && <div className="note tb-ringkas">
      <span><b>{sudah.length}</b> dari <b>{setuju.length}</b> {nama} disetujui sudah ditandai <b>dibayar</b>.</span>
      {admin && belum.length > 0 && <button type="button" className="btn ghost sm auto" onClick={() => setPilih(new Set([...pilih, ...belum.map((r) => r.id)]))}>
        <Ikon n="list-checks" />Pilih semua yang belum ({belum.length})</button>}
    </div>}
    {rows.map((r) => (
      <div key={r.id} className={'item tb-baris' + (pilih.has(r.id) ? ' on' : '')}>
        {admin && r.status === 'Disetujui' && <label className="tb-cek" aria-label="Pilih"><input type="checkbox" checked={pilih.has(r.id)} onChange={() => ubah(r.id)} /></label>}
        <div className="tb-isi">{render(r)}<LencanaBayar b={r.dibayar} /></div>
      </div>))}
    {admin && pilih.size > 0 && <div className="tb-aksi">
      <div className="tb-periode"><label>Dibayar di periode gaji</label><input type="month" value={periode} onChange={(e) => e.target.value && setPeriode(e.target.value)} /></div>
      <div className="row">
        {idBelum.length > 0 && <button className="btn" disabled={kirim} onClick={() => jalan(false)}><Ikon n="badge-check" />Tandai dibayar ({idBelum.length})</button>}
        {idSudah.length > 0 && <button className="btn ghost" disabled={kirim} onClick={() => jalan(true)}><Ikon n="undo-2" />Batalkan tanda ({idSudah.length})</button>}
      </div>
    </div>}
  </>);
}

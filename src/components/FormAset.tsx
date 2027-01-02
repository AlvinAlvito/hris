'use client';
/* Form aset barang yang dipegang karyawan — dipakai di "Aset Saya" (karyawan) dan menu Aset → Aset Karyawan (HC). */
import { useCallback, useEffect, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { todayStr } from '@/lib/klien/format';
import { InputFotoAset, unggahFotoAset } from '@/components/AsetFotoQr';

export type AsetBarang = { id: number; userId: number | null; nama: string; nik: string; divisi: string; jenis: string; tipe: string; nomorSeri: string; sejak: string | null;
  kondisi: 'baik' | 'perlu_perbaikan' | 'rusak'; keterangan: string; status: 'dipegang' | 'dikembalikan'; tglKembali: string | null; diverifikasi: boolean;
  verifikasiOleh: string; verifikasiAt: string | null; dibuatNama: string; diubah: string; foto: string; kode: string };
export const LABEL_KONDISI: Record<string, string> = { baik: 'Baik', perlu_perbaikan: 'Perlu perbaikan', rusak: 'Rusak' };
export const WARNA_KONDISI: Record<string, string> = { baik: 'b-green', perlu_perbaikan: 'b-amber', rusak: 'b-red' };

export function FormAset({ a, jenis, karyawan, selesai }: { a: AsetBarang | null; jenis: string[]; karyawan?: { id: number; nama: string; divisi?: string }[]; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [v, setV] = useState({ userId: a?.userId ? String(a.userId) : '', jenis: a?.jenis ?? '', tipe: a?.tipe ?? '', nomorSeri: a?.nomorSeri ?? '', sejak: a?.sejak ?? '',
    kondisi: a?.kondisi ?? 'baik', keterangan: a?.keterangan ?? '' });
  const [kirim, setKirim] = useState(false), [foto, setFoto] = useState<File | null>(null);
  const set = (f: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [f]: e.target.value }));
  const simpan = async () => {
    if (karyawan && !v.userId) { toast('Pilih karyawan pemegang aset', true); return; }
    if (!v.jenis) { toast('Pilih jenis aset', true); return; }
    setKirim(true);
    try {
      const r = await api<{ pesan: string; id?: number }>('asb_simpan', { id: a?.id ?? 0, ...v, userId: Number(v.userId) || 0 });
      const id = r.id ?? a?.id;
      if (foto && id) { try { await unggahFotoAset('barang', id, foto); } catch (e) { galat(e); } }
      tutupSheet(); toast(r.pesan + (foto && id ? ' · foto tersimpan' : '')); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (<>
    <h3><Ikon n="briefcase" />{a ? 'Ubah' : 'Tambah'} Aset</h3>
    {karyawan && <><label style={{ marginTop: 0 }}>Karyawan pemegang *</label>
      <select value={v.userId} onChange={set('userId')}><option value="">— pilih karyawan —</option>
        {karyawan.map((k) => <option key={k.id} value={k.id}>{k.nama}{k.divisi ? ` · ${k.divisi}` : ''}</option>)}</select></>}
    <label style={karyawan ? undefined : { marginTop: 0 }}>Jenis aset *</label>
    <select value={v.jenis} onChange={set('jenis')}><option value="">— pilih jenis aset —</option>
      {(a?.jenis && !jenis.includes(a.jenis) ? [...jenis, a.jenis] : jenis).map((j) => <option key={j} value={j}>{j}</option>)}</select>
    {!karyawan && <div className="tiny muted" style={{ marginTop: 4 }}>Jenisnya tidak ada? Pilih &quot;Lainnya&quot; dan jelaskan di keterangan, atau minta GA menambahkannya.</div>}
    <label>Merk / tipe *</label><input value={v.tipe} onChange={set('tipe')} placeholder="mis. Lenovo ThinkPad E14 / Samsung Galaxy A15" maxLength={150} />
    <div className="row">
      <div><label>Dipegang sejak *</label><input type="date" value={v.sejak ?? ''} max={todayStr()} onChange={set('sejak')} /></div>
      <div><label>Kondisi</label><select value={v.kondisi} onChange={set('kondisi')}>{Object.entries(LABEL_KONDISI).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
    </div>
    <label>Nomor seri / kode inventaris <span className="tiny muted">(opsional)</span></label>
    <input value={v.nomorSeri} onChange={set('nomorSeri')} placeholder="mis. SN PF3XK2AB / INV-IT-014" maxLength={100} />
    <label>Keterangan <span className="tiny muted">(opsional)</span></label>
    <input value={v.keterangan} onChange={set('keterangan')} placeholder="mis. termasuk charger & tas laptop" maxLength={500} />
    <InputFotoAset foto={a?.foto} pilih={setFoto} />
    {!karyawan && <div className="tiny muted" style={{ marginTop: 8 }}>Data aset akan diperiksa dan diverifikasi oleh HC.</div>}
    <button className="btn" style={{ marginTop: 14 }} disabled={kirim} onClick={simpan}><Ikon n="check" />Simpan</button>
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

/* konfirmasi pengembalian aset (tanggal bisa diubah) */
export function FormKembali({ a, selesai }: { a: AsetBarang; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [tgl, setTgl] = useState(todayStr()), [kirim, setKirim] = useState(false);
  const simpan = () => {
    setKirim(true);
    api<{ pesan: string }>('asb_kembalikan', { id: a.id, tanggal: tgl }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch((e) => { galat(e); setKirim(false); });
  };
  return (<>
    <h3><Ikon n="undo-2" />Aset dikembalikan</h3>
    <p style={{ marginTop: 0 }}><b>{a.jenis}</b> · {a.tipe}{a.nama && <> — dipegang {a.nama}</>}</p>
    <label>Tanggal dikembalikan</label><input type="date" value={tgl} min={a.sejak ?? undefined} max={todayStr()} onChange={(e) => setTgl(e.target.value)} />
    <div className="tiny muted" style={{ marginTop: 6 }}>Data tetap tersimpan sebagai riwayat.</div>
    <button className="btn" style={{ marginTop: 14 }} disabled={kirim} onClick={simpan}><Ikon n="check" />Tandai dikembalikan</button>
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

/* GA / HC: kelola daftar pilihan jenis aset (tambah, ganti nama, hapus yang belum dipakai) */
type JenisAset = { id: number; nama: string; akhir: boolean; dipakai: number };
export function KelolaJenisAset({ selesai }: { selesai: () => void }) {
  const { tutupSheet, toast, galat, yakin } = useAplikasi();
  const [l, setL] = useState<JenisAset[] | null>(null);
  const [baru, setBaru] = useState(''), [ubah, setUbah] = useState<{ id: number; nama: string; akhir: boolean } | null>(null), [kirim, setKirim] = useState(false);
  const muat = useCallback(() => { api<{ jenis: JenisAset[] }>('asb_jenis_daftar', {}, true).then((r) => setL(r.jenis)).catch(galat); }, [galat]);
  useEffect(() => { muat(); }, [muat]);
  const jalan = (aksi: string, data: Record<string, unknown>, lalu?: () => void) => {
    setKirim(true);
    api<{ pesan: string }>(aksi, data).then((r) => { toast(r.pesan); lalu?.(); muat(); selesai(); }).catch(galat).finally(() => setKirim(false));
  };
  const hapus = async (j: JenisAset) => {
    if (!(await yakin(`Hapus jenis "${j.nama}"?`, 'Jenis ini tidak akan muncul lagi di pilihan form aset.', { ya: 'Hapus' }))) return;
    jalan('asb_jenis_hapus', { id: j.id });
  };
  return (<>
    <h3><Ikon n="tag" />Jenis Aset</h3>
    <div className="tiny muted" style={{ marginTop: -6, marginBottom: 10 }}>Daftar ini menjadi pilihan &quot;Jenis aset&quot; di form aset (menu Aset dan Aset Saya karyawan).</div>
    <div className="as-jenis-baru">
      <input value={baru} onChange={(e) => setBaru(e.target.value)} placeholder="Jenis baru, mis. Tablet gambar" maxLength={60}
        onKeyDown={(e) => { if (e.key === 'Enter' && baru.trim()) jalan('asb_jenis_simpan', { nama: baru }, () => setBaru('')); }} />
      <button className="btn sm auto" disabled={kirim || baru.trim().length < 2} onClick={() => jalan('asb_jenis_simpan', { nama: baru }, () => setBaru(''))}><Ikon n="plus" />Tambah</button>
    </div>
    {!l ? <div className="skel" style={{ height: 160, marginTop: 10 }} /> : <div className="as-jenis-daftar">{l.map((j) => ubah?.id === j.id ? (
      <div key={j.id} className="as-jenis-item ubah">
        <input value={ubah.nama} autoFocus onChange={(e) => setUbah({ ...ubah, nama: e.target.value })} maxLength={60} />
        <label className="tiny as-jenis-akhir"><input type="checkbox" checked={ubah.akhir} onChange={(e) => setUbah({ ...ubah, akhir: e.target.checked })} />Taruh di akhir daftar</label>
        {j.dipakai > 0 && ubah.nama.trim() !== j.nama && <div className="tiny muted">{j.dipakai} aset yang memakai &quot;{j.nama}&quot; ikut diganti.</div>}
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <button className="btn sm auto" disabled={kirim} onClick={() => jalan('asb_jenis_simpan', { id: j.id, nama: ubah.nama, akhir: ubah.akhir }, () => setUbah(null))}><Ikon n="check" />Simpan</button>
          <button className="btn ghost sm auto" onClick={() => setUbah(null)}>Batal</button></div>
      </div>) : (
      <div key={j.id} className="as-jenis-item">
        <div><b>{j.nama}</b><div className="tiny muted">{j.dipakai ? `dipakai ${j.dipakai} aset` : 'belum dipakai'}{j.akhir && ' · di akhir daftar'}</div></div>
        <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
          <button className="btn ghost sm auto" onClick={() => setUbah({ id: j.id, nama: j.nama, akhir: j.akhir })} aria-label={'Ubah ' + j.nama}><Ikon n="pencil" /></button>
          <button className="btn ghost sm auto" disabled={j.dipakai > 0} title={j.dipakai ? 'Masih dipakai, tidak bisa dihapus' : 'Hapus'} onClick={() => hapus(j)} aria-label={'Hapus ' + j.nama}><Ikon n="trash-2" /></button></div>
      </div>))}</div>}
    <button className="btn ghost" style={{ marginTop: 12 }} onClick={tutupSheet}>Tutup</button>
  </>);
}

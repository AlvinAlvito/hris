'use client';
/* Pengaturan organisasi: identitas & logo, jam kerja per hari, kebijakan absen, titik kantor, log aktivitas */
import { useEffect, useState, type ReactNode } from 'react';
import { isDir, useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { NavigasiHalaman } from '@/components/NavigasiHalaman';
import { PilihPeta } from '@/components/PilihPeta';
import { api } from '@/lib/klien/api';
import { berkasPng } from '@/lib/klien/berkas';

type Data = Record<string, any>;

function Saklar({ on, set, judul, ket }: { on: boolean; set: (v: boolean) => void; judul: string; ket: ReactNode }) {
  return <div className="switch"><div><b>{judul}</b><div className="tiny muted">{ket}</div></div><div className={'sw' + (on ? ' on' : '')} onClick={() => set(!on)} /></div>;
}

export default function Pengaturan() {
  const { me } = useAplikasi();
  return (<>
    <div className="note" style={{ marginBottom: 12 }}><Ikon n="scale" /> Jam kerja, toleransi telat, potongan gaji, tarif lembur, cuti, dan BPJS sekarang diatur di menu
      {' '}<a href="/aturan"><b>Aturan & Kebijakan</b></a>.</div>
    <Identitas />
    <div className="grid-2"><div><LokasiKantor /></div><div /></div>
    {isDir(me) && <LogAktivitas />}
  </>);
}

/* simpan sebagian pengaturan lalu perbarui pengaturan global */
function useSimpan() {
  const { setSettings, toast, galat } = useAplikasi();
  return (data: Data, pesan: string) => api<{ settings: Data }>('adm_settings_save', data)
    .then((d) => { setSettings(d.settings as any); toast(pesan); }).catch(galat);
}

function Identitas() {
  const { settings, setSettings, yakin, toast, galat } = useAplikasi();
  const [nama, setNama] = useState(settings.perusahaan), [slogan, setSlogan] = useState(settings.slogan || '');
  const simpan = () => api<{ pesan: string; settings: Data }>('br_simpan', { perusahaan: nama.trim(), slogan: slogan.trim(), temaDefault: 'posi', warnaBrand: '' })
    .then((r) => { setSettings(r.settings as any); toast(r.pesan); }).catch(galat);
  const unggah = async (aksi: string, f: File | undefined, maks: number) => {
    try { const g = await berkasPng(f, maks); const r = await api<{ pesan: string; settings: Data }>(aksi, { gambar: g }); setSettings(r.settings as any); toast(r.pesan); } catch (e) { galat(e); }
  };
  const hapus = async (jenis: string) => {
    if (!(await yakin(`Hapus ${jenis} kustom?`, 'Kembali ke bawaan POSI.'))) return;
    api<{ pesan: string; settings: Data }>('br_hapus', { jenis }).then((r) => { setSettings(r.settings as any); toast(r.pesan); }).catch(galat);
  };
  return (
    <div className="card"><h3><Ikon n="building-2" />Identitas Organisasi</h3>
      <div className="grid-2" style={{ gap: 14 }}><div>
        <label style={{ marginTop: 0 }}>Nama organisasi</label><input value={nama} onChange={(e) => setNama(e.target.value)} />
        <label>Slogan <span className="tiny muted">(opsional)</span></label><input value={slogan} onChange={(e) => setSlogan(e.target.value)} />
        <button className="btn" onClick={simpan}><Ikon n="check" />Simpan</button>
      </div><div>
        <label style={{ marginTop: 0 }}>Logo <span className="tiny muted">(PNG transparan, maks 2 MB)</span></label>
        <div className="item" style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 0 }}>
          <div className="logo" style={{ height: 52 }}><img src={settings.logo || '/logo-posi.png'} alt="" /></div>
          <div style={{ flex: 1 }}><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => unggah('br_logo', e.target.files?.[0], 512)} />
            {settings.logo && <button className="btn ghost sm auto" style={{ marginTop: 6 }} onClick={() => hapus('logo')}><Ikon n="trash-2" />Kembali ke logo POSI</button>}</div></div>
        <label>Favicon</label>
        <div className="item" style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 0 }}>
          <img src={settings.favicon || '/favicon.png'} alt="" style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'contain', background: 'var(--surface-3)' }} />
          <div style={{ flex: 1 }}><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => unggah('br_favicon', e.target.files?.[0], 256)} />
            {settings.favicon && <button className="btn ghost sm auto" style={{ marginTop: 6 }} onClick={() => hapus('favicon')}><Ikon n="trash-2" />Hapus favicon</button>}</div></div>
      </div></div>
    </div>
  );
}

function LokasiKantor() {
  const { settings: s, bukaSheet, tutupSheet } = useAplikasi();
  const simpan = useSimpan();
  const [rad, setRad] = useState(s.radius);
  const titik = (lat: number, lng: number) => { simpan({ office_lat: lat, office_lng: lng, radius: rad || 200 }, 'Titik kantor tersimpan'); tutupSheet(); };
  return (
    <div className="card"><h3><Ikon n="map-pin" />Batas Lokasi Absen</h3>
      <div className="note"><b>Absen di luar radius tetap dapat dikirim.</b> HC akan mendapat penanda peringatan pada Rekap Absensi dan dashboard.</div>
      <div className="note">{s.officeLat != null ? <>Titik kantor cadangan: <b>{s.officeLat.toFixed(6)}, {s.officeLng.toFixed(6)}</b> · radius {s.radius} m</>
        : 'Titik setiap lokasi diatur di menu Lokasi Kerja. Titik cadangan di sini dipakai bila lokasi kerja belum punya titik.'}</div>
      <label>Radius cadangan (meter)</label><input type="number" min={20} max={5000} value={rad} onChange={(e) => setRad(+e.target.value)} />
      <button className="btn ghost" onClick={() => bukaSheet(<PilihPeta judul="Titik Kantor Cadangan" lat={s.officeLat} lng={s.officeLng} radius={rad || 200} simpan={titik} />)}>
        <Ikon n="map-pin" />Pilih Titik di Peta</button>
      <button className="btn" onClick={() => { simpan({ radius: rad || 200 }, 'Pengaturan lokasi tersimpan'); }}>Simpan</button>
    </div>
  );
}

function LogAktivitas() {
  const [log, setLog] = useState<Data | null>(null), [cari, setCari] = useState(''), [page, setPage] = useState(1);
  useEffect(() => { setLog(null); api<Data>('adm_log', { search: cari, page }, true).then(setLog).catch(() => setLog(null)); }, [cari, page]);
  return (
    <div className="card"><h3><Ikon n="history" />Log Aktivitas</h3>
      <input placeholder="Cari pengguna / aksi / keterangan" value={cari} onChange={(e) => { setCari(e.target.value); setPage(1); }} />
      {!log ? <div className="skel" style={{ height: 120 }} /> : (
        <div className="tblwrap"><table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Keterangan</th><th>IP</th></tr></thead><tbody>
          {log.items.map((l: Data) => <tr key={l.id}><td>{l.created_at}</td><td>{l.nama ? `${l.nama} (${l.nik})` : '-'}</td><td><code>{l.aksi}</code></td>
            <td style={{ whiteSpace: 'normal', minWidth: 220 }}>{l.keterangan}</td><td className="tiny muted">{l.ip}</td></tr>)}
        </tbody></table></div>)}
      {log && <NavigasiHalaman page={log.page} total={log.total} totalPages={log.totalPages} ubah={setPage} />}
    </div>
  );
}

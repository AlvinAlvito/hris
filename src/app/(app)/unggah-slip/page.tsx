'use client';
/* Unggah Slip Gaji (HC / Super Admin): berkas slip buatan Finance (PDF / foto) diunggah sekaligus untuk satu periode.
   Tiap berkas dicocokkan otomatis ke karyawan dari nama berkasnya (NIK atau nama), bisa dikoreksi sebelum diunggah.
   Karyawan melihat & mengunduhnya di menu Slip Gaji dan mendapat notifikasi. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { cekLampiran, siapkanLampiran } from '@/lib/klien/berkas';
import { kandidatNama } from '@/lib/cocokNama';

type Slip = { id: number; nama: string; url: string; tanggal: string; ukuran: number };
type Kar = { id: number; nik: string; nama: string; dept: string; aktif: boolean; slip: Slip | null };
type Antre = { file: File; userId: number; skor: number; status: '' | 'kirim' | 'ok' | 'gagal'; pesan: string };

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const KATA_ABAIKAN = new Set(['slip', 'gaji', 'salary', 'payslip', 'pay', 'pdf', 'jpg', 'jpeg', 'png', 'bulan', 'periode', 'final', 'posi', 'karyawan', 'copy', 'scan',
  ...BULAN.map((b) => b.toLowerCase()), 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'agu', 'agt', 'aug', 'sep', 'okt', 'oct', 'nov', 'des', 'dec', 'january', 'february', 'march', 'may', 'june', 'july', 'august', 'october', 'december']);

/* cocokkan nama berkas ke karyawan: NIK di nama berkas lebih dulu, lalu kemiripan nama */
function cocokkan(namaFile: string, kar: Kar[]): { userId: number; skor: number } {
  const dasar = namaFile.replace(/\.[a-z0-9]+$/i, '');
  const nik = dasar.match(/posi\s*[-_]?\s*(\d{2,4})/i);
  if (nik) { const k = kar.find((x) => x.nik.toUpperCase() === 'POSI' + nik[1].padStart(3, '0')); if (k) return { userId: k.id, skor: 100 }; }
  const bersih = dasar.replace(/[_\-.()[\]]+/g, ' ').split(/\s+/).filter((w) => w && !/\d/.test(w) && !KATA_ABAIKAN.has(w.toLowerCase())).join(' ');
  const [k] = kandidatNama(bersih, kar, 0.6, 1);
  return k ? { userId: k.id, skor: k.skor } : { userId: 0, skor: 0 };
}

export default function UnggahSlip() {
  const { me, galat, toast } = useAplikasi();
  const kini = new Date();
  const [th, setTh] = useState(String(kini.getFullYear())), [bl, setBl] = useState(String(kini.getMonth() + 1).padStart(2, '0'));
  const periode = `${th}-${bl}`;
  const [kar, setKar] = useState<Kar[] | null>(null), [antre, setAntre] = useState<Antre[]>([]), [jalan, setJalan] = useState(false), [lihat, setLihat] = useState<'belum' | 'sudah' | 'semua'>('semua');
  const muat = useCallback(() => api<{ karyawan: Kar[] }>('slipb_periode', { periode }, true).then((r) => setKar(r.karyawan)).catch(galat), [periode, galat]);
  useEffect(() => { setKar(null); muat(); }, [muat]);
  const sudah = (kar ?? []).filter((k) => k.slip).length;
  const tampil = useMemo(() => (kar ?? []).filter((k) => lihat === 'semua' || (lihat === 'sudah') === !!k.slip), [kar, lihat]);
  if (me && me.role !== 'admin' && me.role !== 'direktur') return <div className="card"><div className="empty">Menu ini khusus HC / Super Admin.</div></div>;

  const pilih = (fs: FileList | null) => {
    if (!kar) return;
    const baru: Antre[] = [];
    for (const f of [...(fs ?? [])]) {
      const g = cekLampiran(f);
      if (g) { toast(g, true); continue; }
      const c = cocokkan(f.name, kar.filter((k) => k.aktif || k.slip));
      baru.push({ file: f, userId: c.skor >= 70 ? c.userId : 0, skor: c.skor, status: '', pesan: '' });
    }
    setAntre((a) => [...a, ...baru]);
  };
  const ubah = (n: number, uid: number) => setAntre((a) => a.map((x, j) => (j === n ? { ...x, userId: uid, skor: 100 } : x)));
  const ganda = new Set(antre.map((a) => a.userId).filter((id, n, arr) => id && arr.indexOf(id) !== n));
  const siap = antre.filter((a) => a.userId && a.status !== 'ok');
  const unggah = async () => {
    if (ganda.size) { toast('Ada dua berkas untuk karyawan yang sama. Perbaiki dulu pasangannya.', true); return; }
    setJalan(true);
    for (let n = 0; n < antre.length; n++) {
      const a = antre[n];
      if (!a.userId || a.status === 'ok') continue;
      setAntre((x) => x.map((y, j) => (j === n ? { ...y, status: 'kirim' } : y)));
      try {
        const l = await siapkanLampiran(a.file);
        await api('slipb_unggah', { periode, userId: a.userId, nama: l.nama, berkas: l.data });
        setAntre((x) => x.map((y, j) => (j === n ? { ...y, status: 'ok', pesan: '' } : y)));
      } catch (e) { setAntre((x) => x.map((y, j) => (j === n ? { ...y, status: 'gagal', pesan: e instanceof Error ? e.message : 'Gagal' } : y))); }
    }
    setJalan(false); muat();
    toast('Pengunggahan selesai');
  };
  const hapus = (k: Kar) => k.slip && confirm(`Hapus slip ${k.nama} periode ${BULAN[+bl - 1]} ${th}?`) &&
    api<{ pesan: string }>('slipb_hapus', { id: k.slip.id }).then((r) => { toast(r.pesan); muat(); }).catch(galat);
  const namaKar = (id: number) => kar?.find((k) => k.id === id);

  return (<>
    <div className="card">
      <h3 style={{ marginTop: 0 }}><Ikon n="upload" />Unggah Slip Gaji</h3>
      <div className="tiny muted">Unggah berkas slip gaji dari Finance (PDF atau foto, satu berkas per karyawan). Sistem mencocokkan berkas ke karyawan dari <b>nama berkas</b> (nama atau NIK, mis. <code>Slip Gaji - Dhanie Hariadi.pdf</code> atau <code>POSI012.pdf</code>). Karyawan langsung mendapat notifikasi dan bisa melihat / mengunduhnya di menu <b>Slip Gaji</b>.</div>
      <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
        <div><label>Bulan</label><select value={bl} onChange={(e) => { setBl(e.target.value); setAntre([]); }}>{BULAN.map((b, n) => <option key={b} value={String(n + 1).padStart(2, '0')}>{b}</option>)}</select></div>
        <div><label>Tahun</label><select value={th} onChange={(e) => { setTh(e.target.value); setAntre([]); }}>{[0, 1, 2].map((d) => String(kini.getFullYear() + 1 - d)).map((y) => <option key={y}>{y}</option>)}</select></div>
        <div style={{ flex: 2 }}><label className="dn-unggah" style={{ marginTop: 0 }}><Ikon n="upload" /><span>Pilih berkas slip ({BULAN[+bl - 1]} {th})</span>
          <input type="file" multiple hidden accept="application/pdf,image/*" disabled={!kar || jalan} onChange={(e) => { pilih(e.target.files); e.target.value = ''; }} /></label></div>
      </div>
      {antre.length > 0 && <>
        <div className="tblwrap" style={{ marginTop: 12 }}><table><thead><tr><th>Berkas</th><th>Untuk karyawan</th><th>Status</th><th></th></tr></thead><tbody>
          {antre.map((a, n) => { const k = namaKar(a.userId), sudahAda = k?.slip;
            return <tr key={n}>
              <td><Ikon n="file-text" /> {a.file.name}<div className="tiny muted">{(a.file.size / 1024).toFixed(0)} KB</div></td>
              <td><select value={a.userId} disabled={jalan || a.status === 'ok'} onChange={(e) => ubah(n, +e.target.value)} style={{ minWidth: 220 }}>
                <option value={0}>— pilih karyawan —</option>{(kar ?? []).map((x) => <option key={x.id} value={x.id}>{x.nama} · {x.nik}</option>)}</select>
                {!a.userId ? <div className="tiny" style={{ color: 'var(--danger)' }}>Tidak cocok otomatis, pilih manual</div>
                  : a.skor < 90 ? <div className="tiny" style={{ color: 'var(--warning)' }}>Kecocokan {a.skor}%, mohon dicek</div> : null}
                {ganda.has(a.userId) && <div className="tiny" style={{ color: 'var(--danger)' }}>Karyawan ini dipilih untuk lebih dari satu berkas</div>}
                {sudahAda && a.status !== 'ok' && <div className="tiny muted">Sudah punya slip periode ini, akan diganti</div>}</td>
              <td>{a.status === 'ok' ? <span className="badge b-green">Terunggah</span> : a.status === 'kirim' ? <span className="badge b-blue">Mengunggah…</span>
                : a.status === 'gagal' ? <span className="badge b-red" title={a.pesan}>Gagal</span> : <span className="badge b-gray">Siap</span>}
                {a.pesan && <div className="tiny" style={{ color: 'var(--danger)' }}>{a.pesan}</div>}</td>
              <td>{a.status !== 'ok' && !jalan && <button className="btn ghost sm auto" onClick={() => setAntre((x) => x.filter((_, j) => j !== n))} aria-label="Buang"><Ikon n="x" /></button>}</td>
            </tr>; })}
        </tbody></table></div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost" disabled={jalan} onClick={() => setAntre([])}>Kosongkan</button>
          <button className="btn" disabled={jalan || !siap.length || ganda.size > 0} onClick={unggah}><Ikon n="upload" />{jalan ? 'Mengunggah…' : `Unggah ${siap.length} slip`}</button>
        </div>
      </>}
    </div>
    <div className="card">
      <div className="page-head" style={{ margin: 0 }}><h3 style={{ margin: 0 }}><Ikon n="banknote" />Slip {BULAN[+bl - 1]} {th} <span className="m">{kar ? `${sudah} dari ${kar.filter((k) => k.aktif).length} karyawan aktif` : ''}</span></h3></div>
      <div className="seg" style={{ marginTop: 10 }}>{([['semua', 'Semua'], ['sudah', `Sudah (${sudah})`], ['belum', `Belum (${(kar ?? []).length - sudah})`]] as [typeof lihat, string][]).map(([k, t]) =>
        <button key={k} className={lihat === k ? 'on' : ''} onClick={() => setLihat(k)}>{t}</button>)}</div>
      {!kar ? <div className="skel" style={{ height: 160, marginTop: 12 }} /> : !tampil.length ? <div className="empty">Tidak ada data.</div> : (
        <div className="tblwrap" style={{ marginTop: 10 }}><table><thead><tr><th>Karyawan</th><th>Divisi</th><th>Slip</th><th></th></tr></thead><tbody>
          {tampil.map((k) => <tr key={k.id}>
            <td><b>{k.nama}</b><div className="tiny muted">{k.nik}{!k.aktif && ' · nonaktif'}</div></td><td>{k.dept || '—'}</td>
            <td>{k.slip ? <a href={k.slip.url} target="_blank" rel="noopener noreferrer"><Ikon n="file-text" /> {k.slip.nama}</a> : <span className="badge b-amber">Belum ada</span>}</td>
            <td>{k.slip && <button className="btn ghost sm auto" onClick={() => hapus(k)}><Ikon n="trash-2" />Hapus</button>}</td></tr>)}
        </tbody></table></div>)}
    </div>
  </>);
}

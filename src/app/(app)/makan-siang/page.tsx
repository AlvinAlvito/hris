'use client';
/* Rekap Makan Siang (khusus Super Admin): daftar karyawan yang mendapat makan siang per hari.
   Otomatis = absen masuk di kantor paling lambat pukul 10:00 dan tidak mengajukan pulang lebih awal; bisa ditambah / dihapus manual. */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { keExcel } from '@/lib/klien/excel';
import { geserTgl, tglIndo, todayStr } from '@/lib/klien/format';
import { unduhGambarTabel } from '@/lib/klien/gambarTabel';
import { opsiGambarMakan, type BarisMakan, type DataMakan, type KaryawanPilih } from '@/lib/klien/makanSiang';
import { useRouter } from 'next/navigation';

type Baris = BarisMakan;
type Data = DataMakan;

export default function MakanSiang() {
  const { me, galat, toast, bukaSheet } = useAplikasi();
  const [tgl, setTgl] = useState(todayStr());
  const [d, setD] = useState<Data | null>(null);
  const [lihat, setLihat] = useState<'dapat' | 'tidak' | 'semua'>('dapat');
  const [cari, setCari] = useState(''), [gbr, setGbr] = useState(false);
  const router = useRouter();
  const muat = useCallback(() => { api<Data>('makan_hari', { tanggal: tgl }, true).then(setD).catch(galat); }, [tgl, galat]);
  useEffect(() => { setD(null); muat(); }, [muat]);
  const tampil = useMemo(() => (d?.baris ?? []).filter((b) => (lihat === 'semua' || (lihat === 'dapat') === b.dapat)
    && (!cari || [b.nama, b.nik, b.dept, b.jabatan].some((v) => String(v).toLowerCase().includes(cari.toLowerCase())))), [d, lihat, cari]);
  if (me && me.role !== 'direktur') return <div className="card"><div className="empty">Menu ini khusus Super Admin.</div></div>;

  const koreksi = (b: { userId: number; nama: string }, aksi: 'tambah' | 'hapus') =>
    bukaSheet(<FormKoreksi tanggal={tgl} aksi={aksi} orang={b} selesai={(pesan) => { toast(pesan); muat(); }} />);
  const tambahOrang = () => d && bukaSheet(<PilihKaryawan tanggal={tgl} karyawan={d.karyawan} selesai={(pesan) => { toast(pesan); muat(); }} />);
  const kembalikan = (b: Baris) => api<{ pesan: string }>('makan_reset', { tanggal: tgl, userId: b.userId }).then((r) => { toast(r.pesan); muat(); }).catch(galat);
  const ekspor = () => d && keExcel(d.baris.filter((b) => b.dapat).map((b, n) => ({ No: n + 1, NIK: b.nik, Nama: b.nama, Divisi: b.dept, Jabatan: b.jabatan, 'Jam Masuk': b.masuk, 'Jam Pulang': b.pulang,
    Keterangan: b.koreksi ? `Ditambah manual${b.koreksi.alasan ? ': ' + b.koreksi.alasan : ''}` : b.alasan })), 'Makan Siang', 'makan-siang-' + d.tanggal).catch(galat);
  const gambar = () => { if (!d) return; setGbr(true); unduhGambarTabel(opsiGambarMakan(d)).catch(galat).finally(() => setGbr(false)); };

  return (<>
    <div className="card ms-atas">
      <div className="ms-tgl">
        <button className="btn ghost sm auto" onClick={() => setTgl((t) => geserTgl(t, -1))} aria-label="Hari sebelumnya"><Ikon n="chevron-left" /></button>
        <input type="date" value={tgl} max={todayStr()} onChange={(e) => e.target.value && setTgl(e.target.value)} />
        <button className="btn ghost sm auto" disabled={tgl >= todayStr()} onClick={() => setTgl((t) => geserTgl(t, 1))} aria-label="Hari berikutnya"><Ikon n="chevron-right" /></button>
        {tgl !== todayStr() && <button className="btn ghost sm auto" onClick={() => setTgl(todayStr())}>Hari ini</button>}
        <b className="ms-judul-tgl">{tglIndo(tgl)}</b>
      </div>
      <div className="ms-aksi">
        <button className="btn sm auto" disabled={!d} onClick={tambahOrang}><Ikon n="plus" />Tambah orang</button>
        <button className="btn ghost sm auto" disabled={!d?.stat.dapat || gbr} onClick={gambar} title="Unduh daftar penerima sebagai gambar JPG"><Ikon n="image" />{gbr ? 'Membuat…' : 'Gambar'}</button>
        <button className="btn ghost sm auto" disabled={!d?.stat.dapat} onClick={ekspor}><Ikon n="download" />Excel</button>
        <button className="btn sm auto" disabled={!d?.stat.dapat} onClick={() => router.push('/dana?makan_siang=' + tgl)} title="Buat Pengajuan Dana ke Finance dari rekap ini"><Ikon n="hand-coins" />Ajukan ke Finance</button>
      </div>
    </div>
    {!d ? <div className="card"><div className="skel" style={{ height: 260 }} /></div> : (<>
      <div className="statgrid">
        <div className="stat ms-utama"><span className="si"><Ikon n="utensils" /></span><div className="k">Dapat makan siang</div><div className="v">{d.stat.dapat}<small> porsi</small></div></div>
        <div className="stat"><span className="si"><Ikon n="circle-check" /></span><div className="k">Otomatis (masuk ≤ {d.batas})</div><div className="v">{d.stat.otomatis}</div></div>
        <div className="stat"><span className="si"><Ikon n="plus" /></span><div className="k">Ditambah manual</div><div className="v">{d.stat.tambah}</div></div>
        <div className="stat"><span className="si"><Ikon n="trash-2" /></span><div className="k">Dihapus manual</div><div className="v">{d.stat.hapus}</div></div>
        <div className="stat"><span className="si"><Ikon n="circle-x" /></span><div className="k">Absen tapi tidak dapat</div><div className="v">{d.stat.tidak}</div></div>
      </div>
      <div className="card ms-aturan">
        <h3><Ikon n="scale" />Aturan Makan Siang</h3>
        <div className="ms-aturan-isi">
          <div className="ms-rule ya"><Ikon n="circle-check" /><div><b>Dapat makan siang</b><span>Absen masuk di kantor paling lambat pukul <b>{d.batas}</b> (masuk tepat {d.batas} masih dapat).</span></div></div>
          <div className="ms-rule tidak"><Ikon n="clock-alert" /><div><b>Tidak dapat: masuk lewat {d.batas}</b><span>Absen masuk setelah pukul {d.batas}, mis. 10:01.</span></div></div>
          <div className="ms-rule tidak"><Ikon n="timer" /><div><b>Tidak dapat: pulang lebih awal</b><span>Punya pengajuan pulang lebih awal di hari itu (menunggu atau disetujui). Pengajuan yang ditolak / dibatalkan tidak berpengaruh.</span></div></div>
          <div className="ms-rule tidak"><Ikon n="house" /><div><b>Tidak dapat: tidak di kantor</b><span>Bekerja dari rumah (WFH) atau dinas luar kota, serta yang tidak absen masuk.</span></div></div>
          <div className="ms-rule tidak"><Ikon n="user-x" /><div><b>Tidak dapat: dikecualikan tetap</b><span>Karyawan yang dikeluarkan tetap dari makan siang, mis. karyawan aktif luar kota (lihat daftar di bawah).</span></div></div>
          <div className="ms-rule manual"><Ikon n="pencil" /><div><b>Koreksi manual</b><span>Super Admin bisa menambah atau menghapus orang. Koreksi menimpa aturan di atas, tercatat atas nama yang mengubah, dan bisa dikembalikan ke aturan otomatis kapan saja.</span></div></div>
        </div>
      </div>
      <div className="card">
        <div className="ms-filter">
          <div className="seg">{([['dapat', `Dapat (${d.stat.dapat})`], ['tidak', `Tidak dapat (${d.stat.tidak})`], ['semua', 'Semua']] as [typeof lihat, string][]).map(([k, t]) =>
            <button key={k} className={lihat === k ? 'on' : ''} onClick={() => setLihat(k)}>{t}</button>)}</div>
          <input placeholder="Cari nama, NIK, divisi…" value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>

        {!tampil.length ? <div className="empty">{d.baris.length ? 'Tidak ada data pada filter ini.' : 'Belum ada yang absen masuk pada tanggal ini.'}</div> : (
          <div className="tblwrap"><table className="ms-tabel"><thead><tr><th>#</th><th>Karyawan</th><th>Masuk</th><th>Pulang</th><th>Keterangan</th><th></th></tr></thead>
            <tbody>{tampil.map((b, n) => (
              <tr key={b.userId} className={b.dapat ? '' : 'ms-tidak'}>
                <td className="muted">{n + 1}</td>
                <td><b>{b.nama}</b><div className="tiny muted">{b.nik}{b.dept ? ' · ' + b.dept : ''}</div></td>
                <td>{b.masuk || '—'}</td><td>{b.pulang || '—'}</td>
                <td>{b.koreksi
                  ? <><span className={'badge ' + (b.koreksi.aksi === 'tambah' ? 'b-blue' : 'b-red')}>{b.koreksi.aksi === 'tambah' ? 'Ditambah manual' : 'Dihapus manual'}</span>
                    <div className="tiny muted">{b.koreksi.alasan ? b.koreksi.alasan + ' · ' : ''}oleh {b.koreksi.oleh}{!b.otomatis && b.koreksi.aksi === 'tambah' ? ` · aturan: ${b.alasan.toLowerCase()}` : ''}</div></>
                  : <span className={'badge ' + (b.dapat ? 'b-green' : 'b-amber')}><Ikon n={b.dapat ? 'circle-check' : 'circle-x'} />{b.alasan}</span>}</td>
                <td className="ms-tombol">
                  {b.dapat ? <button className="btn ghost sm auto" onClick={() => koreksi(b, 'hapus')}><Ikon n="trash-2" />Hapus</button>
                    : <button className="btn ghost sm auto" onClick={() => koreksi(b, 'tambah')}><Ikon n="plus" />Tambahkan</button>}
                  {b.koreksi && <button className="btn ghost sm auto" title="Kembalikan ke aturan otomatis" onClick={() => kembalikan(b)}><Ikon n="undo-2" /></button>}
                </td>
              </tr>))}</tbody></table></div>)}
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}><Ikon n="user-x" />Dikecualikan tetap <span className="m">({d.kecuali.length})</span></h3>
        <div className="tiny muted" style={{ marginBottom: 8 }}>Tidak pernah mendapat makan siang otomatis, mis. karyawan aktif luar kota. Untuk mengecualikan seseorang, klik <b>Hapus</b> di barisnya lalu centang &quot;Keluarkan tetap&quot;. Masih bisa ditambahkan manual per hari.</div>
        {!d.kecuali.length ? <div className="empty">Belum ada.</div> : d.kecuali.map((k) => (
          <div key={k.id} className="item"><div className="top"><div><b>{k.nama}</b><div className="tiny muted">{k.dept || '—'}{k.mulai && ` · sejak ${tglIndo(k.mulai)}`}</div></div>
            <button className="btn ghost sm auto" onClick={() => api<{ pesan: string }>('makan_kecuali', { userId: k.id, keluar: 0, tanggal: tgl }).then((r) => { toast(r.pesan); muat(); }).catch(galat)}><Ikon n="undo-2" />Kembalikan</button></div></div>))}
      </div>
    </>)}
  </>);
}

function FormKoreksi({ tanggal, aksi, orang, selesai }: { tanggal: string; aksi: 'tambah' | 'hapus'; orang: { userId: number; nama: string }; selesai: (pesan: string) => void }) {
  const { galat, tutupSheet } = useAplikasi();
  const [alasan, setAlasan] = useState(''), [kirim, setKirim] = useState(false), [tetap, setTetap] = useState(false);
  const simpan = () => { setKirim(true); api<{ pesan: string }>(tetap ? 'makan_kecuali' : 'makan_koreksi', tetap ? { tanggal, userId: orang.userId, keluar: 1, alasan } : { tanggal, userId: orang.userId, aksi, alasan }).then((r) => { tutupSheet(); selesai(r.pesan); }).catch((e) => { setKirim(false); galat(e); }); };
  return (<div>
    <h3 style={{ marginTop: 0 }}>{aksi === 'tambah' ? 'Tambahkan ke daftar makan siang' : 'Hapus dari daftar makan siang'}</h3>
    <div className="muted">{orang.nama} · {tglIndo(tanggal)}</div>
    <label>Alasan (opsional)</label>
    <input autoFocus placeholder={aksi === 'tambah' ? 'mis. rapat siang di kantor' : 'mis. puasa / makan di luar'} value={alasan} maxLength={255} onChange={(e) => setAlasan(e.target.value)} />
    {aksi === 'hapus' && <label className="ms-cek"><input type="checkbox" checked={tetap} onChange={(e) => setTetap(e.target.checked)} />
      <span><b>Keluarkan tetap</b> mulai {tglIndo(tanggal)} dan seterusnya (mis. karyawan aktif luar kota). Rekap tanggal sebelumnya tidak berubah.</span></label>}
    <button className={'btn' + (aksi === 'hapus' ? ' red' : '')} disabled={kirim} onClick={simpan}><Ikon n={aksi === 'tambah' ? 'plus' : 'trash-2'} />{kirim ? 'Menyimpan…' : aksi === 'tambah' ? 'Tambahkan' : 'Hapus'}</button>
  </div>);
}

function PilihKaryawan({ tanggal, karyawan, selesai }: { tanggal: string; karyawan: KaryawanPilih[]; selesai: (pesan: string) => void }) {
  const { galat, tutupSheet } = useAplikasi();
  const [cari, setCari] = useState(''), [pilih, setPilih] = useState<number[]>([]), [alasan, setAlasan] = useState(''), [kirim, setKirim] = useState(false);
  const balik = (id: number) => setPilih((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const daftar = karyawan.filter((k) => !cari || (k.nama + ' ' + k.dept).toLowerCase().includes(cari.toLowerCase())).slice(0, 60);
  // tambahkan semua yang dicentang sekaligus (satu per satu ke server agar tiap koreksi tercatat)
  const simpan = async () => {
    if (!pilih.length) return;
    setKirim(true);
    let ok = 0;
    try { for (const id of pilih) { await api('makan_koreksi', { tanggal, userId: id, aksi: 'tambah', alasan }); ok++; } }
    catch (e) { galat(e); }
    setKirim(false);
    if (ok) { tutupSheet(); selesai(ok === 1 ? `${karyawan.find((k) => k.id === pilih[0])?.nama ?? '1 orang'} ditambahkan ke daftar makan siang` : `${ok} orang ditambahkan ke daftar makan siang`); }
  };
  return (<div>
    <h3 style={{ marginTop: 0 }}>Tambah orang · {tglIndo(tanggal)}</h3>
    <div className="tiny muted" style={{ marginBottom: 6 }}>Klik beberapa nama sekaligus, lalu tekan Tambahkan.</div>
    <input autoFocus placeholder="Cari nama atau divisi…" value={cari} onChange={(e) => setCari(e.target.value)} />
    <div className="ms-pilih">{!daftar.length ? <div className="empty">Tidak ditemukan.</div> : daftar.map((k) => (
      <button key={k.id} type="button" className={pilih.includes(k.id) ? 'on' : ''} onClick={() => balik(k.id)}><b>{k.nama}{k.nonaktif && <> <span className="badge b-gray">Nonaktif</span></>}{k.status?.map((x) => <Fragment key={x.t}> <span className={'badge ' + x.w}>{x.t}</span></Fragment>)}</b><span className="tiny muted">{k.dept || '—'}</span>
        {pilih.includes(k.id) && <Ikon n="check" />}</button>))}</div>
    {pilih.length > 0 && <div className="tiny" style={{ marginTop: 6 }}><b>{pilih.length} orang dipilih</b> · <button type="button" className="btn ghost sm auto" style={{ padding: '2px 8px' }} onClick={() => setPilih([])}>Batal pilih</button></div>}
    <label>Alasan (opsional)</label>
    <input placeholder="mis. lupa absen, tamu rapat" value={alasan} maxLength={255} onChange={(e) => setAlasan(e.target.value)} />
    <button className="btn" disabled={!pilih.length || kirim} onClick={simpan}><Ikon n="plus" />{kirim ? 'Menyimpan…' : pilih.length > 1 ? `Tambahkan ${pilih.length} orang` : 'Tambahkan'}</button>
  </div>);
}

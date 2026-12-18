'use client';
/* Rekap absensi harian: ringkasan visual, approval absensi (Supervisor untuk timnya, HC & Super Admin untuk semua),
   lupa clock out, koreksi manual (HC), ekspor detail & rekap per karyawan */
import { useCallback, useEffect, useState } from 'react';
import { isAdminUp, useAplikasi } from '@/components/Aplikasi';
import { BadgeApproval } from '@/components/BadgeApproval';
import { RingkasanAbsensi, type FilterRingkasan } from '@/components/RingkasanAbsensi';
import { useLihatFoto } from '@/components/FotoAbsen';
import { Ikon } from '@/components/Ikon';
import { NavigasiHalaman, type HalamanData } from '@/components/NavigasiHalaman';
import { api } from '@/lib/klien/api';
import { keExcel } from '@/lib/klien/excel';
import { unduhRekapTelat } from '@/lib/klien/excelTelat';
import { unduhRekapDlk, unduhRekapHadir, unduhRekapLembur } from '@/lib/klien/excelFinance';
import { geserTgl, jamKerjaTeks, km, labelRole, NAMA_BULAN, NAMA_HARI, pad, tglPendek, todayStr } from '@/lib/klien/format';

type Data = Record<string, any>;

export default function Absensi() {
  const { me, inbox, bukaSheet, tanya, yakin, toast, galat, muatInbox } = useAplikasi();
  const admin = isAdminUp(me);
  const [tgl, setTgl] = useState(todayStr());
  // null = alamat belum dibaca; true = semua yang menunggu lintas tanggal, sama seperti kartu di menu Persetujuan
  const [lintas, setLintas] = useState<boolean | null>(null);
  useEffect(() => { setLintas(new URLSearchParams(window.location.search).has('menunggu')); }, []);
  const [filter, setFilterAsli] = useState<FilterRingkasan>({}), [pilih, setPilih] = useState<Set<number>>(() => new Set()), [segar, setSegar] = useState(0);
  const [cab, setCab] = useState(0), [uid, setUid] = useState(0);
  const [data, setData] = useState<(HalamanData<Data> & { menunggu?: number }) | null>(null), [lupa, setLupa] = useState<Data[]>([]);
  const [cari, setCari] = useState(''), [page, setPage] = useState(1);
  const [users, setUsers] = useState<Data[]>([]), [cabang, setCabang] = useState<Data[]>([]);
  const lihatFoto = useLihatFoto();
  const setFilter = (f: FilterRingkasan) => { setFilterAsli(f); setPage(1); };

  const saringan = useCallback(() => ({ tanggal: tgl, userId: uid, cabangId: cab, search: cari, ...filter, ...(lintas ? { menungguSemua: 1 } : {}) }), [tgl, uid, cab, cari, filter, lintas]);
  const muat = useCallback(() => {
    if (lintas === null) return;
    setData(null);
    setPilih(new Set());
    api<HalamanData<Data> & { menunggu?: number }>('adm_absensi', { ...saringan(), page }).then(setData).catch(galat);
    api<Data[]>('adm_lupa_out', { cabangId: cab }, true).then(setLupa).catch(() => {});
  }, [saringan, lintas, page, galat]);
  useEffect(() => { muat(); }, [muat]);
  useEffect(() => {
    if (admin) api<Data[]>('adm_users', {}, true).then(setUsers).catch(() => {});
    api<Data[]>('adm_cabang', {}, true).then(setCabang).catch(() => {});
  }, [admin]);
  const segarkan = () => { muat(); setSegar((x) => x + 1); muatInbox(); };
  const koreksi = (a: Data) => bukaSheet(<FormKoreksi a={a} selesai={segarkan} />);
  const bolehPutus = (a: Data) => !!a.inTime && a.userId !== me?.id;
  const putus = async (a: Data, setuju: boolean) => {
    const c = await tanya(setuju ? 'Catatan persetujuan (opsional):' : 'Alasan penolakan (wajib, terlihat oleh karyawan):', '',
      { judul: setuju ? `Setujui absensi ${a.nama}` : `Tolak absensi ${a.nama}`, wajib: !setuju });
    if (c === null) return;
    api<{ pesan: string }>('abs_putus', { id: a.id, setuju: setuju ? 1 : 0, catatan: c }).then((r) => { toast(r.pesan); segarkan(); }).catch(galat);
  };
  const hapus = async (a: Data) => {
    if (!(await yakin(`Hapus absensi ${a.nama} tanggal ${tglPendek(a.tanggal)}?`,
      'Baris absensi beserta foto masuk & pulangnya dihapus permanen dan tidak bisa dikembalikan. Karyawan bisa absen lagi untuk tanggal itu.', { ya: 'Hapus' }))) return;
    api<{ pesan: string }>('abs_hapus', { id: a.id }).then((r) => { toast(r.pesan); segarkan(); }).catch(galat);
  };
  const setujuiTerpilih = () => api<{ pesan: string }>('abs_putus_massal', { ids: [...pilih] }).then((r) => { toast(r.pesan); segarkan(); }).catch(galat);
  const setujuiSemua = async () => {
    const n = data?.menunggu ?? 0;
    if (!(await yakin(`Setujui ${n} absensi yang menunggu?`, lintas ? 'Mencakup semua tanggal dalam 31 hari terakhir pada daftar ini, termasuk halaman berikutnya.' : 'Mencakup semua halaman pada tanggal dan saringan ini.', { ya: 'Setujui semua' }))) return;
    try {
      const baris = await api<Data[]>('adm_absensi', { ...saringan(), all: true });
      const r = await api<{ pesan: string }>('abs_putus_massal', { ids: baris.filter((a) => a.approval === 'menunggu' && bolehPutus(a)).map((a) => a.id) });
      toast(r.pesan); segarkan();
    } catch (e) { galat(e); }
  };
  const ubahPilih = (id: number) => setPilih((x) => { const b = new Set(x); if (b.has(id)) b.delete(id); else b.add(id); return b; });

  const eksporDetail = () => api<Data[]>('adm_absensi', { tanggal: tgl, userId: uid, cabangId: cab, search: cari, all: true, ...(lintas ? { menungguSemua: 1 } : {}) }).then((rows) => keExcel(rows.map((a) => ({
    Tanggal: a.tanggal, Hari: NAMA_HARI[new Date(a.tanggal + 'T00:00:00').getDay()], NIK: a.nik, Nama: a.nama, 'Lokasi Kerja': a.cabangNama || '', Divisi: a.dept,
    'Mode Absen': a.mode, 'Kerja Dari': a.kerjaDari === 'wfh' ? 'WFH' : a.kerjaDari === 'dlk' ? 'Dinas Luar Kota' : 'Kantor', 'Pola Jam': a.jamMode, Shift: a.shiftNama || '',
    'Jadwal Masuk': a.jadwalIn || '', 'Jadwal Pulang': a.jadwalOut || '', 'Target (jam)': a.targetMenit ? +(a.targetMenit / 60).toFixed(2) : '',
    'Kurang (jam)': a.kurangMenit ? +(a.kurangMenit / 60).toFixed(2) : 0, 'Lembur (jam)': a.lemburMenit ? +(a.lemburMenit / 60).toFixed(2) : 0,
    'Izin ½ Hari / Pulang Awal': a.izinSesi === 'awal' ? 'Pulang awal (izin)' : a.izinSesi || '', 'Tanggal Pulang': a.tglPulang || '', 'Clock In': a.inTime, 'Clock Out': a.outTime, Durasi: a.durasi,
    Terlambat: a.terlambat ? 'Ya' : 'Tidak', 'Menit Telat': a.menitTelat, 'Di Luar Area': a.inLuar || a.outLuar ? 'Ya' : 'Tidak',
    'Koordinat In': a.inLat != null ? `${a.inLat.toFixed(6)}, ${a.inLng.toFixed(6)}` : '', 'Koordinat Out': a.outLat != null ? `${a.outLat.toFixed(6)}, ${a.outLng.toFixed(6)}` : '',
    'Lupa Clock Out': a.lupaOut ? 'Ya' : 'Tidak', Dikoreksi: a.dikoreksi ? 'Ya' : 'Tidak', 'Dikoreksi Oleh': a.koreksiOleh || '', 'Catatan Koreksi': a.koreksiCatatan || '',
    'Izin Terlambat': a.telatDiizinkan ? 'Ya' : 'Tidak', 'Setengah Hari Tanpa Izin': a.setengahHari ? 'Ya' : 'Tidak',
    Approval: a.approval, 'Approval Oleh': a.approvalOleh || '', 'Catatan Approval': a.approvalCatatan || '',
  })), 'Absensi', `absensi-${tgl}`)).catch(galat);
  const [th, bl] = tgl.split('-').map(Number);
  // rekap finance (periode 27 bulan lalu – 26 bulan ini): format mengikuti rekap manual HC
  const [jenisFin, setJenisFin] = useState('telat'), [dasarLembur, setDasarLembur] = useState('disetujui'), [unduhFin, setUnduhFin] = useState(false);
  const eksporFinance = () => {
    const periode = `${th}-${pad(bl)}`;
    const peta: Record<string, [string, (d: Record<string, any>) => Promise<void>, Record<string, string>]> = {
      telat: ['lap_telat_finance', unduhRekapTelat, {}], lembur: ['lap_lembur_finance', unduhRekapLembur, { dasar: dasarLembur }],
      dlk: ['lap_dlk_finance', unduhRekapDlk, {}], hadir: ['lap_hadir_finance', unduhRekapHadir, {}] };
    const [aksi, buat, ext] = peta[jenisFin];
    setUnduhFin(true);
    api<Record<string, any>>(aksi, { periode, ...ext }).then(async (d) => {
      await buat(d);
      // lembur & DLK: tawarkan tanda "sudah direkap & dibayar" agar tidak terbayar dua kali di rekap bulan lain
      const n = Number(d.belumDitandai ?? 0), nama = jenisFin === 'lembur' ? 'lembur' : 'hari DLK';
      if ((jenisFin === 'lembur' || jenisFin === 'dlk') && n > 0 && await yakin(`Tandai ${n} ${nama} di rekap ini sudah direkap & dibayar?`,
        `Periode ${NAMA_BULAN[bl - 1]} ${th}. Di Laporan ${jenisFin === 'lembur' ? 'Lembur' : 'Dinas Luar Kota'} akan tampil "Dibayar", dan bila terambil lagi di rekap bulan lain tidak dihitung dua kali. Bisa dibatalkan lewat tombol Rincian di laporan.`,
        { ya: 'Tandai dibayar' })) {
        const r = await api<{ pesan: string }>('lap_tandai_bayar_rekap', { jenis: jenisFin, periode, dasar: dasarLembur });
        toast(r.pesan);
      }
    }).catch(galat).finally(() => setUnduhFin(false));
  };
  const eksporRekap = () => api<Data[]>('adm_rekap', { bulan: bl, tahun: th, cabangId: cab }).then((rows) => keExcel(rows.map((r) => ({
    NIK: r.nik, Nama: r.nama, 'Lokasi Kerja': r.cabang || '', Divisi: r.dept, Jabatan: r.jabatan, Peran: labelRole(r.peran), 'Pola Jam': r.polaJam,
    Hadir: r.hadir, Terlambat: r.telat, 'Total Menit Telat': r.menitTelat, 'Belum Clock Out': r.belumOut,
    'Total Jam Kerja': r.jamKerja, 'Total Target (jam)': r.targetJam, 'Kurang Jam': r.kurangJam, 'Lembur (jam)': r.lemburJam,
    'Lembur Disetujui (jam)': r.lemburDisetujuiJam, 'Pengajuan Disetujui': r.pengajuanDisetujui, 'Izin Disetujui': r.ketDisetujui || 0,
    'Absen Lapangan': r.lapangan, 'Cuti (hari)': r.cutiBulanIni, 'Sisa Cuti Tahunan': r.sisaCuti,
  })), 'Rekap', `rekap-absensi-${th}-${pad(bl)}`)).catch(galat);

  const l = data?.items ?? [];
  const bisaPilih = l.filter((a) => a.approval === 'menunggu' && bolehPutus(a));
  const menungguSemua = inbox.semua.find((x) => x.kunci === 'absen')?.jumlah ?? 0;
  const keLintas = (v: boolean) => { setLintas(v); setFilterAsli({}); setPage(1); };
  return (<>
    {!lintas && menungguSemua > 0 && (
      <div className="warn" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span><b>{menungguSemua} absensi menunggu persetujuan</b> dalam 31 hari terakhir, bisa di tanggal atau halaman lain.</span>
        <button className="btn sm auto" onClick={() => keLintas(true)}><Ikon n="fingerprint" />Tampilkan semua</button></div>)}
    {!lintas && <RingkasanAbsensi tanggal={tgl} cabangId={cab} filter={filter} setFilter={setFilter} segar={segar} />}
    {!lintas && lupa.length > 0 && (
      <div className="card" style={{ borderColor: 'var(--danger)' }}><h3><Ikon n="clock-alert" />Lupa Clock Out ({lupa.length})</h3>
        <div className="note">Karyawan berikut clock in tapi tidak pernah clock out. Mereka <b>tetap bisa absen seperti biasa</b> — baris ini menunggu pengajuan lupa clock out atau koreksi HC.</div>
        <div className="ra-gulir">{lupa.map((a) => (
          <div key={a.id} className="item"><div className="top"><div><div className="nm">{a.nama} <span className="tiny muted">({a.nik})</span></div>
            <div className="dt">{tglPendek(a.tanggal)} · masuk {a.inTime || '-'}{a.shiftNama && ' · ' + a.shiftNama}{a.cabangNama && ' · ' + a.cabangNama}</div></div>
            <span className="badge b-red">Belum pulang</span></div>
            {admin ? <button className="btn sm auto" style={{ marginTop: 8 }} onClick={() => koreksi(a)}>Isi jam pulang</button>
              : <div className="tiny muted" style={{ marginTop: 6 }}>Minta karyawan mengajukan <b>Lupa Clock Out</b>, lalu setujui di menu Persetujuan.</div>}</div>))}</div>
      </div>)}
    <div className="card"><h3><Ikon n="fingerprint" />{lintas ? 'Semua Absensi Menunggu Persetujuan' : 'Rekap Absensi'}</h3>
      {lintas && <div className="note" style={{ marginBottom: 10 }}>Menampilkan semua absensi yang belum diputus dalam 31 hari terakhir, dari semua tanggal.{' '}
        <button className="btn ghost sm auto" onClick={() => keLintas(false)}><Ikon n="x" />Kembali ke per tanggal</button></div>}
      <div className="lap-filter">
        {!lintas && <div><label style={{ marginTop: 0 }}>Tanggal absensi</label><input type="date" value={tgl} onChange={(e) => { setTgl(e.target.value || todayStr()); setPage(1); }} /></div>}
        <div><label style={{ marginTop: 0 }}>Lokasi kerja</label><select value={cab} onChange={(e) => { setCab(+e.target.value); setUid(0); setPage(1); }}>
          <option value={0}>— Semua lokasi —</option>{cabang.map((c) => <option key={c.id} value={c.id}>{c.nama}</option>)}</select></div>
        {admin && <div><label style={{ marginTop: 0 }}>Karyawan</label><select value={uid} onChange={(e) => { setUid(+e.target.value); setPage(1); }}>
          <option value={0}>— Semua karyawan —</option>{users.filter((u) => u.role !== 'direktur' && (!cab || u.cabangId === cab)).map((u) => <option key={u.id} value={u.id}>{u.nama} ({u.nik})</option>)}</select></div>}
        {!lintas && <div><label style={{ marginTop: 0 }}>Status approval</label><select value={filter.approval ?? ''} onChange={(e) => setFilter({ ...filter, approval: e.target.value || undefined })}>
          <option value="">— Semua —</option><option value="menunggu">Menunggu</option><option value="disetujui">Disetujui</option><option value="ditolak">Ditolak</option></select></div>}
      </div>
      <label>Cari nama, NIK, atau divisi</label><input value={cari} onChange={(e) => { setCari(e.target.value); setPage(1); }} placeholder="Ketik nama / NIK / divisi" />
      {(filter.kategori || filter.approval) && <div className="note" style={{ marginTop: 10 }}>Disaring: {filter.kategori === 'telat' && <b>hanya yang terlambat</b>}
        {filter.kategori && filter.approval && ' · '}{filter.approval && <b>approval {filter.approval}</b>}{' '}
        <button className="btn ghost sm auto" onClick={() => setFilter({})}><Ikon n="x" />Hapus saringan</button></div>}
      <div className="row ra-aksi" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        <button className="btn sm green" disabled={!pilih.size} onClick={setujuiTerpilih}><Ikon n="check-check" />Setujui terpilih ({pilih.size})</button>
        {!!data?.menunggu && <button className="btn sm green" onClick={setujuiSemua}><Ikon n="check-check" />Setujui semua yang menunggu ({data.menunggu})</button>}
        <button className="btn sm" onClick={eksporDetail}><Ikon n="download" />Export Excel (detail)</button>
        {admin && <button className="btn sm ghost" onClick={eksporRekap}><Ikon n="download" />Export Rekap Bulanan ({NAMA_BULAN[bl - 1]} {th})</button>}
        {admin && <span className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', display: 'inline-flex' }} title="Periode gaji (tanggal tutup diatur di Aturan & Kebijakan): ini, format rekap finance HC">
          <select value={jenisFin} onChange={(e) => setJenisFin(e.target.value)} style={{ width: 'auto', margin: 0 }} aria-label="Jenis rekap finance">
            <option value="telat">Rekap Keterlambatan (Late)</option><option value="lembur">Rekap Lembur (Overtime)</option>
            <option value="dlk">Rekap Dinas Luar Kota (DLK)</option><option value="hadir">Rekap Kehadiran (Present)</option></select>
          {jenisFin === 'lembur' && <select value={dasarLembur} onChange={(e) => setDasarLembur(e.target.value)} style={{ width: 'auto', margin: 0 }} aria-label="Dasar periode lembur">
            <option value="disetujui">Lembur disetujui di periode ini</option><option value="tanggal">Tanggal lembur di periode ini</option></select>}
          <button className="btn sm ghost" disabled={unduhFin} onClick={eksporFinance}><Ikon n="download" />{unduhFin ? 'Menyiapkan…' : `Unduh Rekap Finance (${NAMA_BULAN[bl - 1]} ${th})`}</button></span>}</div>
      {!data ? <div className="skel" style={{ height: 140, marginTop: 12 }} /> : l.length ? (<>
        <div className="tblwrap"><table><thead><tr>
          <th><input type="checkbox" className="ra-pilih" aria-label="Pilih semua yang menunggu" disabled={!bisaPilih.length}
            checked={!!bisaPilih.length && bisaPilih.every((a) => pilih.has(a.id))}
            onChange={(e) => setPilih(e.target.checked ? new Set(bisaPilih.map((a) => a.id)) : new Set())} /></th>
          <th>Tanggal</th><th>NIK</th><th>Nama</th><th>In</th><th>Out</th><th>Durasi</th>
          <th>Telat</th><th>Jadwal</th><th>Kurang/Lembur</th><th>Lokasi</th><th>Foto</th><th>Approval</th>{admin && <th>Koreksi</th>}</tr></thead><tbody>
          {l.map((a) => (
            <tr key={a.id}><td>{a.approval === 'menunggu' && bolehPutus(a) && <input type="checkbox" className="ra-pilih" aria-label={'Pilih ' + a.nama}
              checked={pilih.has(a.id)} onChange={() => ubahPilih(a.id)} />}</td>
              <td>{tglPendek(a.tanggal)}</td><td>{a.nik}</td><td>{a.nama}{a.cabangNama && <div className="tiny muted">{a.cabangNama}</div>}</td>
              <td>{a.inTime || '-'}</td><td>{a.outTime || '-'}</td><td>{a.durasi || '-'}</td>
              <td>{a.jamMode === 'fleksibel' || a.izinSesi === 'pagi' ? <span className="badge b-gray">—</span>
                : a.terlambat ? <span className={'badge ' + (a.telatDiizinkan ? 'b-amber' : 'b-red')} title={a.telatDiizinkan ? 'Izin terlambat disetujui' : undefined}>{a.menitTelat} menit{a.telatDiizinkan && ' · izin'}</span>
                  : <span className="badge b-green">OK</span>}</td>
              <td>{a.jamMode === 'fleksibel' ? <span className="badge b-green">Fleksibel</span> : a.jadwalIn ? `${a.jadwalIn}–${a.jadwalOut}` : <span className="badge b-gray">{a.shiftNama || 'Tetap'}</span>}
                {a.izinSesi && <div className="tiny muted">{a.izinSesi === 'awal' ? 'Pulang awal (izin)' : `½ hari ${a.izinSesi}`}</div>}
                {a.setengahHari && <div><span className="badge b-red">½ hari tanpa izin</span></div>}</td>
              <td>{a.kurangMenit > 0 ? <span className="badge b-amber">-{jamKerjaTeks(a.kurangMenit)}</span> : a.lemburMenit > 0 ? <span className="badge b-purple">+{jamKerjaTeks(a.lemburMenit)}</span> : <span className="badge b-green">pas</span>}</td>
              <td>{a.kerjaDari ? <span className="badge b-blue">{a.kerjaDari === 'wfh' ? 'WFH' : 'Dinas'}</span>
                : a.mode === 'lapangan' ? <span className="badge b-purple">{km(a.inJarakBase || 0)} dari {a.baseLabel || 'titik awal'}</span>
                  : a.inLuar || a.outLuar ? <span className="badge b-amber">Luar area</span> : <span className="badge b-green">Kantor</span>}</td>
              <td>{a.inPhoto ? <button className="btn sm auto ghost" onClick={() => lihatFoto(a, 'in')}>In</button> : '-'}{a.outPhoto && <> <button className="btn sm auto ghost" onClick={() => lihatFoto(a, 'out')}>Out</button></>}</td>
              <td><BadgeApproval a={a} />{a.approvalOleh && <div className="tiny muted" title={a.approvalCatatan}>{a.approvalOleh}</div>}
                {bolehPutus(a) && <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'nowrap' }}>
                  {a.approval !== 'disetujui' && <button className="btn sm auto green" title="Setujui" aria-label={'Setujui absensi ' + a.nama} onClick={() => putus(a, true)}><Ikon n="check" /></button>}
                  {a.approval !== 'ditolak' && <button className="btn sm auto red" title="Tolak" aria-label={'Tolak absensi ' + a.nama} onClick={() => putus(a, false)}><Ikon n="x" /></button>}</div>}</td>
              {admin && <td>{a.dikoreksi && <span className="badge b-amber" title={a.koreksiCatatan}>✎ {a.koreksiOleh}</span>} {a.lupaOut && <span className="badge b-red">Lupa out</span>}{' '}
                <span className="row" style={{ gap: 4, flexWrap: 'nowrap', display: 'inline-flex' }}>
                  <button className="btn sm auto ghost" onClick={() => koreksi(a)}>Koreksi</button>
                  <button className="btn sm auto red" title="Hapus data absensi" aria-label={'Hapus absensi ' + a.nama} onClick={() => hapus(a)}><Ikon n="trash-2" /></button></span></td>}</tr>))}
        </tbody></table></div><NavigasiHalaman page={data.page} total={data.total} totalPages={data.totalPages} ubah={setPage} /></>) : <div className="empty">{lintas ? 'Tidak ada absensi yang menunggu persetujuan.' : <>Tidak ada data absensi pada {tgl ? tglPendek(tgl) : 'tanggal ini'}{(filter.kategori || filter.approval) && ' dengan saringan ini'}.</>}</div>}
      <div className="tiny muted" style={{ marginTop: 10 }}>Absensi yang <b>ditolak</b> dihitung tidak hadir di payroll. Absensi yang belum diputus tetap dihitung hadir. Anda tidak dapat menyetujui absensi sendiri.</div>
    </div>
  </>);
}

function FormKoreksi({ a, selesai }: { a: Data; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  // belum clock out: jam pulang langsung diisi jam pulang jadwal hari itu (shift lewat tengah malam -> tanggal berikutnya)
  const isiJadwal = !a.outTime && !!a.jadwalOut, lewatMalam = isiJadwal && !!a.jadwalIn && a.jadwalOut < a.jadwalIn;
  const [jIn, setIn] = useState(a.inTime || '08:00'), [jOut, setOut] = useState(a.outTime || (isiJadwal ? a.jadwalOut : ''));
  const [tgl, setTgl] = useState(a.tglPulang || (lewatMalam ? geserTgl(a.tanggal, 1) : a.tanggal)), [cat, setCat] = useState('');
  const [kirim, setKirim] = useState(false);
  const simpan = async () => {
    setKirim(true);
    try {
      const r = await api<{ pesan: string }>('adm_absen_koreksi', { id: a.id, jamMasuk: jIn, jamPulang: jOut, tglPulang: tgl, catatan: cat.trim() });
      tutupSheet(); toast(r.pesan); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (<>
    <h3>Koreksi Absensi</h3>
    <div className="note"><b>{a.nama}</b> · {tglPendek(a.tanggal)}{a.shiftNama && ' · ' + a.shiftNama}{a.jadwalIn && <><br />Jadwal seharusnya {a.jadwalIn}–{a.jadwalOut || '?'}</>}</div>
    <div className="row"><div><label>Jam masuk</label><input type="time" value={jIn} onChange={(e) => setIn(e.target.value)} /></div>
      <div><label>Jam pulang{isiJadwal && jOut === a.jadwalOut && <span className="tiny"> (sesuai jadwal)</span>}</label><input type="time" value={jOut} onChange={(e) => setOut(e.target.value)} /></div></div>
    <label>Tanggal pulang <span className="tiny">(isi bila shift malam, pulang keesokan harinya)</span></label>
    <input type="date" value={tgl} onChange={(e) => setTgl(e.target.value)} />
    <label>Catatan koreksi <span className="tiny">(opsional)</span></label>
    <textarea value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Boleh dikosongkan. Mis. dikonfirmasi atasan pulang 17:10" />
    <div className="note">Koreksi tercatat atas nama Anda beserta waktunya, dan terlihat di rekap serta Excel. Kosongkan jam pulang bila memang belum diketahui.</div>
    <button className="btn" disabled={kirim} onClick={simpan}>Simpan Koreksi</button>
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

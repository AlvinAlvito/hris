'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isDir, useAplikasi, type Me } from '@/components/Aplikasi';
import { type DataOrganisasi } from '@/components/MasterOrganisasi';
import { Avatar } from '@/components/Avatar';
import { BadgeStatusKerja } from '@/components/BadgeStatusKerja';
import { DaftarDokumen } from '@/components/Dokumen';
import { Ikon } from '@/components/Ikon';
import { ImportKaryawan } from '@/components/ImportKaryawan';
import { ImportDatabaseKaryawan } from '@/components/ImportDatabaseKaryawan';
import { PIN_AWAL } from '@/lib/pinAwal';
import { PilihPeta } from '@/components/PilihPeta';
import { api } from '@/lib/klien/api';
import { bacaBerkas } from '@/lib/klien/berkas';
import { FIELD_BIO, STATUS_KERJA } from '@/lib/klien/biodata';
import { keExcel } from '@/lib/klien/excel';
import { labelRole, masaKerjaTeks, rentangTgl, tglPendek, todayStr } from '@/lib/klien/format';
import { normalisasiNomorWhatsApp } from '@/lib/telepon';

type Data = Record<string, any>;

/* jenjang jabatan (terpisah dari nama jabatan di Struktur Organisasi) */
const LEVEL_JABATAN: [string, string, string][] = [['staff', 'Staff', 'b-gray'], ['senior_staff', 'Senior Staff', 'b-blue'], ['supervisor', 'Supervisor', 'b-green'],
  ['manager', 'Manager', 'b-amber'], ['direktur', 'Direktur', 'b-purple']];
const labelLevel = (k: string) => LEVEL_JABATAN.find((x) => x[0] === k)?.[1] ?? '';
// usulan awal dari nama jabatan bila level belum pernah diisi (HC tetap memeriksa sebelum menyimpan)
const tebakLevel = (jab: string) => {
  const t = (jab || '').toLowerCase();
  if (/direktur|director|ketua yayasan|ceo/.test(t)) return 'direktur';
  if (/manager|manajer|kepala divisi|head/.test(t)) return 'manager';
  if (/supervisor|spv|koordinator|kepala/.test(t)) return 'supervisor';
  if (/senior/.test(t)) return 'senior_staff';
  return t ? 'staff' : '';
};
const formatRp = (x: string | number) => { const n = parseInt(String(x ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n.toLocaleString('id-ID') : ''; };

const ALASAN_KELUAR = ['Resign (mengundurkan diri)', 'Kontrak berakhir', 'Pemutusan hubungan kerja', 'Pensiun', 'Meninggal dunia', 'Lainnya'];
/* nonaktifkan karyawan yang keluar: tidak bisa login, tidak dihitung aktif, datanya tetap tersimpan */
function NonaktifkanKaryawan({ u, selesai }: { u: Data; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [tgl, setTgl] = useState(todayStr()), [pilih, setPilih] = useState(''), [lain, setLain] = useState(''), [kirim, setKirim] = useState(false);
  const alasan = pilih === 'Lainnya' ? lain.trim() : pilih;
  const simpan = () => { setKirim(true);
    api<{ pesan: string }>('adm_user_nonaktif', { id: u.id, tglKeluar: tgl, alasan }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch((e) => { setKirim(false); galat(e); }); };
  return (<div>
    <h3 style={{ marginTop: 0 }}><Ikon n="user-x" />Nonaktifkan {u.nama}</h3>
    <div className="note">Akun tidak bisa login lagi dan tidak dihitung sebagai karyawan aktif. Absensi, cuti, lembur, gaji, dan data lainnya <b>tetap tersimpan</b>, dan tetap muncul di rekap tanggal sebelum ia keluar. Bisa diaktifkan kembali kapan saja.</div>
    <label>Tanggal keluar (hari kerja terakhir)</label>
    <input type="date" value={tgl} min={u.tglMasuk || undefined} onChange={(e) => setTgl(e.target.value)} />
    <label>Alasan keluar</label>
    <select value={pilih} onChange={(e) => setPilih(e.target.value)}><option value="">— pilih alasan —</option>{ALASAN_KELUAR.map((a) => <option key={a} value={a}>{a}</option>)}</select>
    {pilih === 'Lainnya' && <input style={{ marginTop: 8 }} placeholder="Tuliskan alasannya" maxLength={255} value={lain} onChange={(e) => setLain(e.target.value)} />}
    <button className="btn red" style={{ marginTop: 14 }} disabled={!alasan || !tgl || kirim} onClick={simpan}><Ikon n="user-x" />{kirim ? 'Menyimpan…' : 'Nonaktifkan'}</button>
  </div>);
}
function AktifkanKaryawan({ u, selesai }: { u: Data; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [kirim, setKirim] = useState(false);
  const simpan = () => { setKirim(true);
    api<{ pesan: string }>('adm_user_aktifkan', { id: u.id }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch((e) => { setKirim(false); galat(e); }); };
  return (<div>
    <h3 style={{ marginTop: 0 }}><Ikon n="user-check" />Aktifkan kembali {u.nama}?</h3>
    <div className="note">{u.tglKeluar ? <>Tercatat keluar {tglPendek(u.tglKeluar)}{u.alasanKeluar && <> ({u.alasanKeluar})</>}. </> : null}Setelah diaktifkan, akun bisa login lagi dengan PIN lamanya, dan tanggal serta alasan keluar dihapus.</div>
    <button className="btn" style={{ marginTop: 14 }} disabled={kirim} onClick={simpan}><Ikon n="user-check" />{kirim ? 'Menyimpan…' : 'Aktifkan kembali'}</button>
  </div>);
}

export default function Karyawan() {
  const { bukaSheet, galat } = useAplikasi();
  const [list, setList] = useState<Data[] | null>(null);
  const [cabang, setCabang] = useState<Data[]>([]);
  const [org, setOrg] = useState<DataOrganisasi | null>(null);
  const [kontrak, setKontrak] = useState<Data[]>([]);
  const [cari, setCari] = useState('');
  const [lihat, setLihat] = useState<'aktif' | 'nonaktif' | 'semua'>('aktif');

  const muat = useCallback(() => {
    Promise.all([api<Data[]>('adm_users'), api<Data[]>('adm_cabang', {}, true)])
      .then(([u, c]) => { setList(u); setCabang(c); }).catch(galat);
    api<DataOrganisasi>('org_data', {}, true).then(setOrg).catch(() => {});
    api<Data[]>('kr_kontrak', { hari: 45 }, true).then(setKontrak).catch(() => {});
  }, [galat]);
  useEffect(() => { muat(); }, [muat]);

  const form = (u: Data | null, dariLamaran?: Data) => bukaSheet(<FormKaryawan u={u} list={list ?? []} cabang={cabang} org={org} selesai={muat} dariLamaran={dariLamaran} />);
  // dari menu Rekrutmen: "Jadikan Karyawan" membuka form Tambah Karyawan yang sudah terisi data kandidat
  const router = useRouter();
  const sudahLamaran = useState({ v: false })[0];
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('dari_lamaran'));
    if (!id || !list || sudahLamaran.v) return;
    sudahLamaran.v = true;
    router.replace('/karyawan');
    api<Data>('rk_jadikan_karyawan', { id }).then((d) => form(null, d)).catch(galat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  const profil = (id: number) => bukaSheet(<ProfilKaryawan id={id} edit={(u) => form(u)} />, { besar: true });
  const ekspor = () => api<Data[]>('adm_users').then((l) => keExcel(l.map((u) => ({
    NIK: u.nik, Nama: u.nama, Jabatan: u.jabatan, 'Level Jabatan': labelLevel(u.levelJabatan), Divisi: u.dept, Peran: labelRole(u.role, u.akses), 'Lokasi Kerja': u.cabangNama || '',
    'Pola Jam': u.jamMode, 'Shift Bawaan': u.shiftNama || '', 'Target Jam/Hari': u.jamMode === 'fleksibel' && !u.targetMenit ? 'Tanpa target' : u.targetMenit / 60, 'Jam Inti': u.intiMulai ? u.intiMulai + '–' + u.intiSelesai : '',
    'Tanggal Masuk': u.tglMasuk, 'Masa Kerja': masaKerjaTeks(u.masaKerjaBulan), Status: STATUS_KERJA[u.statusKerja] || '', 'Kontrak Selesai': u.kontrakSelesai || '',
    'Hak Cuti': u.cutiAktif ? 'Aktif' : 'Nonaktif', Jatah: u.jatahEfektif, Terpakai: u.terpakai, Sisa: u.sisa, 'Mode Absen': u.lokasiMode,
    'No HP': u.noHp, Email: u.email, Alamat: u.alamat, 'Status Akun': u.aktif ? 'Aktif' : 'Nonaktif', 'Tanggal Keluar': u.tglKeluar || '', 'Alasan Keluar': u.alasanKeluar || '',
  })), 'Karyawan', 'data-karyawan-' + todayStr())).catch(galat);
  const q = cari.trim().toLowerCase();
  const nAktif = (list ?? []).filter((u) => u.aktif).length, nNonaktif = (list ?? []).length - nAktif;
  const tampil = (list ?? []).filter((u) => lihat === 'semua' || (lihat === 'aktif') === !!u.aktif).filter((u) => !q || `${u.nama} ${u.nik} ${u.jabatan} ${u.dept} ${labelLevel(u.levelJabatan)}`.toLowerCase().includes(q));

  return (<>
    {kontrak.length > 0 && (
      <div className="card glow"><h3><Ikon n="file-clock" />Kontrak berakhir dalam 45 hari <span className="badge b-amber">{kontrak.length}</span></h3>
        {kontrak.map((k) => (
          <div key={k.id} className="item"><div className="top">
            <div className="orang"><Avatar u={k} ukuran={34} /><div><b>{k.nama}</b><div className="tiny muted">{k.jabatan} · {STATUS_KERJA[k.statusKerja] || k.statusKerja}</div></div></div>
            <div style={{ textAlign: 'right' }}><span className={'badge ' + (k.sisaHari < 0 ? 'b-red' : k.sisaHari <= 14 ? 'b-amber' : 'b-blue')}>
              {k.sisaHari < 0 ? `lewat ${-k.sisaHari} hari` : k.sisaHari === 0 ? 'hari ini' : `${k.sisaHari} hari lagi`}</span>
              <div className="tiny muted">{tglPendek(k.kontrakSelesai)}</div></div></div>
            <button className="btn ghost sm auto" style={{ marginTop: 8 }} onClick={() => profil(k.id)}><Ikon n="eye" />Lihat profil</button></div>))}
      </div>)}
    <div className="card">
      <div className="page-head" style={{ margin: 0 }}><h3 style={{ margin: 0 }}><Ikon n="users" />Data Karyawan <span className="m">({nAktif} aktif{nNonaktif ? ` · ${nNonaktif} nonaktif` : ''})</span></h3>
        <input placeholder="Cari nama / NIK / divisi" style={{ width: 240 }} value={cari} onChange={(e) => setCari(e.target.value)} /></div>
      <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn sm" onClick={() => form(null)}><Ikon n="plus" />Tambah Karyawan</button>
        <button className="btn sm ghost" onClick={() => bukaSheet(<ImportKaryawan selesai={muat} />, { besar: true })}><Ikon n="upload" />Import Excel</button>
        <button className="btn sm ghost" onClick={() => bukaSheet(<ImportDatabaseKaryawan selesai={muat} />, { besar: true })}><Ikon n="file-spreadsheet" />Import Database HRD</button>
        <button className="btn sm ghost" onClick={ekspor}><Ikon n="download" />Export Excel</button>
      </div>
      <div className="seg" style={{ marginTop: 12 }}>{([['aktif', `Aktif (${nAktif})`], ['nonaktif', `Nonaktif (${nNonaktif})`], ['semua', 'Semua']] as [typeof lihat, string][]).map(([k, t]) =>
        <button key={k} className={lihat === k ? 'on' : ''} onClick={() => setLihat(k)}>{t}</button>)}</div>
      {lihat === 'nonaktif' && <div className="note" style={{ marginTop: 10 }}>Karyawan nonaktif (keluar / resign) tidak bisa login dan tidak dihitung sebagai karyawan aktif. Seluruh datanya (absensi, cuti, lembur, gaji) tetap tersimpan dan tetap muncul di rekap tanggal sebelum ia keluar.</div>}
      {list && !tampil.length && <div className="empty"><Ikon n="inbox" />{q ? 'Tidak ada yang cocok dengan pencarian.' : lihat === 'nonaktif' ? 'Belum ada karyawan nonaktif.' : 'Belum ada karyawan.'}</div>}
      {!list ? <div className="skel" style={{ height: 160, marginTop: 12 }} /> : (
        <div className="tblwrap"><table><thead><tr><th>NIK</th><th>Nama</th><th>WhatsApp</th><th>Status</th><th>Lokasi Kerja</th><th>Pola Jam</th><th>Divisi</th><th>Jabatan</th>
          <th>Masuk Kerja</th><th>Hak Cuti</th><th>Sisa/Jatah</th><th>Mode Absen</th><th>Peran</th><th></th></tr></thead>
          <tbody>{tampil.map((u) => {
            const atasan = u.atasanId ? list.find((x) => x.id === u.atasanId)?.nama : '';
            const wa = normalisasiNomorWhatsApp(u.noHp);
            return (
              <tr key={u.id}>
                <td><b>{u.nik}</b></td>
                <td><div className="orang" style={{ cursor: 'pointer' }} onClick={() => profil(u.id)}><Avatar u={u} ukuran={34} />
                  <div><b>{u.nama}</b><div className="tiny muted">{u.jabatan}{atasan && ' · atasan ' + atasan}</div></div></div></td>
                <td>{wa ? <a className="btn icon ghost" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"
                  aria-label={`WhatsApp ${u.nama}`} title={`WhatsApp ${u.noHp}`} style={{ color: '#25d366' }}><Ikon n="whatsapp" /></a> : <span className="muted" title="Nomor WhatsApp belum diisi">—</span>}</td>
                <td><BadgeStatusKerja u={u} /></td>
                <td>{u.cabangNama ? <>{u.cabangNama}{u.cabangTipe === 'pusat' && <> <span className="badge b-purple">Pusat</span></>}</> : <span className="badge b-red">belum diatur</span>}</td>
                <td>{u.jamMode === 'shift' ? <><span className="badge b-blue">Shift</span><div className="tiny muted">{u.shiftNama || 'belum diatur'}</div></>
                  : u.jamMode === 'fleksibel' ? <><span className="badge b-green">Fleksibel</span><div className="tiny muted">{u.targetMenit ? `${u.targetMenit / 60} jam/hari` : 'tanpa target (part time)'}{u.intiMulai && ` · inti ${u.intiMulai}–${u.intiSelesai}`}</div></>
                    : <span className="badge b-gray">Tetap</span>}</td>
                <td>{u.dept || '-'}</td>
                <td>{u.levelJabatan ? <span className={'badge ' + (LEVEL_JABATAN.find((x) => x[0] === u.levelJabatan)?.[2] ?? 'b-gray')}>{labelLevel(u.levelJabatan)}</span>
                  : <span className="badge b-red" title="Level jabatan belum diisi">belum diisi</span>}
                  {u.jabatan && <div className="tiny muted">{u.jabatan}</div>}</td>
                <td>{tglPendek(u.tglMasuk)}<div className="tiny muted">{masaKerjaTeks(u.masaKerjaBulan)}</div></td>
                <td>{u.role === 'direktur' ? <span className="badge b-purple">Super Admin</span> : <>
                  <span className={'badge ' + (u.cutiAktif ? 'b-green' : 'b-gray')}>{u.cutiAktif ? 'Aktif' : 'Nonaktif'}</span>{' '}
                  <span className="tiny muted">{u.cutiMode === 'on' ? 'Manual ON' : u.cutiMode === 'off' ? 'Manual OFF' : 'Otomatis'}</span></>}</td>
                <td>{u.cutiAktif ? `${u.sisa} / ${u.jatahEfektif}` : '—'}</td>
                <td>{u.lokasiMode === 'lapangan' ? <span className="badge b-purple">Lapangan {String(u.minJarakKm).replace('.', ',')} km</span>
                  : u.lokasiMode === 'bebas' ? <span className="badge b-gray">Bebas</span> : <span className="badge b-blue">Kantor</span>}</td>
                <td>{!u.aktif ? <><span className="badge b-red">Nonaktif</span>{u.tglKeluar && <div className="tiny muted">keluar {tglPendek(u.tglKeluar)}{u.alasanKeluar && ` · ${u.alasanKeluar}`}</div>}</>
                  : <span className="badge b-blue">{labelRole(u.role, u.akses)}</span>}</td>
                <td><div className="row" style={{ gap: 6 }}><TombolMasukSebagai u={u} ringkas /><button className="btn sm auto ghost" onClick={() => form(u)}>Edit</button>
                  {u.aktif ? <button className="btn sm auto ghost" title="Nonaktifkan (keluar / resign)" onClick={() => bukaSheet(<NonaktifkanKaryawan u={u} selesai={muat} />)}><Ikon n="user-x" />Nonaktifkan</button>
                    : <button className="btn sm auto ghost" onClick={() => bukaSheet(<AktifkanKaryawan u={u} selesai={muat} />)}><Ikon n="user-check" />Aktifkan</button>}</div></td>
              </tr>);
          })}</tbody></table></div>)}
      <div className="tiny muted" style={{ marginTop: 8 }}>Hak cuti <b>Otomatis</b> aktif sendiri setelah 12 bulan kerja. <b>Mode Lapangan</b>: absen terbuka hanya setelah menjauh sekian km dari titik awal.
        Karyawan bermode <b>Kantor</b> hanya bisa absen di lokasi kerjanya sendiri.</div>
    </div>
  </>);
}

/* ---------- profil karyawan (dibuka HC) ---------- */
function ProfilKaryawan({ id, edit }: { id: number; edit: (u: Data) => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [d, setD] = useState<Data | null>(null);
  const muat = useCallback(() => { api<Data>('kr_profil', { id }).then(setD).catch(galat); }, [id, galat]);
  useEffect(() => { muat(); }, [muat]);
  if (!d) return <div className="skel" style={{ height: 240 }} />;
  const u = d.profil;
  const gantiFoto = async (f?: File) => {
    try { const b = await bacaBerkas(f, 900); const r = await api<{ pesan: string }>('kr_avatar', { id, gambar: b.data }); toast(r.pesan); muat(); } catch (e) { galat(e); }
  };
  const kv = (k: string, v: string) => <div className="kv" key={k}><span>{k}</span><span style={{ textAlign: 'right' }}><b>{v}</b></span></div>;
  return (<>
    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <label style={{ margin: 0, cursor: 'pointer' }} title="Ganti foto"><Avatar u={u} ukuran={64} />
        <input type="file" accept="image/*" className="hidden" onChange={(e) => gantiFoto(e.target.files?.[0])} /></label>
      <div><h3 style={{ margin: 0 }}>{u.nama}</h3><div className="muted small">{u.nik} · {u.jabatan}{u.dept && ' · ' + u.dept}</div>
        <div style={{ marginTop: 6 }}><BadgeStatusKerja u={u} /> <span className="badge b-blue">{labelRole(u.role, u.akses)}</span></div></div>
    </div>
    <div className="grid-2" style={{ marginTop: 6 }}>
      <div className="card flat">{[kv('Atasan', u.atasanNama || '—'), kv('Lokasi', u.cabangNama || '—'), kv('Masuk', tglPendek(u.tglMasuk)),
        kv('Kontrak', u.kontrakSelesai ? tglPendek(u.kontrakSelesai) : '—'), kv('HP', u.noHp || '—'), kv('Email', u.email || '—'), kv('Alamat', u.alamat || '—'),
        kv('Rekening', u.bankRekening ? `${u.bankNama} ${u.bankRekening}` : '—'), kv('NPWP', u.npwp || '—'),
        kv('Darurat', u.daruratNama ? `${u.daruratNama} (${u.daruratHubungan}) ${u.daruratHp}` : '—')]}</div>
      <div className="card flat"><h3><Ikon n="file-text" />Dokumen</h3><DaftarDokumen list={d.dokumen} userId={u.id} jenis={d.jenisDokumen} segarkan={muat} /></div>
    </div>
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn ghost" onClick={tutupSheet}>Tutup</button>
      <TombolMasukSebagai u={u} />
      <button className="btn" onClick={() => api<Data[]>('adm_users', {}, true).then((l) => edit(l.find((x) => x.id === u.id)!)).catch(galat)}><Ikon n="pencil" />Edit data</button>
    </div>
  </>);
}

function TombolMasukSebagai({ u, ringkas = false }: { u: Data; ringkas?: boolean }) {
  const { me, setMe, tutupSheet, yakin, galat } = useAplikasi();
  const router = useRouter();
  if (me?.role !== 'direktur' || u.role !== 'karyawan' || !u.aktif) return null;
  const masuk = async () => {
    if (!(await yakin(`Masuk sebagai ${u.nama}?`, 'Aplikasi akan memakai hak akses akun karyawan ini. Anda dapat kembali ke Super Admin dari banner di bagian atas halaman.', { ya: 'Masuk sebagai karyawan' }))) return;
    try {
      const r = await api<{ me: Me }>('impersonasi_masuk', { id: u.id }, true);
      setMe(r.me); tutupSheet(); router.replace('/beranda');
    } catch (e) { galat(e); }
  };
  return <button className={'btn sm auto ghost' + (ringkas ? '' : ' soft')} title={`Masuk sebagai ${u.nama}`} onClick={masuk}>
    <Ikon n="user" />{ringkas ? 'Masuk' : 'Masuk sebagai'}
  </button>;
}

/* ---------- form tambah / edit karyawan ---------- */
function FormKaryawan({ u, list, cabang, org, selesai, awal, dariLamaran }: { u: Data | null; list: Data[]; cabang: Data[]; org: DataOrganisasi | null; selesai: () => void; awal?: Data; dariLamaran?: Data }) {
  const { me, settings, bukaSheet, tutupSheet, yakin, toast, galat } = useAplikasi();
  const [tab, setTab] = useState('kerja');
  const [v, setV] = useState<Data>(() => awal ?? ({
    nik: u?.nik ?? '', pin: u ? '' : PIN_AWAL, nama: u?.nama ?? '', jabatan: u?.jabatan ?? '', dept: u?.dept ?? '', cabangId: u?.cabangId ?? 0,
    tglMasuk: u?.tglMasuk ?? todayStr(), role: ['admin', 'direktur', 'atasan'].includes(u?.role) ? u!.role : 'karyawan', atasanId: u?.atasanId ?? 0,
    unitId: u?.unitId ?? 0, jabatanId: u?.jabatanId ?? 0, levelJabatan: u?.levelJabatan || tebakLevel(u?.jabatan ?? ''),
    statusKerja: u?.statusKerja ?? 'tetap', tglKeluar: u?.tglKeluar ?? '', kontrakMulai: u?.kontrakMulai ?? '', kontrakSelesai: u?.kontrakSelesai ?? '',
    cutiMode: u?.cutiMode ?? 'auto', jatah: u?.jatah ?? settings.jatahDefault, sisaCuti: u?.cutiAktif ? u.sisa : '', jamMode: u?.jamMode === 'fleksibel' ? 'fleksibel' : 'tetap',
    targetMenit: u?.targetMenit ?? 480, intiMulai: u?.intiMulai ?? '', intiSelesai: u?.intiSelesai ?? '', liburHari: u?.liburHari ?? '',
    lokasiMode: u?.lokasiMode ?? 'kantor', minJarakKm: u?.minJarakKm ?? settings.minJarakDefault, baseLabel: u?.baseLabel ?? '',
    baseLat: u?.baseLat ?? null, baseLng: u?.baseLng ?? null, aktif: u ? (u.aktif ? 1 : 0) : 1,
    ...Object.fromEntries(FIELD_BIO.map((f) => [f[1], u?.[f[1]] ?? ''])),
    // kandidat rekrutmen yang diterima: data diri & posisi terisi otomatis
    ...(dariLamaran ? { nama: dariLamaran.nama, jabatan: dariLamaran.jabatan, dept: dariLamaran.dept, statusKerja: dariLamaran.statusKerja, tglMasuk: dariLamaran.tglMasuk,
      noHp: dariLamaran.noHp, email: dariLamaran.email, pendidikan: dariLamaran.pendidikan, jurusan: dariLamaran.jurusan, institusi: dariLamaran.institusi,
      unitId: org?.unit.find((o) => o.nama.toLowerCase() === String(dariLamaran.dept).toLowerCase())?.id ?? 0 } : {}),
  }));
  const [kirim, setKirim] = useState(false);
  // data gaji (tabel yang sama dengan menu Payroll); hanya HC / Finance / Super Admin
  const bolehGaji = ['admin', 'finance', 'direktur'].includes(me?.role ?? '');
  const [gaji, setGaji] = useState<Data | null>(null);
  const [gajiUbah, setGajiUbah] = useState(false);
  useEffect(() => {
    if (!bolehGaji) return;
    api<Data>('py_gaji_satu', { userId: u?.id ?? 0 }, true)
      .then((d) => setGaji({ ...d, gajiPokok: d.gajiPokok ? String(d.gajiPokok) : '', nominal: Object.fromEntries(d.komponen.map((k: Data) => [k.id, k.nominal ? String(k.nominal) : ''])) }))
      .catch(() => {});
  }, [bolehGaji, u?.id]);
  const setGajiPokok = (x: string) => { setGaji((g) => g && ({ ...g, gajiPokok: x.replace(/\D/g, '') })); setGajiUbah(true); };
  const setKomp = (id: number, x: string) => { setGaji((g) => g && ({ ...g, nominal: { ...g.nominal, [id]: x.replace(/\D/g, '') } })); setGajiUbah(true); };
  const set = (k: string) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  // pindah divisi / jabatan: bawahan langsung tidak ikut berubah otomatis, jadi tawarkan atasan baru untuk mereka
  const bawahan = u ? list.filter((x) => x.aktif && x.atasanId === u.id) : [];
  const posisiBerubah = !!u && (+v.unitId !== +(u.unitId ?? 0) || +v.jabatanId !== +(u.jabatanId ?? 0) || v.dept !== (u.dept ?? '') || v.jabatan !== (u.jabatan ?? '') || !+v.aktif);
  // divisi yang dipakai pembanding: unit terpilih di form (bila ada) atau teks divisi
  const divisiKini = (org?.unit.find((o) => o.id === +v.unitId)?.nama ?? v.dept ?? '').trim();
  const bedaDivisi = bawahan.filter((x) => (x.dept ?? '').trim() && divisiKini && (x.dept ?? '').trim() !== divisiKini && !/direksi/i.test(divisiKini));
  const perluPerhatian = posisiBerubah || bedaDivisi.length > 0;
  const [bawahanKe, setBawahanKe] = useState(0);

  // setelah memilih titik, form dibuka lagi dengan isian terakhir
  const pilihTitik = () => {
    const isi = v, buka = (x: Data) => bukaSheet(<FormKaryawan u={u} list={list} cabang={cabang} org={org} selesai={selesai} awal={x} dariLamaran={dariLamaran} />);
    bukaSheet(<PilihPeta judul="Titik Awal Kunjungan" lat={v.baseLat} lng={v.baseLng} radius={(+v.minJarakKm || 2.5) * 1000} tipeRadius="luar"
      simpan={(lat, lng) => { buka({ ...isi, baseLat: lat, baseLng: lng }); toast('Titik awal dipilih, tekan Simpan'); }} batal={() => buka(isi)} />);
  };

  const simpan = async () => {
    if (v.lokasiMode === 'lapangan' && v.baseLat == null) { toast('Pilih titik awal di peta dulu', true); return; }
    if (v.lokasiMode === 'kantor' && !+v.cabangId) { toast('Pilih lokasi kerja karyawan ini', true); return; }
    setKirim(true);
    try {
      const r = await api<{ pesan: string; id: number }>('adm_user_save', { ...v, id: u?.id ?? 0, cabangId: +v.cabangId, atasanId: +v.atasanId, jatah: +v.jatah,
        sisaCuti: u?.cutiAktif && String(v.sisaCuti) !== String(u.sisa) ? v.sisaCuti : undefined,
        unitId: +v.unitId, jabatanId: +v.jabatanId, targetMenit: +v.targetMenit, minJarakKm: +v.minJarakKm, aktif: +v.aktif,
        pindahBawahanKe: bawahan.length ? bawahanKe : 0 });
      if (dariLamaran && r.id) await api('rk_tautkan_karyawan', { id: dariLamaran.lamaranId, userId: r.id }, true).catch(() => {});
      const uid = r.id || u?.id;
      if (bolehGaji && gaji && gajiUbah && uid) {
        try { await api('py_gaji_ringkas_simpan', { userId: uid, gajiPokok: gaji.gajiPokok || '0', ptkp: gaji.ptkp, komponen: gaji.nominal }); }
        catch (e) { tutupSheet(); selesai(); toast('Data karyawan tersimpan, tetapi data gaji gagal disimpan: ' + (e instanceof Error ? e.message : String(e)), true); return; }
      }
      tutupSheet(); toast(r.pesan + (bolehGaji && gajiUbah ? ' · gaji diperbarui' : '')); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  const hapus = async () => {
    if (!u || !(await yakin('Hapus karyawan ini beserta data absensi & cutinya?'))) return;
    api<{ pesan: string }>('adm_user_del', { id: u.id }).then((r) => { tutupSheet(); toast(r.pesan); selesai(); }).catch(galat);
  };
  const inputBio = (panel: string) => FIELD_BIO.filter((f) => f[0] === panel).map((f) => (
    <div key={f[1]}><label>{f[2]}</label>
      {f[3] === 'sel' ? <select value={v[f[1]] ?? ''} onChange={set(f[1])}>{f[4]!.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        : <input type={f[3] === 'date' ? 'date' : 'text'} value={v[f[1]] ?? ''} onChange={set(f[1])} />}</div>));

  return (<>
    <h3>{u ? 'Edit' : 'Tambah'} Karyawan</h3>
    <div className="seg">{[['kerja', 'briefcase', 'Kepegawaian'], ['bio', 'id-card', 'Biodata'], ['bank', 'landmark', 'Bank & BPJS'], ['darurat', 'heart-pulse', 'Kontak Darurat']]
      .map(([k, ic, t]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ikon n={ic} />{t}</button>)}</div>
    {tab === 'kerja' && (<div className="ftab">
      <div className="row"><div><label>NIK / ID</label><input value={v.nik} onChange={set('nik')} /></div>
        <div><label>PIN {u && <span className="tiny">(kosongkan bila tidak diubah)</span>}</label><input value={v.pin} onChange={set('pin')} inputMode="numeric" placeholder={u ? '••••••' : ''} /></div></div>
      <label>Nama lengkap</label><input value={v.nama} onChange={set('nama')} />
      {org && org.unit.length ? (<div className="row">
        <div><label>Unit organisasi / divisi</label><select value={v.unitId} onChange={(e) => setV((x) => ({ ...x, unitId: +e.target.value,
          jabatanId: org.jabatan.find((j) => j.id === +x.jabatanId)?.unitId === +e.target.value ? x.jabatanId : 0 }))}>
          <option value={0}>— pilih unit —</option>{org.unit.map((o) => <option key={o.id} value={o.id}>{o.nama}{o.indukNama && ` · ${o.indukNama}`}</option>)}</select></div>
        <div><label>Jabatan</label><select value={v.jabatanId} onChange={set('jabatanId')}><option value={0}>— pilih jabatan —</option>
          {org.jabatan.filter((j) => !+v.unitId || j.unitId === +v.unitId || !j.unitId).map((j) => <option key={j.id} value={j.id}>{j.nama}</option>)}</select></div>
      </div>) : (<div className="row"><div><label>Jabatan</label><input value={v.jabatan} onChange={set('jabatan')} /></div>
        <div><label>Divisi</label><input value={v.dept} onChange={set('dept')} /></div></div>)}
      {org && org.unit.length > 0 && <div className="tiny muted" style={{ marginTop: 4 }}>Unit & jabatan baru ditambahkan di menu Struktur Organisasi.</div>}
      <label>Level jabatan</label>
      <select value={v.levelJabatan} onChange={set('levelJabatan')}><option value="">— pilih level —</option>
        {LEVEL_JABATAN.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      {u && !u.levelJabatan && v.levelJabatan && <div className="tiny muted" style={{ marginTop: 4 }}>Usulan otomatis dari nama jabatan. Periksa lalu tekan Simpan.</div>}
      <label>Lokasi kerja</label>
      <select value={v.cabangId} onChange={set('cabangId')}><option value={0}>— pilih lokasi —</option>
        {cabang.map((c) => <option key={c.id} value={c.id}>{c.nama}{c.tipe === 'pusat' ? ' (Kantor Pusat)' : ''}{c.aktif ? '' : ' — nonaktif'}</option>)}</select>
      <div className="row"><div><label>Tanggal masuk kerja</label><input type="date" value={v.tglMasuk} onChange={set('tglMasuk')} /></div>
        <div><label>Peran</label><select value={v.role} onChange={set('role')}><option value="karyawan">Staff</option>
          <option value="atasan">Supervisor (approve tim di bawahnya)</option><option value="admin">HC (kendali penuh)</option>
          {isDir(me) && <option value="direktur">Super Admin</option>}</select></div></div>
      <label>Atasan langsung <span className="tiny">(struktur organisasi & siapa Supervisor yang meng-approve)</span></label>
      <select value={v.atasanId} onChange={set('atasanId')}><option value={0}>— tidak ada —</option>
        {list.filter((x) => x.aktif && x.id !== u?.id).map((x) => <option key={x.id} value={x.id}>{x.nama} · {x.jabatan}</option>)}</select>
      {bawahan.length > 0 && (
        <div className={perluPerhatian ? 'warn' : 'note'} style={{ marginTop: 12 }}>
          <b>{perluPerhatian ? `${u!.nama} masih memiliki ${bawahan.length} bawahan langsung` : `Bawahan langsung (${bawahan.length})`}</b>
          <div className="tiny" style={{ marginTop: 4 }}>{bawahan.map((x) => `${x.nama}${x.dept ? ` (${x.dept})` : ''}`).join(', ')}</div>
          {bedaDivisi.length > 0 && !posisiBerubah && <div className="tiny" style={{ marginTop: 6 }}>{bedaDivisi.length} di antaranya berada di divisi lain dari {u!.nama.split(' ')[0]} ({divisiKini}). Bila {u!.nama.split(' ')[0]} sudah pindah divisi, pindahkan mereka ke atasan yang baru.</div>}
          {posisiBerubah && <div className="tiny" style={{ marginTop: 6 }}>Memindah divisi, jabatan, atau menonaktifkan akun tidak memindahkan bawahannya. Mereka tetap tampil di bawah {u!.nama.split(' ')[0]} pada Struktur Organisasi, dan pengajuan mereka tetap dikirim kepadanya.</div>}
          <label>Pindahkan bawahan tersebut ke</label>
          <select value={bawahanKe} onChange={(e) => setBawahanKe(+e.target.value)}>
            <option value={0}>— tetap di bawah {u!.nama} —</option>
            {list.filter((x) => x.aktif && x.id !== u!.id && !bawahan.some((b) => b.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.nama} · {x.jabatan}</option>)}</select>
        </div>)}
      <div className="row"><div><label>Status kepegawaian</label><select value={v.statusKerja} onChange={set('statusKerja')}>
        {[['tetap', 'Tetap (PKWTT)'], ['kontrak', 'Kontrak (PKWT)'], ['probation', 'Masa percobaan'], ['magang', 'Magang'], ['harian', 'Harian lepas'], ['freelance', 'Freelance / Mitra']]
          .map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div><label>Tanggal keluar <span className="tiny">(bila resign)</span></label><input type="date" value={v.tglKeluar} onChange={set('tglKeluar')} /></div></div>
      <div className="row"><div><label>Kontrak mulai</label><input type="date" value={v.kontrakMulai} onChange={set('kontrakMulai')} /></div>
        <div><label>Kontrak berakhir</label><input type="date" value={v.kontrakSelesai} onChange={set('kontrakSelesai')} /></div></div>
      {bolehGaji && (<>
        <div className="sep" />
        <label style={{ marginTop: 0 }}><Ikon n="wallet" /> Data gaji</label>
        {!gaji ? <div className="skel" style={{ height: 60 }} /> : (<>
          <label>Gaji pokok per bulan (Rp)</label>
          <input inputMode="numeric" value={formatRp(gaji.gajiPokok)} onChange={(e) => setGajiPokok(e.target.value)} placeholder="mis. 4.500.000" />
          <label>Status PTKP <span className="tiny muted">(TK = tidak kawin, K = kawin, angka = tanggungan)</span></label>
          <select value={gaji.ptkp} onChange={(e) => { setGaji((g) => g && ({ ...g, ptkp: e.target.value })); setGajiUbah(true); }}>
            {['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'].map((x) => <option key={x}>{x}</option>)}</select>
          {gaji.komponen.map((k: Data) => (<div key={k.id}>
            <label>{k.nama} (Rp) <span className="tiny muted">{k.jenis === 'potongan' ? 'potongan' : 'tunjangan'}{k.hitung === 'per_hadir' ? ' · per hari hadir' : ' · per bulan'}</span></label>
            <input inputMode="numeric" value={formatRp(gaji.nominal[k.id])} onChange={(e) => setKomp(k.id, e.target.value)} placeholder="0" /></div>))}
          <div className="tiny muted" style={{ marginTop: 6 }}>Tersambung dengan menu Payroll. Kosongkan komponen yang tidak didapat.
            Kepesertaan BPJS, PPh 21, dan hak lembur diatur di menu Payroll → Data Gaji.
            {gaji.diubahOleh && <> Terakhir diubah oleh <b>{gaji.diubahOleh}</b>{gaji.diubahPada && ' · ' + tglPendek(String(gaji.diubahPada).slice(0, 10))}.</>}</div></>)}
      </>)}
      <div className="sep" />
      <label style={{ marginTop: 0 }}>Hak cuti tahunan</label>
      <select value={v.cutiMode} onChange={set('cutiMode')}><option value="auto">Otomatis — aktif setelah 12 bulan kerja</option>
        <option value="on">ON — paksa aktifkan</option><option value="off">OFF — nonaktifkan</option></select>
      <label>Jatah cuti per tahun (hari)</label><input type="number" min={0} max={60} value={v.jatah} onChange={set('jatah')} />
      {u?.cutiAktif ? <>
        <label>Sisa cuti periode {rentangTgl(u.cutiPeriode?.mulai, u.cutiPeriode?.selesai)} (hari)</label><input type="number" min={0} max={60} value={v.sisaCuti} onChange={set('sisaCuti')} />
        <div className="tiny muted" style={{ marginTop: 4 }}>Ubah bila sebagian cuti periode ini sudah dipakai di luar HRIS. Cuti yang disetujui nanti tetap mengurangi angka ini. Mulai 2027 periode cuti = tahun kalender: jatah kembali penuh tiap 1 Januari (sisa tahun lalu tidak terbawa); di tahun karyawan memasuki bulan kerja ke-13, jatahnya sesuai sisa bulan tahun itu.</div></>
        : u && <div className="tiny muted" style={{ marginTop: 6 }}>Sisa cuti bisa diatur setelah hak cuti karyawan ini aktif.</div>}
      <div className="sep" />
      <label style={{ marginTop: 0 }}>Pola jam kerja</label>
      <select value={v.jamMode} onChange={set('jamMode')}><option value="tetap">Tetap — jam kerja per hari sesuai Pengaturan</option>
        <option value="fleksibel">Fleksibel — bebas jam masuk, wajib genap sekian jam</option></select>
      {v.jamMode === 'fleksibel' && (<>
        <label>Target jam kerja per hari</label><select value={v.targetMenit} onChange={set('targetMenit')}>
          {[240, 300, 360, 420, 480, 540, 600].map((mn) => <option key={mn} value={mn}>{mn / 60} jam</option>)}
          <option value={0}>Tanpa target (part time)</option></select>
        {+v.targetMenit === 0 && <div className="tiny muted" style={{ marginTop: 4 }}>Bebas jam masuk & pulang: tidak ada keterlambatan, kurang jam, setengah hari, maupun lembur otomatis. Lembur tetap bisa diajukan manual.</div>}
        <div className="row"><div><label>Jam inti mulai <span className="tiny">(opsional)</span></label><input type="time" value={v.intiMulai} onChange={set('intiMulai')} /></div>
          <div><label>Jam inti selesai</label><input type="time" value={v.intiSelesai} onChange={set('intiSelesai')} /></div></div></>)}
      <label>Hari libur mingguan</label>
      <select value={v.liburHari ?? ''} onChange={set('liburHari')}>
        {[['', 'Bawaan (mengikuti hari libur di Jam Kerja Pengaturan)'], ['0', 'Tidak ada libur mingguan tetap'], ['7', 'Setiap Minggu'], ['6', 'Setiap Sabtu'],
          ['6,7', 'Sabtu & Minggu'], ['5', 'Setiap Jumat']].map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <div className="sep" />
      <label style={{ marginTop: 0 }}>Mode lokasi absen</label>
      <select value={v.lokasiMode} onChange={set('lokasiMode')}><option value="kantor">Kantor — wajib di dalam radius kantor</option>
        <option value="lapangan">Lapangan — wajib menjauh dari titik awal</option><option value="bebas">Bebas — tanpa batas lokasi</option></select>
      {v.lokasiMode === 'lapangan' && (<>
        <label>Jarak minimum dari titik awal (km)</label><input type="number" step="0.1" min="0.1" value={v.minJarakKm} onChange={set('minJarakKm')} />
        <label>Titik awal (hotel / mess / rumah saat kunjungan)</label><input value={v.baseLabel} onChange={set('baseLabel')} placeholder="Mis. Hotel Santika" />
        <div className="note" style={{ marginTop: 8 }}>{v.baseLat != null ? <>Titik: <b>{(+v.baseLat).toFixed(6)}, {(+v.baseLng).toFixed(6)}</b></> : 'Titik awal belum dipilih'}</div>
        <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={pilihTitik}><Ikon n="map-pin" />Pilih Titik Awal di Peta</button></>)}
      <div className="sep" />
      <label style={{ marginTop: 0 }}>Status akun</label><select value={v.aktif} onChange={set('aktif')}><option value={1}>Aktif (bisa login)</option><option value={0}>Nonaktif</option></select>
    </div>)}
    {tab === 'bio' && <div className="ftab">{inputBio('bio')}</div>}
    {tab === 'bank' && <div className="ftab">{inputBio('bank')}<div className="note" style={{ marginTop: 12 }}>Rekening dipakai HC untuk transfer gaji.</div></div>}
    {tab === 'darurat' && <div className="ftab">{inputBio('darurat')}</div>}
    <button className="btn" disabled={kirim} onClick={simpan}>Simpan</button>
    {u && u.id !== me?.id && <button className="btn red" onClick={hapus}>Hapus Karyawan</button>}
    <button className="btn ghost" onClick={tutupSheet}>Batal</button>
  </>);
}

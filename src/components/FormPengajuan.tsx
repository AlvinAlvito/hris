'use client';
/* Formulir pengajuan pegawai: cuti, izin/sakit, setengah hari, WFH, dinas luar kota, lembur, lupa clock in / out, izin terlambat */
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/klien/api';
import { jamKerjaTeks, pad, rupiah, todayStr } from '@/lib/klien/format';
import { aturanBaru, hariKe, hitungUpahLembur, LABEL_GOLONGAN, LABEL_LOKASI, TARIF_LEMBUR_BAWAAN, type TarifLembur } from '@/lib/lembur';
import { useAplikasi } from './Aplikasi';
import { Ikon } from './Ikon';
import { dataBukti, InputBuktiPengajuan } from './BuktiPengajuan';

type Selesai = () => void;

/* ---------- izin / sakit / setengah hari / WFH / dinas luar kota ---------- */
const JUDUL_IZIN: Record<string, string> = { izin: 'Izin / Sakit', setengah_hari: 'Izin Setengah Hari', wfh: 'Work From Home', dlk: 'Dinas Luar Kota' };
export function FormIzin({ jenis, selesai }: { jenis: 'izin' | 'setengah_hari' | 'wfh' | 'dlk'; selesai: Selesai }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [jenisIzin, setJenisIzin] = useState('sakit');
  const [mulai, setMulai] = useState(todayStr());
  const [sampai, setSampai] = useState(todayStr());
  const [sesi, setSesi] = useState<'pagi' | 'siang'>('pagi');
  const [alasan, setAlasan] = useState('');
  const [buktiLink, setBuktiLink] = useState(''), [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [kirim, setKirim] = useState(false);
  const setengah = jenis === 'setengah_hari';
  const ajukan = async () => {
    if (!alasan.trim()) { toast(jenis === 'dlk' ? 'Tuliskan kota tujuan & keperluan dinas' : jenis === 'wfh' ? 'Tuliskan tugas / laporan pekerjaan selama WFH' : 'Keterangan wajib diisi', true); return; }
    setKirim(true);
    try {
      const d: Record<string, any> = { jenis: jenis === 'izin' ? jenisIzin : jenis, tanggal: mulai, alasan: alasan.trim(), buktiLink: buktiLink.trim(), buktiFile: await dataBukti(buktiFile) };
      if (setengah) d.sesi = sesi; else d.sampai = sampai;
      const r = await api<{ pesan: string }>('ketidakhadiran_ajukan', d);
      tutupSheet(); toast(r.pesan); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (
    <>
      <h3>{JUDUL_IZIN[jenis]}</h3>
      {jenis === 'izin' && (
        <><label>Jenis</label>
          <select value={jenisIzin} onChange={(e) => setJenisIzin(e.target.value)}>
            <option value="sakit">Sakit</option><option value="izin">Izin</option>
            <option value="keperluan">Keperluan pribadi</option><option value="lainnya">Lainnya</option>
          </select></>
      )}
      {setengah ? (
        <>
          <label>Tanggal</label><input type="date" value={mulai} onChange={(e) => setMulai(e.target.value)} />
          <label>Sesi izin</label>
          <div className="seg">
            <button type="button" className={sesi === 'pagi' ? 'on' : ''} onClick={() => setSesi('pagi')}><Ikon n="sun" />Pagi (masuk siang)</button>
            <button type="button" className={sesi === 'siang' ? 'on' : ''} onClick={() => setSesi('siang')}><Ikon n="moon" />Siang (pulang lebih awal)</button>
          </div>
          <div className="tiny muted" style={{ marginTop: 6 }}>Tidak memotong jatah cuti. Target jam kerja hari itu menjadi separuh.</div>
        </>
      ) : (
        <>
          <div className="row">
            <div><label>Dari tanggal</label><input type="date" value={mulai} onChange={(e) => { setMulai(e.target.value); if (sampai < e.target.value) setSampai(e.target.value); }} /></div>
            <div><label>Sampai</label><input type="date" value={sampai} min={mulai} onChange={(e) => setSampai(e.target.value)} /></div>
          </div>
          <div className="tiny muted" style={{ marginTop: 6 }}>
            {jenis === 'izin' ? 'Tidak memotong jatah cuti. ' : 'Absen tetap dengan foto, tanpa batas lokasi kantor. '}Hari libur dalam rentang tidak dihitung.
            {jenis === 'dlk' && ' Bisa diajukan sampai 90 hari setelah tanggal dinas.'}
          </div>
        </>
      )}
      <label>{jenis === 'dlk' ? 'Kota tujuan & keperluan' : jenis === 'wfh' ? 'Tugas / laporan pekerjaan' : 'Keterangan'} <span className="tiny" style={{ color: 'var(--danger)' }}>(wajib)</span></label>
      <textarea maxLength={1000} value={alasan} onChange={(e) => setAlasan(e.target.value)}
        placeholder={jenis === 'dlk' ? 'mis. Medan — persiapan OSN tingkat provinsi' : jenis === 'wfh' ? 'mis. menyusun laporan OSN, rapat daring dengan tim Sales' : setengah ? 'mis. mengurus dokumen di kantor kelurahan' : 'mis. demam, kontrol ke dokter'} />
      <InputBuktiPengajuan link={buktiLink} setLink={setBuktiLink} file={buktiFile} setFile={setBuktiFile} />
      <button className="btn" disabled={kirim} onClick={ajukan}><Ikon n="send" />Kirim ke Atasan</button>
      <button className="btn ghost" onClick={tutupSheet}>Batal</button>
    </>
  );
}

/* ---------- cuti ---------- */
const JENIS_CUTI = ['Cuti Tahunan', 'Cuti Melahirkan', 'Cuti Penting'];   // sakit & izin harian lewat form Izin / Sakit
const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const keKunci = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const tglPendek = (t: string) => { const [y, b, d] = t.split('-').map(Number); return `${NAMA_HARI[new Date(y, b - 1, d).getDay()]}, ${d} ${BLN[b - 1]} ${y}`; };
export function FormCuti({ selesai }: { selesai: Selesai }) {
  const { me, settings, tutupSheet, toast, galat } = useAplikasi();
  const opsi = JENIS_CUTI.filter((j) => !(j === 'Cuti Tahunan' && !me?.cutiAktif));
  const [jenis, setJenis] = useState(opsi[0]);
  // arahan HRD 2 Des 2026: pilih dulu berapa hari (1–12); 1 hari cukup satu tanggal, lebih dari 1 baru rentang tanggal
  const [jumlah, setJumlah] = useState(1);
  const [mulai, setMulai] = useState(todayStr());
  const [akhir, setAkhir] = useState(todayStr());
  const [alasan, setAlasan] = useState('');
  const [buktiLink, setBuktiLink] = useState(''), [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [libur, setLibur] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(0);
  const [kirim, setKirim] = useState(false);
  const kalender = jenis === 'Cuti Melahirkan';   // cuti melahirkan: hari kalender, rentang tanggal bebas

  useEffect(() => { api<{ pending: number }>('cuti_saya', {}, true).then((d) => setPending(d.pending)).catch(() => {}); }, []);
  useEffect(() => {
    if (!settings.liburNasionalAktif) return;
    const th = new Set([mulai.slice(0, 4), akhir.slice(0, 4), String(+mulai.slice(0, 4) + 1)]);
    th.forEach((t) => api<{ tanggal: string; nama: string }[]>('info_libur', { tahun: +t }, true)
      .then((l) => setLibur((x) => ({ ...x, ...Object.fromEntries(l.map((y) => [y.tanggal, y.nama])) }))).catch(() => {}));
  }, [mulai, akhir, settings.liburNasionalAktif]);

  /* alasan sebuah tanggal tidak dihitung cuti (null = hari kerja) */
  const bukanKerja = useMemo(() => {
    const jk: Record<string, unknown> = settings.jadwalKerja ?? {};
    return (key: string): string | null => {
      if (kalender) return null;
      const d = new Date(key + 'T00:00:00');
      if (!jk[d.getDay() || 7]) return `libur mingguan (${NAMA_HARI[d.getDay()]})`;
      return libur[key] ?? null;
    };
  }, [settings.jadwalKerja, libur, kalender]);
  // jumlah hari / tanggal mulai / data libur berubah → tanggal selesai = tanggal yang mencakup N hari kerja
  useEffect(() => {
    if (kalender) return;
    if (jumlah <= 1) { setAkhir(mulai); return; }
    const d = new Date(mulai + 'T00:00:00');
    let n = bukanKerja(mulai) ? 0 : 1;
    for (let k = 0; n < jumlah && k < 120; k++) { d.setDate(d.getDate() + 1); if (!bukanKerja(keKunci(d))) n++; }
    setAkhir(keKunci(d));
  }, [jumlah, mulai, kalender, bukanKerja]);

  const { hari, terlewat } = useMemo(() => {
    if (!mulai || !akhir || akhir < mulai) return { hari: 0, terlewat: [] as string[] };
    let n = 0; const l: string[] = [];
    for (const d = new Date(mulai + 'T00:00:00'), b = new Date(akhir + 'T00:00:00'); d <= b; d.setDate(d.getDate() + 1)) {
      const key = keKunci(d), ket = bukanKerja(key);
      if (!ket) n++; else if (libur[key]) l.push(`${tglPendek(key)}: ${ket}`);
    }
    return { hari: n, terlewat: l };
  }, [mulai, akhir, bukanKerja, libur]);
  const hariLibur = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].filter((_, d) => d > 0 && !(settings.jadwalKerja ?? {})[d]).join(' & ') || 'tanpa hari libur mingguan';
  const sisa = (me?.sisa ?? 0) - pending;
  const liburMulai = !kalender && jumlah === 1 ? bukanKerja(mulai) : null;

  const ajukan = async () => {
    if (hari <= 0) { toast(liburMulai ? `${tglPendek(mulai)} adalah hari libur (${liburMulai}), tidak perlu mengajukan cuti.` : 'Pilih tanggal yang jatuh pada hari kerja', true); return; }
    setKirim(true);
    try {
      const r = await api<{ pesan: string }>('cuti_ajukan', { jenis, mulai, selesai: akhir, alasan: alasan.trim(), buktiLink: buktiLink.trim(), buktiFile: await dataBukti(buktiFile) });
      tutupSheet(); toast(r.pesan); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (
    <>
      <h3>Ajukan Cuti</h3>
      <label>Jenis</label>
      <select value={jenis} onChange={(e) => setJenis(e.target.value)}>{opsi.map((j) => <option key={j}>{j}</option>)}</select>
      {kalender ? (
        <div className="row">
          <div><label>Tanggal mulai</label><input type="date" value={mulai} onChange={(e) => { setMulai(e.target.value); if (akhir < e.target.value) setAkhir(e.target.value); }} /></div>
          <div><label>Tanggal selesai</label><input type="date" value={akhir} min={mulai} onChange={(e) => setAkhir(e.target.value)} /></div>
        </div>
      ) : (<>
        <label>Berapa hari?</label>
        <select value={jumlah} onChange={(e) => setJumlah(+e.target.value)}>
          {Array.from({ length: 12 }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{n} hari</option>)}
        </select>
        {jumlah === 1
          ? <><label>Tanggal cuti</label><input type="date" value={mulai} onChange={(e) => e.target.value && setMulai(e.target.value)} /></>
          : <div className="row">
            <div><label>Tanggal mulai</label><input type="date" value={mulai} onChange={(e) => e.target.value && setMulai(e.target.value)} /></div>
            <div><label>Tanggal selesai</label><input type="date" value={akhir} min={mulai} onChange={(e) => e.target.value && setAkhir(e.target.value)} /></div>
          </div>}
      </>)}
      {liburMulai
        ? <div className="note" style={{ marginTop: 10, borderColor: 'var(--warning)' }}><b>{tglPendek(mulai)}</b> adalah hari libur ({liburMulai}). Tidak perlu mengajukan cuti, pilih tanggal lain.</div>
        : <div className="note" style={{ marginTop: 10 }}>
          <b>{hari} hari</b> {kalender ? '(hari kalender)' : `(hari kerja; ${hariLibur}${settings.liburNasionalAktif ? ' & tanggal merah' : ''} tidak dihitung)`}
          {!kalender && jumlah > 1 && <><br />{tglPendek(mulai)} – {tglPendek(akhir)}</>}
          {!kalender && jumlah > 1 && hari > 0 && hari !== jumlah && <><br /><span style={{ color: 'var(--warning)' }}>Rentang ini berisi {hari} hari kerja, bukan {jumlah} hari.</span></>}
          {terlewat.length > 0 && <><br /><span className="tiny muted">Tidak dihitung: {terlewat.join(' · ')}</span></>}
          {jenis === 'Cuti Tahunan'
            ? <><br />Memotong saldo cuti tahunan. Sisa tersedia: <b>{sisa} hari</b>{hari > sisa && <><br /><span style={{ color: 'var(--danger)' }}>Melebihi sisa cuti</span></>}</>
            : <><br />Tidak memotong saldo cuti tahunan.</>}
        </div>}
      <label>Alasan / keterangan <span className="tiny muted">(opsional)</span></label>
      <textarea maxLength={1000} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="Boleh dikosongkan" />
      <InputBuktiPengajuan link={buktiLink} setLink={setBuktiLink} file={buktiFile} setFile={setBuktiFile} />
      <div className="row">
        <button className="btn ghost sm" onClick={tutupSheet}>Batal</button>
        <button className="btn sm" disabled={kirim || hari <= 0} onClick={ajukan}>Kirim Pengajuan</button>
      </div>
    </>
  );
}

/* ---------- lembur ---------- */
export function FormLembur({ selesai }: { selesai: Selesai }) {
  const { me, tutupSheet, toast, galat, settings } = useAplikasi();
  const [tgl, setTgl] = useState(todayStr());
  const [a, setA] = useState('17:00');
  const [b, setB] = useState('20:00');
  const [alasan, setAlasan] = useState(''), [jenisLama, setJenisLama] = useState('biasa');
  // alur HRD (lembur mulai 27 Nov 2026): pilih hari → Senin–Sabtu: lokasi; Minggu: lembur biasa / event online → lokasi
  const [event, setEvent] = useState(false), [lokasi, setLokasi] = useState<'' | 'kantor' | 'rumah'>('');
  const [buktiLink, setBuktiLink] = useState(''), [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [kirim, setKirim] = useState(false);
  const baru = !!tgl && aturanBaru(tgl), minggu = !!tgl && hariKe(tgl) === 7, driver = !!me?.lemburTanpaBatas;
  const bolehEvent = baru && minggu && !driver;
  const jenisLembur = !baru ? jenisLama : bolehEvent && event ? (lokasi === 'rumah' ? 'event_rumah' : 'event_onsite') : 'biasa';
  const menit = useMemo(() => { if (!/^\d\d:\d\d$/.test(a) || !/^\d\d:\d\d$/.test(b)) return 0; const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number);
    let d = h2 * 60 + m2 - (h1 * 60 + m1); if (d <= 0) d += 1440; return d; }, [a, b]);
  const tarif: TarifLembur = { ...TARIF_LEMBUR_BAWAAN, ...(settings.lemburTarif ?? {}) };
  const perkiraan = tgl && menit ? hitungUpahLembur(menit, tgl, jenisLembur, tarif, driver) : null;
  const ajukan = async () => {
    if (baru && !lokasi) { toast('Pilih lokasi lembur: rumah atau kantor', true); return; }
    setKirim(true);
    try {
      const r = await api<{ pesan: string }>('pengajuan_ajukan', { jenis: 'lembur', tanggal: tgl, jamMulai: a, jamSelesai: b, jenisLembur, lokasi, alasan: alasan.trim(), buktiLink: buktiLink.trim(), buktiFile: await dataBukti(buktiFile) });
      tutupSheet(); toast(r.pesan); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  const pilih = <T extends string | boolean>(nilai: T, kini: T, ubah: (v: T) => void, ikon: string, teks: string) =>
    <button type="button" className={kini === nilai ? 'on' : ''} onClick={() => ubah(nilai)}><Ikon n={ikon} />{teks}</button>;
  return (
    <>
      <h3>Ajukan Lembur</h3>
      <label>Tanggal lembur</label><input type="date" value={tgl} onChange={(e) => { if (e.target.value) { setTgl(e.target.value); setEvent(false); } }} />
      <div className="tiny muted" style={{ marginTop: 4 }}>{tgl ? `${['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][hariKe(tgl) % 7]} · ` : ''}Bisa diajukan sampai 90 hari setelah tanggal lembur.</div>
      {baru ? (<>
        {bolehEvent && <><label>Jenis lembur hari Minggu</label>
          <div className="seg">{pilih(false, event, setEvent, 'clock', 'Lembur biasa')}{pilih(true, event, setEvent, 'video', 'Event online')}</div></>}
        <label>Lokasi lembur</label>
        <div className="seg">{pilih<'' | 'kantor' | 'rumah'>('kantor', lokasi, setLokasi, 'building-2', 'Kantor')}{pilih<'' | 'kantor' | 'rumah'>('rumah', lokasi, setLokasi, 'house', 'Rumah')}</div>
      </>) : (<>
        <label>Jenis lembur</label>
        <select value={jenisLama} onChange={(e) => setJenisLama(e.target.value)}>
          <option value="biasa">Lembur biasa</option>
          <option value="event_onsite">Event online (hari Minggu) — di lokasi / on site</option>
          <option value="event_rumah">Event online (hari Minggu) — dari rumah</option></select>
      </>)}
      <div className="row">
        <div><label>Jam mulai</label><input type="time" value={a} onChange={(e) => setA(e.target.value)} /></div>
        <div><label>Jam selesai</label><input type="time" value={b} onChange={(e) => setB(e.target.value)} /></div>
      </div>
      {perkiraan && <div className="note" style={{ marginTop: 10 }}>
        <b>{LABEL_GOLONGAN[perkiraan.golongan]}</b>{lokasi && baru && perkiraan.golongan !== 'event_onsite' && perkiraan.golongan !== 'event_rumah' ? ` · ${LABEL_LOKASI[lokasi]}` : ''}<br />
        {perkiraan.golongan === 'biasa' ? `${rupiah(tarif.lembur_jam_pertama)} jam pertama + ${rupiah(tarif.lembur_jam_berikut)} per jam berikutnya`
          : `${rupiah(perkiraan.golongan === 'minggu' ? tarif.lembur_minggu : perkiraan.golongan === 'event_onsite' ? tarif.lembur_event_onsite : tarif.lembur_event_rumah)} per jam`}
        {' · '}{perkiraan.maksJam === null ? 'tanpa batas jam' : `maks ${perkiraan.maksJam} jam`}<br />
        Perkiraan upah {jamKerjaTeks(menit)}: <b>{rupiah(perkiraan.nominal)}</b>{perkiraan.dibatasi && <span className="tiny" style={{ color: 'var(--warning)' }}> (dibayar {perkiraan.maksJam} jam)</span>}
      </div>}
      {!driver && <div className="tiny muted" style={{ marginTop: 4 }}>Maksimal {settings.lemburMaksJam || 8} jam per pengajuan.</div>}
      <label>Alasan</label>
      <textarea maxLength={1000} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. input nilai OSN" />
      <InputBuktiPengajuan link={buktiLink} setLink={setBuktiLink} file={buktiFile} setFile={setBuktiFile} />
      <button className="btn" disabled={kirim} onClick={ajukan}><Ikon n="send" />Kirim ke Atasan</button>
      <button className="btn ghost" onClick={tutupSheet}>Batal</button>
    </>
  );
}

/* ---------- lupa clock in / lupa clock out / izin terlambat ---------- */
const KOREKSI: Record<string, { judul: string; label: string; ket: string; contoh: string }> = {
  lupa_in: { judul: 'Lupa Clock In', label: 'Jam masuk sebenarnya', ket: 'Setelah disetujui atasan, jam masuk ini tercatat di absensi Anda (keterlambatan dihitung dari jam ini).', contoh: 'mis. sudah tiba 08:20 tapi lupa menekan Clock In' },
  lupa_out: { judul: 'Lupa Clock Out', label: 'Jam pulang sebenarnya', ket: 'Setelah disetujui atasan, jam pulang ini tercatat dan total jam kerja dihitung ulang.', contoh: 'mis. pulang 17:05, lupa menekan Clock Out' },
  pulang_awal: { judul: 'Izin Pulang Lebih Awal', label: 'Jam pulang', ket: 'Bila disetujui atasan, jam clock out Anda otomatis menjadi jam ini dan tidak dihitung setengah hari tanpa izin.', contoh: 'mis. menjemput anak yang sakit dari sekolah' },
  izin_telat: { judul: 'Izin Terlambat', label: 'Perkiraan jam tiba', ket: 'Bila disetujui, keterlambatan pada tanggal itu tidak dihitung pelanggaran (menit terlambat tetap tercatat).', contoh: 'mis. mengantar anak ke rumah sakit pagi hari' },
};
export function FormKoreksiAbsen({ jenis, selesai }: { jenis: 'lupa_in' | 'lupa_out' | 'izin_telat' | 'pulang_awal'; selesai: Selesai }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const k = KOREKSI[jenis];
  const [tgl, setTgl] = useState(todayStr());
  const [jam, setJam] = useState(jenis === 'lupa_out' ? '17:00' : jenis === 'lupa_in' ? '08:30' : jenis === 'pulang_awal' ? '15:00' : '09:30');
  const [alasan, setAlasan] = useState('');
  const [buktiLink, setBuktiLink] = useState(''), [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [kirim, setKirim] = useState(false);
  const wajib = jenis !== 'lupa_out';   // lupa clock out: alasan opsional
  const ajukan = async () => {
    if (wajib && !alasan.trim()) { toast('Alasan wajib diisi', true); return; }
    setKirim(true);
    try {
      const r = await api<{ pesan: string }>('pengajuan_ajukan', { jenis, tanggal: tgl, jam, alasan: alasan.trim(), buktiLink: buktiLink.trim(), buktiFile: await dataBukti(buktiFile) });
      tutupSheet(); toast(r.pesan); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (
    <>
      <h3>{k.judul}</h3>
      <div className="row">
        <div><label>Tanggal</label><input type="date" value={tgl} max={jenis === 'izin_telat' ? undefined : todayStr()} onChange={(e) => setTgl(e.target.value)} /></div>
        <div><label>{k.label}</label><input type="time" value={jam} onChange={(e) => setJam(e.target.value)} /></div>
      </div>
      <div className="tiny muted" style={{ marginTop: 6 }}>{k.ket}</div>
      <label>Alasan {wajib ? <span className="tiny" style={{ color: 'var(--danger)' }}>(wajib)</span> : <span className="tiny muted">(opsional)</span>}</label>
      <textarea maxLength={1000} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder={wajib ? k.contoh : 'Boleh dikosongkan'} />
      <InputBuktiPengajuan link={buktiLink} setLink={setBuktiLink} file={buktiFile} setFile={setBuktiFile} />
      <button className="btn" disabled={kirim} onClick={ajukan}><Ikon n="send" />Kirim ke Atasan</button>
      <button className="btn ghost" onClick={tutupSheet}>Batal</button>
    </>
  );
}

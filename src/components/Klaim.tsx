'use client';
/* Pengajuan Refund & Cashback (HRIS): karyawan mengajukan langsung ke Finance (diproses di FINS); status & bukti transfer dipantau di sini.
   Satu komponen untuk dua jenis; tampilan & alur mengikuti menu Pengajuan Dana. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAplikasi } from './Aplikasi';
import { Ikon } from './Ikon';
import { api } from '@/lib/klien/api';
import { rupiah, tglPendek, waktuAjukan } from '@/lib/klien/format';
import { cekLampiran, siapkanLampiran } from '@/lib/klien/berkas';

type Jenis = 'refund' | 'cashback';
type Data = Record<string, any>;
type Rek = { nama: string; rekening: string; atasNama: string };
const JUDUL: Record<Jenis, { menu: string; ikon: string; penerima: string; ket: string }> = {
  refund: { menu: 'Pengajuan Refund', ikon: 'undo-2', penerima: 'Pemohon refund',
    ket: 'Ajukan pengembalian dana peserta / pemohon. Pengajuan langsung diproses Finance; bukti transfer muncul di sini saat selesai.' },
  cashback: { menu: 'Pengajuan Cashback', ikon: 'banknote', penerima: 'Penerima cashback',
    ket: 'Ajukan cashback untuk sekolah / guru pendamping (jumlah peserta × potongan). Pengajuan langsung diproses Finance; bukti transfer / serah terima muncul di sini.' },
};
const WARNA: Record<string, string> = { draf: 'b-gray', dikirim: 'b-blue', verifikasi: 'b-blue', revisi: 'b-purple', direktur: 'b-amber', pencairan: 'b-blue', selesai: 'b-green', ditolak: 'b-red', batal: 'b-gray' };
const LANGKAH: [string, string[]][] = [['Diajukan', ['dikirim']], ['Verifikasi', ['verifikasi', 'revisi', 'direktur']], ['Transfer', ['pencairan']], ['Selesai', ['selesai']]];
const angka = (t: unknown) => Number(String(t ?? '').replace(/[^\d]/g, '')) || 0;

function BilahTutup({ judul }: { judul: string }) {
  const { tutupSheet } = useAplikasi();
  return <div className="dn-bar"><b>{judul}</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet} aria-label="Tutup"><Ikon n="x" />Tutup</button></div>;
}

export function HalamanKlaim({ jenis }: { jenis: Jenis }) {
  const { galat, bukaSheet, muatInbox } = useAplikasi();
  const J = JUDUL[jenis];
  const [tab, setTab] = useState<'saya' | 'semua'>('saya');
  const [d, setD] = useState<Data | null>(null);
  const muat = useCallback(() => { api<Data>('klaim_saya', { jenis, semua: tab === 'semua' ? 1 : 0 }, true).then(setD).catch(galat); }, [jenis, tab, galat]);
  useEffect(() => { setD(null); muat(); }, [muat]);
  const segar = useCallback(() => { muat(); muatInbox(); }, [muat, muatInbox]);
  const buka = useCallback((id: number) => bukaSheet(<DetailKlaim jenis={jenis} id={id} segarkan={segar} />, { besar: true, saatTutup: segar }), [bukaSheet, segar, jenis]);
  const baru = () => d && bukaSheet(<FormKlaim jenis={jenis} data={d} lama={null} selesai={segar} />, { besar: true });
  const sudahUrl = useRef(false);
  useEffect(() => { if (sudahUrl.current) return; sudahUrl.current = true; const id = Number(new URLSearchParams(window.location.search).get('id')); if (id) buka(id); }, [buka]);
  return (<>
    <div className="card dn-kepala"><div><h3 style={{ margin: 0 }}><Ikon n={J.ikon} />{J.menu}</h3><div className="tiny muted">{J.ket}</div></div>
      <button className="btn auto" onClick={baru} disabled={!d}><Ikon n="plus" />Ajukan {jenis === 'refund' ? 'Refund' : 'Cashback'}</button></div>
    {d?.bisaSemua && <div className="seg" style={{ marginBottom: 12, maxWidth: 420 }}>
      <button className={tab === 'saya' ? 'on' : ''} onClick={() => setTab('saya')}><Ikon n="user" />Pengajuan saya</button>
      <button className={tab === 'semua' ? 'on' : ''} onClick={() => setTab('semua')}><Ikon n="users" />Semua pengajuan</button></div>}
    {d && !d.finsAktif && <div className="warn" style={{ marginBottom: 12 }}>Sistem keuangan (FINS) belum terhubung, jadi pengajuan belum bisa dikirim. Draf tetap bisa disimpan.</div>}
    {!d ? <div className="card"><div className="skel" style={{ height: 160 }} /></div> : !d.item.length
      ? <div className="card"><div className="empty"><Ikon n={J.ikon} />Belum ada pengajuan.{tab === 'saya' && <div style={{ marginTop: 10 }}><button className="btn sm auto" onClick={baru}><Ikon n="plus" />Ajukan</button></div>}</div></div>
      : <div className="dn-daftar">{d.item.map((p: Data) => (
        <button key={p.id} type="button" className="card dn-kartu" onClick={() => buka(p.id)}>
          <div className="dn-kartu-atas"><b>{p.penerima || '(tanpa nama)'}</b><span className={'badge ' + (WARNA[p.status] ?? '')}>{p.statusLabel}</span></div>
          <div className="dn-total">{rupiah(p.nominal)}</div>
          <div className="tiny muted">{[tab === 'semua' && p.pengaju, p.kompetisi, jenis === 'cashback' && p.sekolah, p.nomor, p.diajukan && waktuAjukan(p.diajukan)].filter(Boolean).join(' · ')}</div>
          {p.cairNominal != null && p.status === 'selesai' && <div className="tiny hijau">{p.metode === 'tunai' ? 'Diserahkan' : 'Ditransfer'} {rupiah(p.cairNominal)} · {tglPendek(p.cairTanggal)}</div>}
          {p.catatan && ['revisi', 'ditolak'].includes(p.status) && <div className="tiny dn-catatan">“{p.catatan}”</div>}
        </button>))}</div>}
  </>);
}

/* ---------------- pilihan kompetisi (dari Data Kompetisi FINS, urut pelaksanaan terbaru, bisa dicari) ---------------- */
type Kompetisi = { nama: string; jenis: string; tanggal: string };
function PilihKompetisi({ nilai, ubah, pilihan: awal, dariFins }: { nilai: string; ubah: (k: string) => void; pilihan: Kompetisi[]; dariFins: boolean }) {
  const { toast, galat } = useAplikasi();
  const [buka, setBuka] = useState(false), [cari, setCari] = useState(''), kotak = useRef<HTMLDivElement>(null);
  const [pilihan, setPilihan] = useState<Kompetisi[]>(awal);
  // kompetisi yang belum ada bisa ditambah karyawan sendiri (tersimpan di Data Kompetisi FINS)
  const [tambah, setTambah] = useState<null | { nama: string; jenis: string; tanggal: string }>(null), [kirim, setKirim] = useState(false);
  useEffect(() => { setPilihan(awal); }, [awal]);
  useEffect(() => {
    if (!buka) return;
    const tutup = (e: MouseEvent) => { if (kotak.current && !kotak.current.contains(e.target as Node)) { setBuka(false); setTambah(null); } };
    document.addEventListener('mousedown', tutup);
    return () => document.removeEventListener('mousedown', tutup);
  }, [buka]);
  // FINS belum terhubung & belum ada riwayat: tetap bisa diketik
  if (!dariFins && !pilihan.length) return <input value={nilai} onChange={(e) => ubah(e.target.value)} placeholder="mis. MSO 2026, Taput SO, OST 2026" />;
  const kata = cari.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const daftar = [...(nilai && !pilihan.some((k) => k.nama === nilai) ? [{ nama: nilai, jenis: '', tanggal: '' }] : []), ...pilihan]
    .filter((k) => kata.every((w) => k.nama.toLowerCase().includes(w)));
  const pilih = (k: string) => { ubah(k); setBuka(false); setCari(''); setTambah(null); };
  const ket = (k: Kompetisi) => [k.jenis === 'online' ? 'Online' : k.jenis === 'offline' ? 'Offline' : '', k.tanggal ? tglPendek(k.tanggal) : ''].filter(Boolean).join(' · ');
  const simpanBaru = async () => {
    if (!tambah) return;
    setKirim(true);
    try {
      const r = await api<{ kompetisi: string; kompetisiPilihan: Kompetisi[]; pesan: string }>('klaim_kompetisi_tambah', tambah);
      setPilihan(r.kompetisiPilihan); toast(r.pesan); pilih(r.kompetisi);
    } catch (e) { galat(e); } finally { setKirim(false); }
  };
  return (
    <div className="pk" ref={kotak}>
      <button type="button" className={'pk-tombol' + (nilai ? '' : ' kosong')} onClick={() => { setBuka(!buka); setTambah(null); }} aria-haspopup="listbox" aria-expanded={buka}>
        <Ikon n="trophy" /><span>{nilai || 'Pilih kompetisi…'}</span><Ikon n="chevron-down" /></button>
      {buka && <div className="pk-panel">
        {tambah ? (
          <div className="pk-tambah">
            <b>Tambah kompetisi baru</b>
            <label>Nama kompetisi</label><input autoFocus value={tambah.nama} maxLength={160} onChange={(e) => setTambah({ ...tambah, nama: e.target.value })} placeholder="mis. Tapteng Science Olympiad 2026" />
            <label>Jenis</label>
            <div className="seg">
              <button type="button" className={tambah.jenis === 'offline' ? 'on' : ''} onClick={() => setTambah({ ...tambah, jenis: 'offline' })}><Ikon n="building-2" />Offline</button>
              <button type="button" className={tambah.jenis === 'online' ? 'on' : ''} onClick={() => setTambah({ ...tambah, jenis: 'online' })}><Ikon n="monitor" />Online</button></div>
            <label>Tanggal pelaksanaan</label><input type="date" value={tambah.tanggal} onChange={(e) => setTambah({ ...tambah, tanggal: e.target.value })} />
            <div className="pk-tambah-aksi">
              <button type="button" className="btn ghost sm" onClick={() => setTambah(null)}>Kembali</button>
              <button type="button" className="btn sm" disabled={kirim || tambah.nama.trim().length < 3 || !tambah.jenis || !tambah.tanggal} onClick={simpanBaru}>
                <Ikon n="plus" />{kirim ? 'Menyimpan…' : 'Tambahkan'}</button></div>
          </div>
        ) : (<>
          <div className="pk-cari"><Ikon n="search" /><input autoFocus value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kompetisi…"
            onKeyDown={(e) => { if (e.key === 'Escape') setBuka(false); if (e.key === 'Enter' && daftar[0]) { e.preventDefault(); pilih(daftar[0].nama); } }} /></div>
          <ul role="listbox">
            {daftar.map((k) => <li key={k.nama} role="option" aria-selected={k.nama === nilai} className={k.nama === nilai ? 'on' : ''} onClick={() => pilih(k.nama)}>
              <b>{k.nama}</b>{ket(k) && <small>{ket(k)}</small>}{k.nama === nilai && <Ikon n="check" />}</li>)}
            {!daftar.length && <li className="pk-kosong">{pilihan.length ? `Kompetisi "${cari}" belum ada.` : 'Belum ada data kompetisi.'}</li>}
          </ul>
          {dariFins && <button type="button" className="pk-baru" onClick={() => setTambah({ nama: cari.trim(), jenis: '', tanggal: '' })}>
            <Ikon n="plus" />{cari.trim() && !daftar.some((k) => k.nama.toLowerCase() === cari.trim().toLowerCase()) ? `Tambah kompetisi "${cari.trim()}"` : 'Tambah kompetisi baru'}</button>}
        </>)}
      </div>}
    </div>
  );
}

/* ---------------- form ---------------- */
function FormKlaim({ jenis, data, lama, selesai }: { jenis: Jenis; data: Data; lama: Data | null; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const cb = jenis === 'cashback';
  const [v, setV] = useState({
    penerimaNama: lama?.penerima ?? '', penerimaHp: lama?.penerimaHp ?? '', kompetisi: lama?.kompetisi ?? '', alasan: lama?.alasan ?? '',
    sekolah: lama?.sekolah ?? '', provinsi: lama?.provinsi ?? '', kota: lama?.kota ?? '', jumlahPeserta: lama?.jumlahPeserta ? String(lama.jumlahPeserta) : '',
    potongan: lama?.potongan ? String(lama.potongan) : '', nominal: lama?.nominal ? String(lama.nominal) : '', metode: lama?.metode ?? 'transfer',
    bankNama: lama?.bank.nama ?? '', bankRekening: lama?.bank.rekening ?? '', bankAtasNama: lama?.bank.atasNama ?? '',
  });
  const [acc, setAcc] = useState<File[]>([]), [bukti, setBukti] = useState<File[]>([]), [hapus, setHapus] = useState<number[]>([]), [kirim, setKirim] = useState(false), [unggah, setUnggah] = useState('');
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const total = cb && angka(v.jumlahPeserta) && angka(v.potongan) ? angka(v.jumlahPeserta) * angka(v.potongan) : angka(v.nominal);
  const lampLama = (j: string) => (lama?.lampiran ?? []).filter((x: Data) => x.jenis === j && !hapus.includes(x.id));
  const pilih = (fs: FileList | null, setter: (f: (x: File[]) => File[]) => void) => {
    // foto kamera besar tetap diterima (dikecilkan otomatis saat dikirim); PDF maks. 5 MB
    const ok = [...(fs ?? [])].filter((f) => { const g = cekLampiran(f); if (g) { toast(g, true); return false; } return true; });
    setter((x) => [...x, ...ok].slice(0, 5));
  };
  // cek isian wajib di HP dulu, supaya pesan muncul seketika (tidak menunggu foto terunggah)
  const kurang = (): string => {
    if (!v.kompetisi.trim()) return 'Pilih kompetisi';
    if (cb && v.sekolah.trim().length < 2) return 'Isi nama sekolah';
    if (v.penerimaNama.trim().length < 2) return cb ? 'Isi nama penerima cashback' : 'Isi nama pemohon refund';
    if (v.penerimaHp.replace(/[^\d]/g, '').length < 8) return cb ? 'Isi nomor HP penerima (min. 8 angka)' : 'Isi nomor WA pemohon (min. 8 angka)';
    if (!cb && v.alasan.trim().length < 5) return 'Tuliskan alasan refund (minimal 5 huruf)';
    if (total <= 0) return cb ? 'Isi jumlah peserta & potongan per peserta (atau total cashback)' : 'Isi nominal refund';
    if (v.metode === 'transfer' && (!v.bankNama.trim() || v.bankRekening.replace(/[^\d]/g, '').length < 5 || v.bankAtasNama.trim().length < 2)) return 'Lengkapi nama bank, nomor rekening, dan nama pemilik rekening';
    if (!bukti.length && !lampLama('bukti').length) return cb ? 'Lampirkan bukti pendukung' : 'Lampirkan bukti foto pengajuan refund (foto chat WA)';
    return '';
  };
  const simpan = async (aksi: 'draf' | 'kirim') => {
    const k = aksi === 'kirim' ? kurang() : '';
    if (k) { toast(k, true); return; }
    setKirim(true);
    try {
      const lampiranBaru = [...await Promise.all(acc.map(async (f) => ({ jenis: 'acc', ...await siapkanLampiran(f) }))),
        ...await Promise.all(bukti.map(async (f) => ({ jenis: 'bukti', ...await siapkanLampiran(f) })))];
      const mb = lampiranBaru.reduce((t, l) => t + l.data.length, 0) / 1048576;
      setUnggah(mb >= 0.3 ? `lampiran ${mb.toFixed(1).replace('.', ',')} MB` : '');
      const r = await api<{ pesan: string }>('klaim_simpan', { jenis, id: lama?.id ?? 0, aksi, ...v, nominal: total, lampiranBaru, hapusLampiran: hapus });
      toast(r.pesan); tutupSheet(); selesai();
    } catch (e) { galat(e); setKirim(false); setUnggah(''); }
  };
  const rekPilihan: Rek[] = (data.rekeningLain ?? []).filter((r: Rek) => r.rekening);
  const Unggah = ({ label, ket, files, setFiles, jenisLamp }: { label: string; ket: string; files: File[]; setFiles: (f: (x: File[]) => File[]) => void; jenisLamp: string }) => (<>
    <label>{label} <span className="tiny muted">({ket})</span></label>
    <label className="dn-unggah"><Ikon n="upload" /><span>Pilih berkas</span><input type="file" multiple hidden accept="image/*,application/pdf" onChange={(e) => { pilih(e.target.files, setFiles); e.target.value = ''; }} /></label>
    <div className="dn-berkas">
      {lampLama(jenisLamp).map((l: Data) => <span key={l.id}><Ikon n="file-text" />{l.nama}<button type="button" onClick={() => setHapus((x) => [...x, l.id])} aria-label="Hapus"><Ikon n="x" /></button></span>)}
      {files.map((f, n) => <span key={n} className="baru"><Ikon n="file-text" />{f.name}<button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== n))} aria-label="Hapus"><Ikon n="x" /></button></span>)}
    </div></>);
  return (<>
    <BilahTutup judul={(lama ? 'Ubah ' : 'Ajukan ') + (cb ? 'Cashback' : 'Refund')} />
    {lama?.status === 'revisi' && lama.catatan && <div className="warn">Catatan Finance: {lama.catatan}</div>}
    <div className="dn-rekening">
      <label>Kompetisi *</label>
      <PilihKompetisi nilai={v.kompetisi} ubah={(k) => setV((x) => ({ ...x, kompetisi: k }))} pilihan={data.kompetisiPilihan ?? []} dariFins={!!data.kompetisiDariFins} />
      {cb ? (<>
        <label>Nama sekolah *</label><input value={v.sekolah} onChange={set('sekolah')} placeholder="mis. SMP Negeri 1 Raya" />
        <label>Provinsi</label><input value={v.provinsi} onChange={set('provinsi')} placeholder="mis. Sumatera Utara" />
        <label>Kabupaten / kota</label><input value={v.kota} onChange={set('kota')} placeholder="mis. Kota Medan" />
        <label>Nama penerima cashback (guru / PIC sekolah) *</label><input value={v.penerimaNama} onChange={set('penerimaNama')} />
        <label>Nomor HP penerima *</label><input inputMode="tel" value={v.penerimaHp} onChange={set('penerimaHp')} placeholder="mis. 0812xxxxxxx" />
        <label>Jumlah peserta</label><input inputMode="numeric" value={v.jumlahPeserta} onChange={(e) => setV({ ...v, jumlahPeserta: e.target.value.replace(/\D/g, '') })} placeholder="mis. 38" />
        <label>Potongan per peserta (Rp)</label><input inputMode="numeric" value={v.potongan ? angka(v.potongan).toLocaleString('id-ID') : ''} onChange={(e) => setV({ ...v, potongan: e.target.value })} placeholder="mis. 10.000" />
        {!(angka(v.jumlahPeserta) && angka(v.potongan)) && <><label>Total cashback (Rp) <span className="tiny muted">(isi bila bukan per peserta)</span></label>
          <input inputMode="numeric" value={v.nominal ? angka(v.nominal).toLocaleString('id-ID') : ''} onChange={(e) => setV({ ...v, nominal: e.target.value })} /></>}
        <div className="dn-jml" style={{ textAlign: 'left' }}>Total cashback <b>{rupiah(total)}</b>{angka(v.jumlahPeserta) && angka(v.potongan) ? <span className="tiny muted"> ({v.jumlahPeserta} × {rupiah(angka(v.potongan))})</span> : null}</div>
        <label>Diberikan melalui</label>
        <select value={v.metode} onChange={set('metode')}><option value="transfer">Transfer ke rekening</option><option value="tunai">Tunai di lokasi</option></select>
        <label>Keterangan <span className="tiny muted">(opsional)</span></label><textarea rows={2} value={v.alasan} onChange={set('alasan')} />
      </>) : (<>
        <label>Nama pemohon refund *</label><input value={v.penerimaNama} onChange={set('penerimaNama')} placeholder="nama orang tua / peserta yang meminta refund" />
        <label>Nomor WA pemohon *</label><input inputMode="tel" value={v.penerimaHp} onChange={set('penerimaHp')} placeholder="mis. 0812xxxxxxx" />
        <label>Alasan refund *</label><textarea rows={3} value={v.alasan} onChange={set('alasan')} placeholder="mis. peserta sakit sehingga tidak bisa mengikuti kompetisi" />
        <label>Nominal refund (Rp) *</label><input inputMode="numeric" value={v.nominal ? angka(v.nominal).toLocaleString('id-ID') : ''} onChange={(e) => setV({ ...v, nominal: e.target.value })} placeholder="mis. 150.000" />
      </>)}
      {v.metode === 'transfer' && (<>
        <label>Rekening tujuan *</label>
        {rekPilihan.length > 0 && <div className="dn-rek-pilih">{rekPilihan.map((r) => <button key={r.rekening} type="button" className={v.bankRekening === r.rekening ? 'on' : ''}
          onClick={() => setV({ ...v, bankNama: r.nama, bankRekening: r.rekening, bankAtasNama: r.atasNama })}>{r.nama} {r.rekening}<small>{r.atasNama}</small></button>)}</div>}
        <label>Nama bank</label><input value={v.bankNama} onChange={set('bankNama')} placeholder="mis. BRI, Mandiri, BCA, DANA" />
        <label>Nomor rekening</label><input inputMode="numeric" value={v.bankRekening} onChange={set('bankRekening')} />
        <label>Nama pemilik rekening</label><input value={v.bankAtasNama} onChange={set('bankAtasNama')} placeholder="sesuai buku tabungan" />
      </>)}
    </div>
    {!cb && <Unggah label="Surat ACC SPV / Manager divisi" ket="opsional · foto / PDF" files={acc} setFiles={setAcc} jenisLamp="acc" />}
    <Unggah label={cb ? 'Bukti pendukung *' : 'Bukti foto pengaju refund (foto chat WA) *'} ket={cb ? 'mis. rekap peserta, chat, surat sekolah — foto / PDF' : 'foto / PDF'} files={bukti} setFiles={setBukti} jenisLamp="bukti" />
    <div className="tiny muted" style={{ marginTop: 4 }}>Foto langsung dari kamera boleh; ukurannya dikecilkan otomatis. PDF maks. 5 MB.</div>
    <div className="note tiny" style={{ marginTop: 10 }}>Pengajuan langsung dikirim ke <b>Finance</b>. Setelah Finance {v.metode === 'tunai' ? 'mencatat penyerahan tunai' : 'mentransfer'}, buktinya muncul di halaman ini dan status menjadi <b>Selesai</b>.</div>
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn ghost" disabled={kirim} onClick={() => simpan('draf')}><Ikon n="check" />Simpan draf</button>
      <button className="btn" disabled={kirim || !data.finsAktif} onClick={() => simpan('kirim')}>{kirim ? <><span className="spin" /> {unggah ? `Mengunggah ${unggah}…` : 'Mengirim…'}</> : <><Ikon n="send" />Kirim ke Finance</>}</button>
    </div>
    <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={tutupSheet}>Tutup</button>
  </>);
}

/* ---------------- detail ---------------- */
function DetailKlaim({ jenis, id, segarkan }: { jenis: Jenis; id: number; segarkan: () => void }) {
  const { galat, toast, bukaSheet, tanya, tutupSheet } = useAplikasi();
  const [d, setD] = useState<Data | null>(null);
  const muat = useCallback(() => api<Data>('klaim_detail', { id }, true).then(setD).catch(galat), [id, galat]);
  useEffect(() => { muat(); }, [muat]);
  const judul = jenis === 'refund' ? 'Detail refund' : 'Detail cashback';
  if (!d) return <><BilahTutup judul={judul} /><div className="skel" style={{ height: 300 }} /></>;
  const selesai = () => { muat(); segarkan(); };
  const langkah = LANGKAH.findIndex(([, s]) => s.includes(d.status));
  const lamp = (j: string) => d.lampiran.filter((x: Data) => x.jenis === j);
  const ubah = async () => { const x = await api<Data>('klaim_saya', { jenis }, true); bukaSheet(<FormKlaim jenis={jenis} data={x} lama={d} selesai={segarkan} />, { besar: true }); };
  const batal = async () => {
    const a = await tanya('Alasan pembatalan (opsional)', '', { judul: 'Batalkan pengajuan' });
    if (a === null) return;
    api<{ pesan: string }>('klaim_batal', { id, alasan: a }).then((r) => { toast(r.pesan); selesai(); }).catch(galat);
  };
  const kv = (k: string, v: unknown) => (v || v === 0 ? <div className="kv"><span>{k}</span><b style={{ textAlign: 'right' }}>{String(v)}</b></div> : null);
  const Galeri = ({ l }: { l: Data[] }) => <div className="dn-lamp">{l.map((x) => <a key={x.id} href={x.url} target="_blank" rel="noreferrer">
    {x.mime.startsWith('image/') ? <img src={x.url} alt={x.nama} /> : <span className="ik-b"><Ikon n="file-text" /></span>}<span>{x.nama}</span></a>)}</div>;
  return (<div>
    <BilahTutup judul={judul} />
    <div className="dn-det-kepala"><div style={{ minWidth: 0 }}><div className="tiny muted">{d.nomor || 'Belum bernomor'}{d.diajukan && ' · ' + waktuAjukan(d.diajukan)}</div>
      <h3 style={{ margin: '2px 0' }}>{d.penerima}</h3><div className="tiny">{[d.kompetisi, d.sekolah, `diajukan ${d.pengaju}`].filter(Boolean).join(' · ')}</div></div>
      <div style={{ textAlign: 'right' }}><div className="dn-total">{rupiah(d.nominal)}</div><span className={'badge ' + (WARNA[d.status] ?? '')}>{d.statusLabel}</span></div></div>
    {!['draf', 'batal', 'ditolak'].includes(d.status) && <div className="dn-langkah" style={{ gridTemplateColumns: `repeat(${LANGKAH.length},1fr)` }}>{LANGKAH.map(([t], n) =>
      <div key={t} className={n < langkah || d.status === 'selesai' ? 'lewat' : n === langkah ? 'kini' : ''}><i />{t}</div>)}</div>}
    {d.catatan && ['revisi', 'ditolak'].includes(d.status) && <div className="warn" style={{ marginTop: 10 }}><b>Catatan Finance:</b> {d.catatan}</div>}
    {lamp('transfer').length > 0 && <div className="card dn-tf">
      <h3><Ikon n="badge-check" />{d.metode === 'tunai' ? 'Bukti penyerahan dari Finance' : 'Bukti transfer dari Finance'}</h3>
      {d.cairNominal != null && <div className="tiny muted">{d.metode === 'tunai' ? 'Diserahkan' : 'Ditransfer'} {rupiah(d.cairNominal)}{d.cairTanggal && ' · ' + tglPendek(d.cairTanggal)}{d.metode !== 'tunai' && ` ke ${d.bank.nama} ${d.bank.rekening}`}</div>}
      <div className="dn-tf-isi">{lamp('transfer').map((l: Data) => <a key={l.id} href={l.url} target="_blank" rel="noreferrer">
        {l.mime.startsWith('image/') ? <img src={l.url} alt={l.nama} /> : <span className="ik-b"><Ikon n="file-text" />{l.nama}</span>}</a>)}</div>
    </div>}
    <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
      {d.boleh.ubah && <button className="btn auto" onClick={ubah}><Ikon n="pencil" />{d.status === 'draf' ? 'Lanjutkan & kirim' : 'Perbaiki & kirim ulang'}</button>}
      {d.boleh.batal && <button className="btn ghost auto" onClick={batal}><Ikon n="x" />Batalkan</button>}
    </div>
    <div className="grid-2" style={{ marginTop: 12 }}>
      <div>
        <div className="card"><h3><Ikon n="file-text" />Rincian</h3>
          {kv('Kompetisi', d.kompetisi)}{jenis === 'refund' ? <>{kv('Pemohon refund', d.penerima)}{kv('No. WA pemohon', d.penerimaHp)}</>
            : <>{kv('Sekolah', d.sekolah)}{kv('Wilayah', [d.kota, d.provinsi].filter(Boolean).join(', '))}{kv('Penerima', d.penerima)}{kv('No. HP', d.penerimaHp)}
              {d.jumlahPeserta ? kv('Peserta × potongan', `${d.jumlahPeserta} × ${rupiah(d.potongan ?? 0)}`) : null}{kv('Diberikan melalui', d.metode === 'tunai' ? 'Tunai di lokasi' : 'Transfer')}</>}
          <div className="kv"><b>{jenis === 'refund' ? 'Nominal refund' : 'Total cashback'}</b><b>{rupiah(d.nominal)}</b></div>
          {d.alasan && <p style={{ whiteSpace: 'pre-line', marginBottom: 0 }}><span className="tiny muted">{jenis === 'refund' ? 'Alasan' : 'Keterangan'}:</span><br />{d.alasan}</p>}
        </div>
        {d.metode !== 'tunai' && <div className="card"><h3><Ikon n="landmark" />Rekening tujuan</h3>
          {kv('Bank', d.bank.nama || '—')}{kv('Nomor', d.bank.rekening || '—')}{kv('Atas nama', d.bank.atasNama || '—')}</div>}
      </div>
      <div>
        <div className="card"><h3><Ikon n="image" />Lampiran</h3>
          {lamp('acc').length > 0 && <><div className="tiny muted" style={{ margin: '4px 0' }}>Surat ACC SPV / Manager</div><Galeri l={lamp('acc')} /></>}
          {lamp('bukti').length > 0 && <><div className="tiny muted" style={{ margin: '4px 0' }}>{jenis === 'refund' ? 'Bukti pengajuan (chat WA)' : 'Bukti pendukung'}</div><Galeri l={lamp('bukti')} /></>}
          {!lamp('acc').length && !lamp('bukti').length && <div className="tiny muted">Tidak ada lampiran.</div>}</div>
        <div className="card"><h3><Ikon n="history" />Riwayat</h3>
          <ul className="dn-riwayat">{d.riwayat.map((r: Data) => <li key={r.id}><b>{r.label}</b>{r.catatan && <span>{r.catatan}</span>}<small>{r.oleh} · {String(r.waktu).slice(0, 16)}</small></li>)}</ul></div>
      </div>
    </div>
    <button type="button" className="btn ghost" style={{ marginTop: 4 }} onClick={tutupSheet}>Tutup</button>
  </div>);
}

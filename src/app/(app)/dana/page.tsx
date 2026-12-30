'use client';
/* Pengajuan Dana (HRIS): karyawan mengajukan langsung ke Finance (diproses di FINS); status, bukti transfer & LPJ dipantau di sini. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';
import { rupiah, tglIndo, tglPendek, waktuAjukan } from '@/lib/klien/format';
import { cekLampiran, siapkanLampiran } from '@/lib/klien/berkas';
import { buatGambarTabel, namaFileGambar } from '@/lib/klien/gambarTabel';
import { opsiGambarMakan, type DataMakan } from '@/lib/klien/makanSiang';

type Ringkas = { id: number; nomor: string; kebutuhan: string; divisi: string; total: number; status: string; statusLabel: string; pengaju: string; nik: string;
  cairNominal: number | null; cairTanggal: string | null; catatan: string; diajukan: string; untukSaya?: boolean };
type Rek = { nama: string; rekening: string; atasNama: string };
type DataSaya = { item: Ringkas[]; bisaMenyetujui: boolean; perluSetuju: number; finsAktif: boolean; profil: { divisi: string; bank: Rek }; rekeningLain: Rek[]; divisi: string[] };
type Baris = { item: string; qty: number; satuan: string; harga: number };
/* isian awal formulir (mis. dari Rekap Makan Siang) */
type Awal = { namaKebutuhan: string; keterangan: string; rincian: { item: string; qty: string; satuan: string; harga: string }[]; berkas: File[]; kunciHarga?: string; peringatan?: string };
const KUNCI_HARGA_MAKAN = 'hris:harga-makan-siang';
type Detail = Ringkas & { jabatan: string; keterangan: string; rincian: Baris[]; linkRincian: string; bank: Rek; atasan: { nama: string; waktu: string | null; catatan: string };
  perluLpj: boolean; lpj: { item: { item: string; nominal: number }[]; catatan: string } | null; lpjTotal: number | null; finsCatatan: string;
  lampiran: { id: number; jenis: string; nama: string; mime: string; ukuran: number; url: string }[];
  riwayat: { id: number; status: string; label: string; catatan: string; oleh: string; waktu: string }[];
  boleh: { ubah: boolean; batal: boolean; putus: boolean; lpj: boolean } };

const WARNA: Record<string, string> = { draf: 'b-gray', menunggu_atasan: 'b-amber', ditolak_atasan: 'b-red', dikirim: 'b-blue', verifikasi: 'b-blue', revisi: 'b-purple',
  direktur: 'b-amber', pencairan: 'b-blue', lpj: 'b-amber', lpj_review: 'b-blue', selesai: 'b-green', ditolak: 'b-red', batal: 'b-gray' };
const LANGKAH: [string, string[]][] = [['Diajukan', ['menunggu_atasan', 'dikirim']], ['Verifikasi', ['verifikasi', 'revisi', 'direktur']], ['Pencairan', ['pencairan']], ['LPJ', ['lpj', 'lpj_review']], ['Selesai', ['selesai']]];
/* bilah atas modal yang ikut menempel saat digulir: judul + tombol Tutup */
function BilahTutup({ judul }: { judul: string }) {
  const { tutupSheet } = useAplikasi();
  return <div className="dn-bar"><b>{judul}</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet} aria-label="Tutup"><Ikon n="x" />Tutup</button></div>;
}
const angka = (t: string) => Number(String(t).replace(/[^\d]/g, '')) || 0;

export default function Dana() {
  const { galat, bukaSheet, muatInbox } = useAplikasi();
  const [tab, setTab] = useState<'saya' | 'persetujuan'>('saya');
  const [d, setD] = useState<DataSaya | null>(null);
  const muat = useCallback(() => api<DataSaya>('dana_saya', {}, true).then(setD).catch(galat), [galat]);
  useEffect(() => { muat(); }, [muat]);
  const segar = useCallback(() => { muat(); muatInbox(); }, [muat, muatInbox]);
  const buka = useCallback((id: number) => bukaSheet(<DetailDana id={id} segarkan={segar} />, { besar: true, saatTutup: segar }), [bukaSheet, segar]);
  const baru = () => d && bukaSheet(<FormDana data={d} lama={null} selesai={segar} />, { besar: true });
  // parameter URL (?tab=, ?id=) dibaca sekali saat halaman dibuka
  const sudahUrl = useRef(false);
  useEffect(() => {
    if (sudahUrl.current) return;
    sudahUrl.current = true;
    const u = new URLSearchParams(window.location.search);
    if (u.get('tab') === 'persetujuan') setTab('persetujuan');
    const id = Number(u.get('id')); if (id) buka(id);
  }, [buka]);
  // dari Rekap Makan Siang: ?makan_siang=YYYY-MM-DD membuka formulir yang sudah terisi + gambar rekap sebagai lampiran
  const sudahMakan = useRef(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('makan_siang');
    if (!d || sudahMakan.current || !t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return;
    sudahMakan.current = true;
    window.history.replaceState(null, '', '/dana');
    (async () => {
      const m = await api<DataMakan>('makan_hari', { tanggal: t });
      const n = m.stat.dapat;
      if (!n) { galat(new Error('Tidak ada penerima makan siang pada ' + tglIndo(t))); return; }
      const o = opsiGambarMakan(m), blob = await buatGambarTabel(o);
      const berkas = new File([blob], namaFileGambar(o.namaFile), { type: 'image/jpeg' });
      const judul = `Makan siang karyawan ${tglIndo(t)}`;
      const sudah = d.item.find((x) => x.kebutuhan === judul && !['batal', 'ditolak', 'ditolak_atasan'].includes(x.status));
      const awal: Awal = {
        namaKebutuhan: judul, keterangan: `Makan siang ${n} karyawan pada ${tglIndo(t)}, sesuai Rekap Makan Siang HRIS (masuk kantor paling lambat pukul ${m.batas} dan tidak pulang lebih awal${m.stat.tambah ? `, termasuk ${m.stat.tambah} tambahan manual` : ''}). Daftar penerima terlampir.`,
        rincian: [{ item: 'Makan siang karyawan', qty: String(n), satuan: 'porsi', harga: localStorage.getItem(KUNCI_HARGA_MAKAN) ?? '' }],
        berkas: [berkas], kunciHarga: KUNCI_HARGA_MAKAN,
        peringatan: sudah ? `Makan siang tanggal ini sudah pernah diajukan (${sudah.nomor || 'draf'} · ${sudah.statusLabel}). Pastikan tidak mengajukan dua kali.` : undefined,
      };
      bukaSheet(<FormDana data={d} lama={null} awal={awal} selesai={segar} />, { besar: true });
    })().catch(galat);
  }, [d, bukaSheet, galat, segar]);
  return (<>
    <div className="card dn-kepala"><div><h3 style={{ margin: 0 }}><Ikon n="hand-coins" />Pengajuan Dana</h3>
      <div className="tiny muted">Ajukan dana kebutuhan divisi. Pengajuan langsung diproses Finance (verifikasi → transfer). Bukti transfer akan muncul di sini saat selesai.</div></div>
      <button className="btn auto" onClick={baru} disabled={!d}><Ikon n="plus" />Ajukan Dana</button></div>
    {d?.bisaMenyetujui && <div className="seg" style={{ marginBottom: 12 }}>
      <button className={tab === 'saya' ? 'on' : ''} onClick={() => setTab('saya')}><Ikon n="user" />Pengajuan saya</button>
      <button className={tab === 'persetujuan' ? 'on' : ''} onClick={() => setTab('persetujuan')}><Ikon n="users" />Semua pengajuan{d.perluSetuju > 0 && <span className="dn-n">{d.perluSetuju}</span>}</button></div>}
    {d && !d.finsAktif && <div className="warn" style={{ marginBottom: 12 }}>Sistem keuangan (FINS) belum terhubung, jadi pengajuan belum bisa dikirim. Draf tetap bisa disimpan.</div>}
    {tab === 'saya' ? (!d ? <div className="card"><div className="skel" style={{ height: 160 }} /></div> : !d.item.length
      ? <div className="card"><div className="empty"><Ikon n="hand-coins" />Belum ada pengajuan dana.<div style={{ marginTop: 10 }}><button className="btn sm auto" onClick={baru}><Ikon n="plus" />Ajukan Dana</button></div></div></div>
      : <div className="dn-daftar">{d.item.map((p) => <KartuDana key={p.id} p={p} buka={buka} />)}</div>)
      : <Persetujuan buka={buka} />}
  </>);
}

function KartuDana({ p, buka, tampilPengaju }: { p: Ringkas; buka: (id: number) => void; tampilPengaju?: boolean }) {
  return (<button type="button" className="card dn-kartu" onClick={() => buka(p.id)}>
    <div className="dn-kartu-atas"><b>{p.kebutuhan || '(tanpa judul)'}</b><span className={'badge ' + (WARNA[p.status] ?? '')}>{p.statusLabel}</span></div>
    <div className="dn-total">{rupiah(p.total)}</div>
    <div className="tiny muted">{[tampilPengaju && p.pengaju, p.divisi, p.nomor, p.diajukan && waktuAjukan(p.diajukan)].filter(Boolean).join(' · ')}</div>
    {p.cairNominal != null && <div className="tiny hijau">Dicairkan {rupiah(p.cairNominal)} · {tglPendek(p.cairTanggal)}</div>}
    {p.catatan && ['revisi', 'ditolak', 'ditolak_atasan', 'lpj'].includes(p.status) && <div className="tiny dn-catatan">“{p.catatan}”</div>}
  </button>);
}

function Persetujuan({ buka }: { buka: (id: number) => void }) {
  const { galat } = useAplikasi();
  const [riwayat, setRiwayat] = useState(true), [l, setL] = useState<Ringkas[] | null>(null);
  useEffect(() => {
    let aktif = true;
    setL(null); api<{ item: Ringkas[] }>('dana_tim', { riwayat: riwayat ? 1 : 0 }, true).then((x) => { if (aktif) setL(x.item); }).catch(galat);
    return () => { aktif = false; };
  }, [riwayat, galat]);
  return (<>
    <div className="seg" style={{ marginBottom: 12, maxWidth: 420 }}>
      <button className={riwayat ? 'on' : ''} onClick={() => setRiwayat(true)}>Semua pengajuan</button><button className={!riwayat ? 'on' : ''} onClick={() => setRiwayat(false)}>Menunggu atasan (lama)</button></div>
    {!l ? <div className="card"><div className="skel" style={{ height: 140 }} /></div> : !l.length ? <div className="card"><div className="empty"><Ikon n="badge-check" />{riwayat ? 'Belum ada riwayat.' : 'Tidak ada pengajuan yang menunggu persetujuan Anda.'}</div></div>
      : <div className="dn-daftar">{l.map((p) => <KartuDana key={p.id} p={p} buka={buka} tampilPengaju />)}</div>}
  </>);
}

/* ---------------- form ---------------- */
function FormDana({ data, lama, awal, selesai }: { data: DataSaya; lama: Detail | null; awal?: Awal; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [v, setV] = useState({ divisi: lama?.divisi ?? data.profil.divisi, namaKebutuhan: lama?.kebutuhan ?? awal?.namaKebutuhan ?? '', keterangan: lama?.keterangan ?? awal?.keterangan ?? '', linkRincian: lama?.linkRincian ?? '',
    bankNama: lama?.bank.nama ?? data.profil.bank.nama, bankRekening: lama?.bank.rekening ?? data.profil.bank.rekening, bankAtasNama: lama?.bank.atasNama ?? data.profil.bank.atasNama });
  const [rincian, setRincian] = useState<{ item: string; qty: string; satuan: string; harga: string }[]>(lama?.rincian.length
    ? lama.rincian.map((r) => ({ item: r.item, qty: String(r.qty), satuan: r.satuan, harga: String(r.harga) })) : awal?.rincian ?? [{ item: '', qty: '1', satuan: '', harga: '' }]);
  const [berkas, setBerkas] = useState<File[]>(awal?.berkas ?? []), [hapus, setHapus] = useState<number[]>([]), [kirim, setKirim] = useState(false);
  const total = rincian.reduce((a, r) => a + (Number(r.qty.replace(',', '.')) || 0) * angka(r.harga), 0);
  const lampLama = (lama?.lampiran ?? []).filter((x) => x.jenis === 'bukti' && !hapus.includes(x.id));
  const rekPilihan = [data.profil.bank, ...data.rekeningLain].filter((r, i, a) => r.rekening && a.findIndex((x) => x.rekening === r.rekening) === i);
  const ubahBaris = (n: number, k: 'item' | 'qty' | 'satuan' | 'harga', val: string) => setRincian((x) => x.map((r, j) => (j === n ? { ...r, [k]: val } : r)));
  const pilihBerkas = (fs: FileList | null) => {
    const ok = [...(fs ?? [])].filter((f) => { const g = cekLampiran(f); if (g) { toast(g, true); return false; } return true; });
    setBerkas((x) => [...x, ...ok].slice(0, 10));
  };
  // cek isian wajib di HP dulu, supaya pesan muncul seketika (tidak menunggu foto terunggah)
  const kurang = (): string => {
    if (!v.divisi) return 'Pilih divisi';
    if (v.namaKebutuhan.trim().length < 3) return 'Tulis nama kebutuhan (minimal 3 huruf)';
    if (v.keterangan.trim().length < 5) return 'Jelaskan kegunaan pengajuan dana (minimal 5 huruf)';
    const n = rincian.findIndex((r) => !r.item.trim() && (angka(r.harga) > 0 || r.satuan.trim()));
    if (n >= 0) return `Isi nama barang / jasa di Item ${n + 1}`;
    const isi = rincian.filter((r) => r.item.trim());
    if (!isi.length || total <= 0) return 'Isi rincian pengajuan (item, jumlah, harga)';
    const nol = rincian.findIndex((r) => r.item.trim() && (!(Number(r.qty.replace(',', '.')) > 0) || angka(r.harga) <= 0));
    if (nol >= 0) return `Jumlah dan harga satuan Item ${nol + 1} harus lebih dari 0`;
    if (v.linkRincian.trim() && !/^https?:\/\/\S+$/i.test(v.linkRincian.trim())) return 'Tautan rincian harus diawali https://';
    if (!v.bankNama.trim() || v.bankRekening.replace(/[^\d]/g, '').length < 5 || v.bankAtasNama.trim().length < 2) return 'Lengkapi bank, nomor rekening, dan nama pemilik rekening';
    if (!berkas.length && !lampLama.length) return 'Lampirkan bukti foto barang/jasa (foto, invoice, atau penawaran)';
    return '';
  };
  const simpan = async (aksi: 'draf' | 'kirim') => {
    const k = aksi === 'kirim' ? kurang() : '';
    if (k) { toast(k, true); return; }
    setKirim(true);
    try {
      const lampiranBaru = await Promise.all(berkas.map((f) => siapkanLampiran(f)));
      const r = await api<{ pesan: string }>('dana_simpan', { id: lama?.id ?? 0, aksi, ...v, lampiranBaru, hapusLampiran: hapus,
        rincian: rincian.map((x) => ({ item: x.item, qty: Number(x.qty.replace(',', '.')) || 0, satuan: x.satuan, harga: angka(x.harga) })) });
      if (awal?.kunciHarga && angka(rincian[0]?.harga ?? '') > 0) localStorage.setItem(awal.kunciHarga, String(angka(rincian[0].harga)));   // harga per porsi diingat untuk pengajuan berikutnya
      toast(r.pesan); tutupSheet(); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (<>
    <BilahTutup judul={lama ? 'Ubah Pengajuan Dana' : 'Ajukan Dana'} />
    {awal?.peringatan && <div className="warn">{awal.peringatan}</div>}
    {awal?.kunciHarga && !lama && <div className="note">Terisi otomatis dari <b>Rekap Makan Siang</b>: jumlah porsi dan gambar daftar penerima sudah terlampir. Isi <b>harga per porsi</b>, cek rekening, lalu klik <b>Kirim ke Finance</b>.</div>}
    {lama?.status === 'revisi' && lama.finsCatatan && <div className="warn">Catatan Finance: {lama.finsCatatan}</div>}
    {lama?.status === 'ditolak_atasan' && lama.atasan.catatan && <div className="warn">Catatan atasan: {lama.atasan.catatan}</div>}
    <div className="row"><div><label>Divisi *</label><select value={v.divisi} onChange={(e) => setV({ ...v, divisi: e.target.value })}><option value="">— pilih —</option>
      {[...new Set([v.divisi, ...data.divisi].filter(Boolean))].map((x) => <option key={x}>{x}</option>)}</select></div>
      <div style={{ flex: 2 }}><label>Nama kebutuhan *</label><input value={v.namaKebutuhan} onChange={(e) => setV({ ...v, namaKebutuhan: e.target.value })} maxLength={200} placeholder="mis. Konsumsi rapat koordinasi event JSO" /></div></div>
    <label>Keterangan kegunaan *</label><textarea rows={3} value={v.keterangan} onChange={(e) => setV({ ...v, keterangan: e.target.value })} maxLength={5000} placeholder="Singkat, padat & jelas: untuk apa, kapan dipakai, siapa yang memakai." />
    <label>Rincian pengajuan *</label>
    <div className="tiny muted" style={{ marginBottom: 6 }}>Satu baris per barang/jasa. Untuk pembayaran sekali bayar (mis. tagihan server atau langganan AI), isi Jumlah 1, Satuan &quot;bulan&quot;/&quot;paket&quot;, dan Harga satuan = total tagihannya.</div>
    <div className="dn-rincian">
      {rincian.map((r, n) => <div key={n} className="dn-item">
        <div className="dn-item-kepala"><b>Item {n + 1}</b>
          {rincian.length > 1 && <button type="button" className="btn ghost sm auto" onClick={() => setRincian((x) => x.filter((_, j) => j !== n))}><Ikon n="x" />Hapus</button>}</div>
        <label>Nama barang / jasa</label>
        <input value={r.item} onChange={(e) => ubahBaris(n, 'item', e.target.value)} placeholder="mis. Nasi kotak, Sewa server VPS, Langganan Claude AI" />
        <label>Jumlah <span className="tiny muted">(berapa banyak)</span></label>
        <input inputMode="decimal" value={r.qty} onChange={(e) => ubahBaris(n, 'qty', e.target.value)} placeholder="mis. 50 (nasi kotak) atau 1 (tagihan)" />
        <label>Satuan</label>
        <input value={r.satuan} onChange={(e) => ubahBaris(n, 'satuan', e.target.value)} placeholder="mis. kotak, pcs, bulan, paket" />
        <label>Harga satuan (Rp) <span className="tiny muted">(harga untuk 1 satuan)</span></label>
        <input inputMode="numeric" value={r.harga ? angka(r.harga).toLocaleString('id-ID') : ''} onChange={(e) => ubahBaris(n, 'harga', e.target.value)} placeholder="mis. 25.000" />
        <div className="dn-jml">Subtotal <b>{rupiah((Number(r.qty.replace(',', '.')) || 0) * angka(r.harga))}</b></div>
      </div>)}
      <div className="dn-rincian-bawah"><button type="button" className="btn ghost sm auto" onClick={() => setRincian((x) => [...x, { item: '', qty: '1', satuan: '', harga: '' }])}><Ikon n="plus" />Tambah item</button>
        <span>Total <b>{rupiah(total)}</b></span></div>
    </div>
    <label>Tautan rincian tambahan <span className="tiny muted">(opsional, mis. Google Spreadsheet)</span></label>
    <input type="url" value={v.linkRincian} onChange={(e) => setV({ ...v, linkRincian: e.target.value })} placeholder="https://" />
    <label>Rekening penerima *</label>
    {rekPilihan.length > 0 && <div className="dn-rek-pilih">{rekPilihan.map((r) => <button key={r.rekening} type="button" className={v.bankRekening === r.rekening ? 'on' : ''}
      onClick={() => setV({ ...v, bankNama: r.nama, bankRekening: r.rekening, bankAtasNama: r.atasNama })}>{r.nama} {r.rekening}<small>{r.atasNama}</small></button>)}</div>}
    <div className="dn-rekening">
      <label>Nama bank</label><input value={v.bankNama} onChange={(e) => setV({ ...v, bankNama: e.target.value })} placeholder="mis. Mandiri, BSI, BCA" />
      <label>Nomor rekening</label><input inputMode="numeric" value={v.bankRekening} onChange={(e) => setV({ ...v, bankRekening: e.target.value })} placeholder="mis. 1060012345678" />
      <label>Nama pemilik rekening</label><input value={v.bankAtasNama} onChange={(e) => setV({ ...v, bankAtasNama: e.target.value })} placeholder="sesuai buku tabungan" /></div>
    <label>Bukti foto barang / jasa * <span className="tiny muted">(foto, invoice, penawaran — foto kamera dikecilkan otomatis; PDF maks. 5 MB; sampai 10 berkas)</span></label>
    <label className="dn-unggah"><Ikon n="upload" /><span>Pilih berkas</span><input type="file" multiple hidden accept="image/*,application/pdf,.xlsx,.docx" onChange={(e) => { pilihBerkas(e.target.files); e.target.value = ''; }} /></label>
    <div className="dn-berkas">
      {lampLama.map((l) => <span key={l.id}><Ikon n="file-text" />{l.nama}<button type="button" onClick={() => setHapus((x) => [...x, l.id])} aria-label="Hapus"><Ikon n="x" /></button></span>)}
      {berkas.map((f, n) => <span key={n} className="baru"><Ikon n="file-text" />{f.name}<button type="button" onClick={() => setBerkas((x) => x.filter((_, j) => j !== n))} aria-label="Hapus"><Ikon n="x" /></button></span>)}
    </div>
    <div className="note tiny" style={{ marginTop: 10 }}>Pengajuan langsung dikirim ke <b>Finance</b>. Setelah Finance mentransfer dana, bukti transfernya muncul di halaman ini dan status berubah menjadi <b>Selesai</b>.</div>
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn ghost" disabled={kirim} onClick={() => simpan('draf')}><Ikon n="check" />Simpan draf</button>
      <button className="btn" disabled={kirim || !data.finsAktif} onClick={() => simpan('kirim')}>{kirim ? <><span className="spin" /> Mengirim…</> : <><Ikon n="send" />Kirim ke Finance</>}</button>
    </div>
    <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={tutupSheet}>Tutup</button>
  </>);
}

/* ---------------- detail ---------------- */
function DetailDana({ id, segarkan }: { id: number; segarkan: () => void }) {
  const { galat, toast, bukaSheet, tanya, yakin, tutupSheet } = useAplikasi();
  const [d, setD] = useState<Detail | null>(null), [data, setData] = useState<DataSaya | null>(null);
  const muat = useCallback(() => api<Detail>('dana_detail', { id }, true).then(setD).catch(galat), [id, galat]);
  useEffect(() => { muat(); }, [muat]);
  if (!d) return <><BilahTutup judul="Detail pengajuan" /><div className="skel" style={{ height: 320 }} /></>;
  const selesai = () => { muat(); segarkan(); };
  // langkah LPJ hanya tampil bila Finance memintanya
  const langkahIni = LANGKAH.filter(([t]) => t !== 'LPJ' || d.perluLpj && d.cairNominal != null);
  const langkah = langkahIni.findIndex(([, s]) => s.includes(d.status));
  const transfer = d.lampiran.filter((x) => x.jenis === 'transfer');
  const ubah = async () => { const x = data ?? await api<DataSaya>('dana_saya', {}, true); setData(x); bukaSheet(<FormDana data={x} lama={d} selesai={segarkan} />, { besar: true }); };
  const batal = async () => {
    const a = await tanya('Alasan pembatalan (opsional)', '', { judul: 'Batalkan pengajuan' });
    if (a === null) return;
    api<{ pesan: string }>('dana_batal', { id, alasan: a }).then((r) => { toast(r.pesan); selesai(); }).catch(galat);
  };
  const putus = async (setuju: boolean) => {
    const c = await tanya(setuju ? 'Catatan (opsional)' : 'Alasan penolakan', '', { judul: setuju ? 'Setujui pengajuan dana' : 'Tolak pengajuan dana', wajib: !setuju });
    if (c === null) return;
    if (setuju && !(await yakin(`Setujui ${rupiah(d.total)}?`, 'Pengajuan diteruskan ke Finance untuk diverifikasi dan dicairkan.', { ya: 'Setujui' }))) return;
    api<{ pesan: string }>('dana_putus', { id, setuju, catatan: c }).then((r) => { toast(r.pesan); selesai(); }).catch(galat);
  };
  const lamp = (j: string) => d.lampiran.filter((x) => x.jenis === j);
  return (<div>
    <BilahTutup judul="Detail pengajuan" />
    <div className="dn-det-kepala"><div style={{ minWidth: 0 }}><div className="tiny muted">{d.nomor || 'Belum bernomor'}{d.diajukan && ' · ' + waktuAjukan(d.diajukan)}</div>
      <h3 style={{ margin: '2px 0' }}>{d.kebutuhan || '(tanpa judul)'}</h3><div className="tiny">{d.pengaju}{d.jabatan && ` · ${d.jabatan}`}{d.divisi && ` · ${d.divisi}`}</div></div>
      <div style={{ textAlign: 'right' }}><div className="dn-total">{rupiah(d.total)}</div><span className={'badge ' + (WARNA[d.status] ?? '')}>{d.statusLabel}</span></div></div>
    {!['draf', 'batal', 'ditolak', 'ditolak_atasan'].includes(d.status) && <div className="dn-langkah" style={{ gridTemplateColumns: `repeat(${langkahIni.length},1fr)` }}>{langkahIni.map(([t], n) =>
      <div key={t} className={n < langkah || d.status === 'selesai' ? 'lewat' : n === langkah ? 'kini' : ''}><i />{t}</div>)}</div>}
    {d.finsCatatan && ['revisi', 'ditolak', 'lpj'].includes(d.status) && <div className="warn" style={{ marginTop: 10 }}><b>Catatan Finance:</b> {d.finsCatatan}</div>}
    {d.status === 'ditolak_atasan' && d.atasan.catatan && <div className="warn" style={{ marginTop: 10 }}><b>Catatan atasan:</b> {d.atasan.catatan}</div>}
    {transfer.length > 0 && <div className="card dn-tf">
      <h3><Ikon n="badge-check" />Bukti transfer dari Finance</h3>
      {d.cairNominal != null && <div className="tiny muted">Ditransfer {rupiah(d.cairNominal)}{d.cairTanggal && ' · ' + tglPendek(d.cairTanggal)} ke {d.bank.nama} {d.bank.rekening}</div>}
      <div className="dn-tf-isi">{transfer.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noreferrer">
        {l.mime.startsWith('image/') ? <img src={l.url} alt={l.nama} /> : <span className="ik-b"><Ikon n="file-text" />{l.nama}</span>}</a>)}</div>
    </div>}
    <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
      {d.boleh.putus && <><button className="btn green auto" onClick={() => putus(true)}><Ikon n="check" />Setujui</button><button className="btn ghost auto red-teks" onClick={() => putus(false)}><Ikon n="x" />Tolak</button></>}
      {d.boleh.ubah && <button className="btn auto" onClick={ubah}><Ikon n="pencil" />{d.status === 'draf' ? 'Lanjutkan & kirim' : 'Perbaiki & kirim ulang'}</button>}
      {d.boleh.lpj && <button className="btn auto" onClick={() => bukaSheet(<FormLpj d={d} selesai={segarkan} />, { besar: true })}><Ikon n="file-text" />Buat LPJ</button>}
      {d.boleh.batal && <button className="btn ghost auto" onClick={batal}><Ikon n="x" />Batalkan</button>}
    </div>
    <div className="grid-2" style={{ marginTop: 12 }}>
      <div>
        <div className="card"><h3><Ikon n="file-text" />Rincian</h3>
          {d.keterangan && <p style={{ marginTop: 0, whiteSpace: 'pre-line' }}>{d.keterangan}</p>}
          {d.rincian.map((r, n) => <div key={n} className="kv"><span>{r.item}<div className="tiny muted">{r.qty} {r.satuan} × {rupiah(r.harga)}</div></span><b>{rupiah(r.qty * r.harga)}</b></div>)}
          <div className="kv"><b>Total</b><b>{rupiah(d.total)}</b></div>
          {d.linkRincian && <a className="tiny" href={d.linkRincian} target="_blank" rel="noreferrer noopener"><Ikon n="external-link" />Rincian tambahan</a>}
        </div>
        <div className="card"><h3><Ikon n="landmark" />Rekening penerima</h3>
          <div className="kv"><span>Bank</span><b>{d.bank.nama || '—'}</b></div><div className="kv"><span>Nomor</span><b>{d.bank.rekening || '—'}</b></div><div className="kv"><span>Atas nama</span><b>{d.bank.atasNama || '—'}</b></div></div>
      </div>
      <div>
        {d.cairNominal != null && <div className="card"><h3><Ikon n="hand-coins" />Pencairan</h3>
          <div className="kv"><span>Dicairkan</span><b className="hijau">{rupiah(d.cairNominal)}</b></div><div className="kv"><span>Tanggal</span><span>{tglPendek(d.cairTanggal)}</span></div>
          {d.lpjTotal != null && <><div className="kv"><span>Realisasi (LPJ)</span><b>{rupiah(d.lpjTotal)}</b></div>
            <div className="kv"><span>{d.cairNominal - d.lpjTotal >= 0 ? 'Sisa dana' : 'Kekurangan'}</span><b>{rupiah(Math.abs(d.cairNominal - d.lpjTotal))}</b></div></>}</div>}
        <div className="card"><h3><Ikon n="image" />Lampiran</h3>
          {(['bukti', 'nota'] as const).map((j) => lamp(j).length > 0 && <div key={j}><div className="tiny muted" style={{ margin: '4px 0' }}>{j === 'bukti' ? 'Bukti barang / jasa' : 'Nota LPJ'}</div>
            <div className="dn-lamp">{lamp(j).map((l) => <a key={l.id} href={l.url} target="_blank" rel="noreferrer">{l.mime.startsWith('image/') ? <img src={l.url} alt={l.nama} /> : <span className="ik-b"><Ikon n="file-text" /></span>}<span>{l.nama}</span></a>)}</div></div>)}
          {!lamp('bukti').length && !lamp('nota').length && <div className="tiny muted">Tidak ada lampiran.</div>}</div>
        <div className="card"><h3><Ikon n="history" />Riwayat</h3>
          <ul className="dn-riwayat">{d.riwayat.map((r) => <li key={r.id}><b>{r.label}</b>{r.catatan && <span>{r.catatan}</span>}<small>{r.oleh} · {String(r.waktu).slice(0, 16)}</small></li>)}</ul></div>
      </div>
    </div>
    <button type="button" className="btn ghost" style={{ marginTop: 4 }} onClick={tutupSheet}>Tutup</button>
  </div>);
}

function FormLpj({ d, selesai }: { d: Detail; selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [item, setItem] = useState(d.lpj?.item.map((x) => ({ item: x.item, nominal: String(x.nominal) })) ?? d.rincian.map((r) => ({ item: r.item, nominal: String(r.qty * r.harga) })));
  const [catatan, setCatatan] = useState(d.lpj?.catatan ?? ''), [nota, setNota] = useState<File[]>([]), [kirim, setKirim] = useState(false);
  const total = item.reduce((a, x) => a + angka(x.nominal), 0), cair = d.cairNominal ?? 0;
  const simpan = async () => {
    setKirim(true);
    try {
      const n = await Promise.all(nota.map((f) => siapkanLampiran(f)));
      const r = await api<{ pesan: string }>('dana_lpj', { id: d.id, item: item.map((x) => ({ item: x.item, nominal: angka(x.nominal) })), catatan, nota: n });
      toast(r.pesan); tutupSheet(); selesai();
    } catch (e) { galat(e); setKirim(false); }
  };
  return (<>
    <BilahTutup judul={'LPJ · ' + d.kebutuhan} />
    <div className="tiny muted">Isi pemakaian dana yang sebenarnya dan lampirkan nota / kuitansi. Dana dicairkan: <b>{rupiah(cair)}</b>.</div>
    {item.map((x, n) => <div key={n} className="row" style={{ alignItems: 'flex-end' }}>
      <div style={{ flex: 3 }}><label>Item</label><input value={x.item} onChange={(e) => setItem((a) => a.map((y, j) => (j === n ? { ...y, item: e.target.value } : y)))} /></div>
      <div><label>Realisasi</label><input inputMode="numeric" value={x.nominal ? angka(x.nominal).toLocaleString('id-ID') : ''} onChange={(e) => setItem((a) => a.map((y, j) => (j === n ? { ...y, nominal: e.target.value } : y)))} /></div>
      <button type="button" className="btn ghost sm auto" style={{ flex: '0 0 auto' }} onClick={() => setItem((a) => a.filter((_, j) => j !== n))} aria-label="Hapus"><Ikon n="x" /></button></div>)}
    <button type="button" className="btn ghost sm auto" style={{ marginTop: 8 }} onClick={() => setItem((a) => [...a, { item: '', nominal: '' }])}><Ikon n="plus" />Tambah item</button>
    <div className="kv" style={{ marginTop: 8 }}><span>Total realisasi</span><b>{rupiah(total)}</b></div>
    <div className="kv"><span>{cair - total >= 0 ? 'Sisa dana (dikembalikan ke Finance)' : 'Kekurangan'}</span><b>{rupiah(Math.abs(cair - total))}</b></div>
    <label>Nota / kuitansi * <span className="tiny muted">(foto / PDF; foto dikecilkan otomatis, PDF maks. 5 MB)</span></label>
    <input type="file" multiple accept="image/*,application/pdf" onChange={(e) => setNota([...(e.target.files ?? [])].filter((f) => { const g = cekLampiran(f); if (g) { toast(g, true); return false; } return true; }).slice(0, 15))} />
    <label>Catatan <span className="tiny muted">(opsional)</span></label><textarea rows={2} value={catatan} onChange={(e) => setCatatan(e.target.value)} />
    <button className="btn" style={{ marginTop: 12 }} disabled={kirim} onClick={simpan}>{kirim ? <><span className="spin" /> Mengirim…</> : <><Ikon n="send" />Kirim LPJ</>}</button>
    <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={tutupSheet}>Tutup</button>
  </>);
}

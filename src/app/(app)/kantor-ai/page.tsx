'use client';
/* Kantor AI: peta kantor virtual 3D dengan data kehadiran HRIS hari ini (diperbarui tiap 30 detik).
   Ruangan per divisi, karakter per karyawan (bisa dikustom), ruang meeting dengan rapat leader berkala,
   halte (belum absen), jalan raya (dinas luar kota), dan rumah (cuti, sakit, izin, WFH, libur, sudah pulang). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAplikasi } from '@/components/Aplikasi';
import { Ikon } from '@/components/Ikon';
import { Adegan, LABEL_STATUS, WARNA_DIVISI, type DataKantor, type Karyawan, type Tema } from '@/components/kantor/adegan';
import { EditorKarakter } from '@/components/kantor/EditorKarakter';
import { avatarBawaan, lengkapiAvatar, type Avatar } from '@/components/kantor/karakter';
import { api } from '@/lib/klien/api';
import { tglHari } from '@/lib/klien/format';

const BEBAN: Record<string, [string, string]> = { optimal: ['Optimal 😊', '#16a34a'], overload: ['Overload 💢', '#dc2626'], underload: ['Underload 😔', '#2563eb'], belum: ['Belum mengisi', '#64748b'] };
const URUT_STATUS = ['kantor', 'wfh', 'dlk', 'cuti', 'sakit', 'izin', 'belum', 'pulang', 'libur'];
const jamKini = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':');
type Kabar = { jam: string; teks: string; jenis: string; id?: number; nama?: string };

export default function KantorAI() {
  const { galat, toast, bukaSheet, tutupSheet } = useAplikasi();
  const wadah = useRef<HTMLDivElement>(null), bingkai = useRef<HTMLDivElement>(null);
  const adegan = useRef<Adegan | null>(null), dataRef = useRef<DataKantor | null>(null);
  const [data, setData] = useState<DataKantor | null>(null);
  const [pilih, setPilih] = useState<number | null>(null);
  const [kabar, setKabar] = useState<Kabar[]>([]);
  const [mode, setMode] = useState<'auto' | Tema>('auto');
  const [jam, setJam] = useState(jamKini());
  const [saring, setSaring] = useState('');
  const [cari, setCari] = useState('');
  const [penuh, setPenuh] = useState(false);
  const halaman = useRef<HTMLDivElement>(null);

  const muat = useCallback(() => api<DataKantor>('kantor_data', {}, true).then((d) => { dataRef.current = d; setData(d); adegan.current?.muat(d); }).catch(galat), [galat]);

  // adegan 3D dibuat sekali; data dimuat ulang tiap 30 detik & saat tab kembali aktif
  useEffect(() => {
    if (!wadah.current) return;
    let a: Adegan;
    try {
      a = new Adegan(wadah.current, { saatPilih: setPilih, saatAktivitas: (teks, jenis = 'rapat') => setKabar((k) => [{ jam: jamKini(), teks, jenis }, ...k].slice(0, 20)) });
    } catch { galat(new Error('Browser ini tidak mendukung tampilan 3D (WebGL).')); return; }
    adegan.current = a;
    if (dataRef.current) a.muat(dataRef.current);
    return () => { a.hancurkan(); adegan.current = null; };
  }, [galat]);
  useEffect(() => {
    muat();
    const id = setInterval(muat, 30000), jm = setInterval(() => setJam(jamKini()), 15000);
    const lihat = () => { if (document.visibilityState === 'visible') muat(); };
    document.addEventListener('visibilitychange', lihat);
    return () => { clearInterval(id); clearInterval(jm); document.removeEventListener('visibilitychange', lihat); };
  }, [muat]);
  // tema: ikut mode aplikasi (Otomatis) atau dipaksa Terang / Gelap
  useEffect(() => {
    const terapkan = () => adegan.current?.setTema(mode === 'auto' ? (document.documentElement.getAttribute('data-mode') === 'gelap' ? 'gelap' : 'terang') : mode);
    terapkan();
    const mo = new MutationObserver(terapkan); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    return () => mo.disconnect();
  }, [mode]);

  const kar = data?.karyawan ?? [];
  const hitung = useMemo(() => { const n: Record<string, number> = {}; for (const k of kar) n[k.status] = (n[k.status] ?? 0) + 1; return n; }, [kar]);
  const divisi = useMemo(() => {
    const m = new Map<string, { total: number; hadir: number }>();
    for (const k of kar) { const x = m.get(k.divisi) ?? { total: 0, hadir: 0 }; x.total++; if (k.status === 'kantor') x.hadir++; m.set(k.divisi, x); }
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));
  }, [kar]);
  const warnaDiv = (n: string) => WARNA_DIVISI[Math.max(0, divisi.findIndex(([d]) => d === n)) % WARNA_DIVISI.length];
  const dipilih = kar.find((k) => k.id === pilih) ?? null;
  const saya = kar.find((k) => k.saya) ?? null;
  const daftarKabar: Kabar[] = useMemo(() => [...kabar, ...(data?.aktivitas ?? []).map((x) => ({ ...x }))]
    .sort((a, b) => b.jam.localeCompare(a.jam)).slice(0, 40), [kabar, data]);

  const bukaEditor = (k: Karyawan) => {
    // editor tampil sebagai lembar di luar elemen layar penuh, jadi keluar dari Fullscreen API dulu (tampilan tetap penuh)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const bawaan = avatarBawaan(k.id, warnaDiv(k.divisi));
    bukaSheet(<EditorKarakter nama={k.saya ? 'saya' : k.nama} awal={lengkapiAvatar(k.avatar, bawaan)} bawaan={bawaan} tutup={tutupSheet}
      simpan={async (av: Avatar | null) => {
        try {
          const r = await api<{ pesan: string }>('kantor_avatar_simpan', { userId: k.id, avatar: av ?? {} });
          toast(r.pesan); tutupSheet(); muat();
        } catch (e) { galat(e); }
      }} />, { besar: true });
  };
  /* layar penuh: seluruh halaman Kantor AI menutup layar (peta penuh + panel melayang).
     Memakai Fullscreen API bila ada; di browser yang tidak mendukung (mis. Safari iPhone) tetap penuh selebar jendela. */
  const layarPenuh = () => {
    if (penuh) { setPenuh(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); return; }
    setPenuh(true);
    halaman.current?.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  };
  useEffect(() => {
    const keluar = () => { if (!document.fullscreenElement) setPenuh(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement && !document.querySelector('.mask')) setPenuh(false); };
    document.addEventListener('fullscreenchange', keluar); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('fullscreenchange', keluar); document.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('ka-kunci', penuh);
    const t = setTimeout(() => adegan.current?.sudutAwal(true), 150);
    return () => { clearTimeout(t); document.documentElement.classList.remove('ka-kunci'); };
  }, [penuh]);
  const bolehUbah = (k: Karyawan) => k.saya || !!data?.bolehUbahSemua;
  const kunciCari = cari.trim().toLowerCase();
  const terSaring = daftarKabar.filter((x) => (!saring || x.jenis === saring) && (!kunciCari || `${x.nama ?? ''} ${x.teks}`.toLowerCase().includes(kunciCari)));
  const lihat = (id?: number) => { if (id) adegan.current?.pilih(id, true); };

  return (<div className={'ka-halaman' + (penuh ? ' ka-penuh' : '')} ref={halaman}>
    <div className="ka-atas">
      <div className="ka-judul"><div><h2><Ikon n="building-2" />Kantor AI <span className="ka-live"><i />LIVE</span></h2>
        <div className="tiny muted">{data ? tglHari(data.tanggal) : 'Memuat…'} · data kehadiran HRIS, diperbarui otomatis</div></div>
        {saya && <button className="btn sm auto" onClick={() => bukaEditor(saya)}><Ikon n="user" />Karakter saya</button>}</div>
      <div className="ka-stat">
        <div className="ka-chip jam"><small>WIB</small><b>{jam}</b></div>
        {URUT_STATUS.map((s) => <div key={s} className="ka-chip" style={{ ['--w' as string]: LABEL_STATUS[s][1] }}><small>{LABEL_STATUS[s][0]}</small><b>{hitung[s] ?? 0}</b></div>)}
      </div>
    </div>
    <div className="ka-grid">
      <aside className="card ka-panel">
        <h3><Ikon n="activity" />Aktivitas langsung</h3>
        <label className="ka-cari"><Ikon n="search" /><input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau aktivitas…" aria-label="Cari aktivitas" /></label>
        <div className="seg ka-saring">{[['', 'Semua'], ['masuk', 'Masuk'], ['pulang', 'Pulang'], ['rapat', 'Rapat'], ['diskusi', 'Diskusi']].map(([k, t]) =>
          <button key={k} className={saring === k ? 'on' : ''} onClick={() => setSaring(k)}>{t}</button>)}</div>
        <div className="ka-feed">
          {!data ? <div className="skel" style={{ height: 200 }} /> : terSaring.length ? terSaring.map((x, i) => (
            <div key={i} className={'ka-kabar ' + x.jenis + (x.id ? ' bisa' : '')}>
              <i>{x.jenis === 'rapat' ? <Ikon n="users" /> : x.jenis === 'diskusi' ? <Ikon n="message-circle" /> : x.jenis === 'pulang' ? <Ikon n="log-out" /> : <Ikon n="log-in" />}</i>
              <div className="ka-kabar-isi"><div>{x.nama && <b>{x.nama} </b>}{x.teks}</div><small>{x.jam}</small></div>
              {x.id && <button type="button" className="btn ghost sm auto ka-lihat" onClick={() => lihat(x.id)} aria-label={`Lihat ${x.nama ?? ''} di peta`}><Ikon n="eye" />Lihat</button>}</div>))
            : <div className="empty tiny">{kunciCari || saring ? 'Tidak ada aktivitas yang cocok.' : 'Belum ada aktivitas hari ini.'}</div>}
        </div>
      </aside>
      <div className="ka-tengah" ref={bingkai}>
        <div className="ka-kanvas" ref={wadah}>
          <div className="ka-kontrol">
            <div className="seg">{([['auto', 'Otomatis', 'monitor'], ['terang', 'Terang', 'sun'], ['gelap', 'Gelap', 'moon']] as const).map(([k, t, ic]) =>
              <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}><Ikon n={ic} />{t}</button>)}</div>
            <button className="btn ghost sm auto" onClick={() => adegan.current?.sudutAwal()} title="Kembali ke ruangan divisi Anda (R)"><Ikon n="map-pin" />{saya && kar.some((k) => k.saya) ? 'Divisi saya' : 'Sudut awal'}</button>
            <button className="btn ghost sm auto" onClick={() => adegan.current?.sudutAwal(false, true)}><Ikon n="map" />Seluruh peta</button>
            <button className="btn ghost sm auto" onClick={layarPenuh}><Ikon n={penuh ? 'x' : 'maximize'} />{penuh ? 'Keluar layar penuh' : 'Layar penuh'}</button>
          </div>
          {!data && <div className="ka-muat"><span className="spin" /> Menyiapkan kantor…</div>}
          <div className="ka-navigasi" aria-label="Navigasi peta">
            <button type="button" title="Perbesar (+)" aria-label="Perbesar" onClick={() => adegan.current?.zoomBy(1.4)}><Ikon n="plus" /></button>
            <button type="button" title="Perkecil (−)" aria-label="Perkecil" onClick={() => adegan.current?.zoomBy(1 / 1.4)}><Ikon n="minus" /></button>
            <button type="button" title="Putar kiri (Q)" aria-label="Putar kiri" onClick={() => adegan.current?.putarBy(Math.PI / 4)}><Ikon n="rotate-ccw" /></button>
            <button type="button" title="Putar kanan (E)" aria-label="Putar kanan" onClick={() => adegan.current?.putarBy(-Math.PI / 4)}><Ikon n="rotate-cw" /></button>
          </div>
          <div className="ka-petunjuk">
            <span className="desk">seret = geser · klik kanan + seret = putar · scroll = zoom · klik ganda ruangan = masuk · WASD / Q E</span>
            <span className="hp">1 jari = geser · 2 jari = zoom &amp; putar · ketuk ganda = dekati</span>
          </div>
        </div>
      </div>
      <aside className="card ka-panel">
        {dipilih ? (<div className="ka-detail">
          <div className="ka-detail-atas"><span className="ka-dot" style={{ background: LABEL_STATUS[dipilih.status]?.[1] }} />
            <div><b>{dipilih.nama}</b><div className="tiny muted">{dipilih.jabatan || '-'} · {dipilih.divisi}</div></div>
            <button className="btn ghost sm auto" aria-label="Tutup" onClick={() => adegan.current?.pilih(null)}><Ikon n="x" /></button></div>
          <div className="ka-detail-baris"><span>Status</span><b style={{ color: LABEL_STATUS[dipilih.status]?.[1] }}>{LABEL_STATUS[dipilih.status]?.[0]}</b></div>
          {dipilih.ket && <div className="ka-detail-baris"><span>{dipilih.status === 'dlk' ? 'Tujuan' : 'Jenis'}</span><b>{dipilih.ket}</b></div>}
          {dipilih.masuk && <div className="ka-detail-baris"><span>Absen masuk</span><b>{dipilih.masuk}{dipilih.telat && <span className="badge b-amber" style={{ marginLeft: 6 }}>terlambat</span>}</b></div>}
          {dipilih.pulang && <div className="ka-detail-baris"><span>Absen pulang</span><b>{dipilih.pulang}</b></div>}
          {dipilih.leader && <div className="ka-detail-baris"><span>Peran</span><b>Leader (ikut rapat leader)</b></div>}
          {BEBAN[dipilih.beban] && <div className="ka-detail-baris"><span>Beban kerja minggu ini</span>
            <b style={{ color: BEBAN[dipilih.beban][1] }}>{BEBAN[dipilih.beban][0]}{dipilih.util != null && ` · ${dipilih.util}%`}</b></div>}
          {bolehUbah(dipilih) && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => bukaEditor(dipilih)}><Ikon n="palette" />Ubah karakter</button>}
        </div>) : <div className="tiny muted" style={{ marginBottom: 8 }}>Klik karakter untuk melihat detailnya.</div>}
        <h3 style={{ marginTop: 14 }}><Ikon n="layers" />Divisi</h3>
        <div className="ka-divisi">
          {divisi.map(([n, x]) => <button key={n} type="button" onClick={() => adegan.current?.fokusDivisi(n)}>
            <i style={{ background: warnaDiv(n) }} /><span>{n}</span><b>{x.hadir}/{x.total}</b></button>)}
        </div>
        <h3 style={{ marginTop: 14 }}><Ikon n="map" />Keterangan peta</h3>
        <div className="ka-legenda tiny">
          <div><b>Ruangan</b> karyawan di kantor (meja kosong = tidak di kantor)</div>
          <div><b>Halte</b> belum absen hari ini</div>
          <div><b>Mobil di jalan</b> dinas luar kota</div>
          <div><b>Rumah</b> cuti · sakit · izin · WFH · libur · sudah pulang</div>
          <div><b>Ruang meeting</b> animasi rapat leader berkala</div>
          <div><b>📦 Gudang</b> di ruangan Operasional &amp; POSI Store · <b>🅿️ Parkiran</b> di sisi barat gedung</div>
          <div><b>Ekspresi</b> dari beban kerja minggu ini: 😊 optimal · 💢 overload (wajah merah, berkeringat) · 😔 underload (menunduk)</div>
          <div><b>💬</b> sedang diskusi (sedivisi atau lintas divisi)</div>
        </div>
      </aside>
    </div>
  </div>);
}

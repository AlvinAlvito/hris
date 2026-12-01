'use client';
/* Impor "Database Karyawan POSI" (Excel HRD) ke HRIS: data diri, kepegawaian, level jabatan, gaji & PTKP. Pratinjau dulu, nama mirip
   dikonfirmasi HC, karyawan yang belum ada bisa dibuatkan akun. */
import { useState } from 'react';
import { useAplikasi } from './Aplikasi';
import { Ikon } from './Ikon';
import { api } from '@/lib/klien/api';

type Data = Record<string, any>;
const KOLOM: [string, string[]][] = [
  ['nama', ['nama', 'namakaryawan', 'namalengkap', 'namapegawai']], ['ktp', ['nik', 'noktp', 'nikktp', 'nomorktp']], ['jk', ['jeniskelamin', 'jk', 'gender']],
  ['agama', ['agama']], ['lahir', ['tanggallahir', 'tgllahir']], ['dept', ['departement', 'departemen', 'department', 'divisi']], ['unit', ['unit', 'subdivisi', 'bagian']],
  ['jabatan', ['jabatan', 'level', 'leveljabatan']], ['alamat', ['alamat', 'alamatktp', 'alamatlengkap']], ['masuk', ['tanggalmasuk', 'tglmasuk', 'mulaibekerja', 'tanggalbergabung']],
  ['kontrakSelesai', ['tanggalkontrakberakhir', 'kontrakberakhir', 'akhirkontrak', 'tglkontrakberakhir']], ['status', ['status', 'statuskaryawan', 'statuskerja']],
  ['lokasi', ['lokasi', 'lokasikerja']], ['gapok', ['gajipokok', 'gapok']], ['tkeh', ['tunjangankehadiran', 'tunjkehadiran']],
  ['tlain', ['tunjanganlainlain', 'tunjanganlainnya', 'tunjlain', 'tunjanganlain', 'tunjlainlain']], ['tjab', ['tunjanganjabatan', 'tunjjabatan']],
  ['thp', ['takehomepay', 'thp']], ['ptkp', ['ptkp', 'statusptkp']], ['hp', ['nomortelepon', 'notelepon', 'nohp', 'telepon', 'nomorhp', 'whatsapp', 'nowa']],
  ['darurat', ['kontakdarurat', 'nomordarurat', 'nodarurat']],
];
const judul = (t: unknown) => String(t ?? '').toLowerCase().replace(/[^a-z]/g, '');
const tglIso = (v: unknown): string => {
  if (v instanceof Date && !isNaN(+v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const t = String(v ?? '').trim(), a = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (a) return `${a[3]}-${a[2].padStart(2, '0')}-${a[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : '';
};

export function ImportDatabaseKaryawan({ selesai }: { selesai: () => void }) {
  const { tutupSheet, toast, galat } = useAplikasi();
  const [baris, setBaris] = useState<Data[]>([]), [hasil, setHasil] = useState<Data | null>(null), [pasangan, setPasangan] = useState<Record<string, number>>({});
  const [proses, setProses] = useState(false), [salah, setSalah] = useState(''), [beres, setBeres] = useState(false), [info, setInfo] = useState('');
  const periksa = async (data: Data[], psg: Record<string, number>, simpan = 0) => {
    setProses(true);
    try {
      const r = await api<Data>('kr_impor_database', { baris: data, pasangan: psg, simpan });
      setHasil(r);
      if (!simpan) setPasangan((p) => { const o = { ...p }; for (const h of r.hasil) if (o[h.baris] === undefined) { if (h.perluKonfirmasi) o[h.baris] = h.userId; else if (h.buatBaru) o[h.baris] = -1; } return o; });
      else { setBeres(true); toast(`${r.jumlahUbah} karyawan diperbarui${r.baru.length ? `, ${r.baru.length} akun baru` : ''}`); selesai(); }
    } catch (e) { galat(e); }
    setProses(false);
  };
  const baca = async (file?: File) => {
    if (!file) return;
    setSalah(''); setHasil(null); setBeres(false); setPasangan({});
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      let rows: unknown[][] = [], iJ = -1, lembar = '';
      for (const n of wb.SheetNames) {
        const r = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: '', raw: true });
        const i = r.slice(0, 20).findIndex((x) => x.some((c) => judul(c) === 'nama') && x.some((c) => ['nik', 'jabatan', 'gajipokok', 'tanggalmasuk'].includes(judul(c))));
        if (i >= 0) { rows = r; iJ = i; lembar = n; break; }
      }
      if (iJ < 0) throw new Error('Judul kolom (Nama, NIK, Jabatan, Tanggal Masuk, Gaji Pokok, …) tidak ditemukan.');
      const kolom = rows[iJ].map((c) => KOLOM.find(([, al]) => al.includes(judul(c)))?.[0] ?? null);
      const data: Data[] = [];
      rows.slice(iJ + 1).forEach((r, i) => {
        const o: Data = { _baris: iJ + i + 2 };
        kolom.forEach((k, j) => {
          if (!k || o[k] !== undefined) return;
          const v = r[j];
          o[k] = ['lahir', 'masuk', 'kontrakSelesai'].includes(k) ? tglIso(v) : typeof v === 'number' && !['gapok', 'tkeh', 'tlain', 'tjab', 'thp'].includes(k) ? String(Math.round(v)) : v instanceof Date ? tglIso(v) : String(v ?? '').trim();
        });
        if (o.nama && !/^(total|jumlah)/i.test(String(o.nama))) data.push(o);
      });
      if (!data.length) throw new Error('Tidak ada baris data.');
      setInfo(`Lembar "${lembar}" · ${data.length} karyawan · kolom terbaca: ${[...new Set(kolom.filter(Boolean))].length}`);
      setBaris(data); periksa(data, {});
    } catch (e) { setSalah(e instanceof Error ? e.message : 'File tidak bisa dibaca'); }
  };
  const pilih = (no: number, uid: number) => { const p = { ...pasangan, [no]: uid }; setPasangan(p); periksa(baris, p); };
  const H: Data[] = hasil?.hasil ?? [], n = (a: string) => H.filter((h) => h.aksi === a).length, konfirmasi = H.filter((h) => h.perluKonfirmasi).length;
  return (<>
    <div className="dn-bar"><b>Import Database Karyawan</b><button type="button" className="btn ghost sm auto" onClick={tutupSheet}><Ikon n="x" />Tutup</button></div>
    <div className="note tiny">Untuk file “Database Karyawan POSI” dari HRD. Mengisi <b>nama lengkap, NIK KTP, jenis kelamin, agama, tanggal lahir, alamat, tanggal masuk, kontrak berakhir,
      status, level jabatan, gaji pokok, tunjangan kehadiran / lain-lain / jabatan, PTKP, no. HP & kontak darurat</b>. Departemen/unit tidak diubah (tetap mengikuti Struktur Organisasi).
      Sel kosong atau “-” tidak mengubah data. Semua perubahan tampil dulu di sini sebelum disimpan dan tercatat di log.</div>
    {!beres && <label className="dn-unggah" style={{ marginTop: 12 }}><Ikon n="upload" /><span>{proses ? 'Memeriksa…' : 'Pilih file Excel (.xlsx / .xls)'}</span>
      <input type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { baca(e.target.files?.[0]); e.target.value = ''; }} /></label>}
    {salah && <div className="err" style={{ marginTop: 10 }}>{salah}</div>}
    {info && <div className="tiny muted" style={{ marginTop: 8 }}>{info}</div>}
    {hasil && <>
      <div className="bp-ringkas">
        <span className="badge b-blue">{n('ubah')} {beres ? 'diperbarui' : 'akan diperbarui'}</span><span className="badge b-gray">{n('sama')} sudah sesuai</span>
        {n('baru') > 0 && <span className="badge b-green">{n('baru')} akun baru</span>}
        {konfirmasi > 0 && !beres && <span className="badge b-amber">{konfirmasi} nama mirip — periksa pilihannya</span>}
        {n('gagal') > 0 && <span className="badge b-red">{n('gagal')} belum cocok</span>}{n('lewati') > 0 && <span className="badge b-gray">{n('lewati')} dilewati</span>}
        {H.some((h) => h.catatan?.length) && <span className="badge b-amber">{H.filter((h) => h.catatan?.length).length} baris ada catatan</span>}</div>
      {beres && hasil.baru?.length > 0 && <div className="note" style={{ marginTop: 10 }}><b>Akun baru</b> (PIN awal <b>{hasil.pinAwal}</b>, minta karyawan menggantinya):
        {hasil.baru.map((b: Data) => <div key={b.nik}>{b.nama} — NIK login <b>{b.nik}</b></div>)}
        <div className="tiny muted">Atur lokasi kerja, unit/jabatan & atasan mereka di Edit Karyawan.</div></div>}
      <div className="tblwrap" style={{ marginTop: 8, maxHeight: 480 }}><table><thead><tr><th>Baris</th><th>Nama di file</th><th>Karyawan HRIS</th><th style={{ minWidth: 260 }}>Perubahan</th></tr></thead><tbody>
        {H.map((h) => {
          const bisaPilih = !beres && (h.perluKonfirmasi || h.buatBaru || h.cara === 'dipilih HC' || h.aksi === 'lewati' || (h.aksi === 'gagal' && !h.userId));
          return (<tr key={h.baris} style={{ background: h.perluKonfirmasi ? 'rgba(245,158,11,.08)' : h.buatBaru ? 'rgba(34,197,94,.07)' : undefined }}>
            <td>{h.baris}</td><td>{h.namaFile}{h.divisiFile && <div className="tiny muted">{h.divisiFile}</div>}</td>
            <td>{bisaPilih ? <select value={pasangan[h.baris] ?? 0} onChange={(e) => pilih(h.baris, +e.target.value)} style={{ width: 210, margin: 0, fontSize: 13 }}>
              <option value={-1}>+ Buat akun karyawan baru</option><option value={0}>— lewati —</option>
              {(h.kandidat ?? []).map((k: Data) => <option key={k.id} value={k.id}>{k.nama} ({k.skor}% mirip)</option>)}
              <optgroup label="Semua karyawan aktif">{(hasil.pilihan ?? []).map((k: Data) => <option key={'s' + k.id} value={k.id}>{k.nama} · {k.nik}</option>)}</optgroup></select>
              : h.userId ? <><b>{h.nama}</b><div className="tiny muted">{h.nik} · cocok lewat {h.cara}{h.divisiHris && ` · ${h.divisiHris}`}</div></> : <span className="muted">—</span>}</td>
            <td className="tiny">{h.aksi === 'gagal' || h.aksi === 'lewati' ? <span className={h.aksi === 'gagal' ? 'red-teks' : 'muted'}>{h.pesan}</span>
              : h.aksi === 'sama' ? <span className="muted">Sudah sesuai</span> : (h.perubahan as string[]).map((p, j) => <div key={j}>{p}</div>)}
              {(h.catatan ?? []).map((c: string, j: number) => <div key={'c' + j} style={{ color: 'var(--warning)' }}>⚠ {c}</div>)}</td></tr>);
        })}
      </tbody></table></div>
      {!beres && <button className="btn" disabled={proses || !(n('ubah') + n('baru') + konfirmasi)} onClick={() => periksa(baris, pasangan, 1)}>
        <Ikon n="check" />{proses ? 'Menyimpan…' : `Simpan ${n('ubah')} perubahan${n('baru') ? ` & ${n('baru')} akun baru` : ''}`}</button>}
    </>}
    <button className="btn ghost" onClick={tutupSheet}>{beres ? 'Selesai' : 'Batal'}</button>
  </>);
}

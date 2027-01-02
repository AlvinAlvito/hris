/* Halaman publik aset (dibuka dari QR yang ditempel di perangkat): tanpa login, hanya data identitas aset.
   Tidak menampilkan data sensitif (tanggal pajak, catatan internal, NIK); pemegang ditampilkan nama & divisi saja. */
import { notFound } from 'next/navigation';
import { q1 } from '@/lib/db';
import { setg } from '@/lib/pengaturan';
import { urlFotoAset } from '@/server/aksi/asetFoto';
import '../aset-publik.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Aset · Yayasan Pendidikan POSI', robots: { index: false, follow: false } };

const KONDISI: Record<string, string> = { baik: 'Baik', perlu_perbaikan: 'Perlu perbaikan', rusak: 'Rusak' };
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = (t: unknown) => { const x = String(t ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? `${Number(x.slice(8))} ${BULAN[Number(x.slice(5, 7)) - 1]} ${x.slice(0, 4)}` : ''; };

export default async function AsetPublik({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!/^[a-z0-9]{6,16}$/.test(kode)) notFound();
  const perusahaan = await setg('perusahaan', 'Yayasan Pendidikan POSI');
  const k = await q1(`SELECT k.*, u.nama pemegang, u.dept divisi FROM aset_kendaraan k LEFT JOIN users u ON u.id=k.pemegang_id AND u.aktif=1
    WHERE k.kode=? AND k.aktif=1`, [kode]);
  const b = k ? null : await q1(`SELECT a.*, u.nama pemegang, u.dept divisi FROM aset_barang a LEFT JOIN users u ON u.id=a.user_id WHERE a.kode=?`, [kode]);
  if (!k && !b) notFound();
  let judul: string, jenis: string, foto: string;
  const baris: [string, string][] = [];
  if (k) {
    jenis = k.jenis === 'mobil' ? 'Mobil' : 'Motor'; judul = `${k.brand} ${k.merk}`.trim(); foto = urlFotoAset(k.foto);
    baris.push(['Jenis', `Kendaraan · ${jenis}`], ['Brand / merk', judul], ['Tahun', k.tahun ? String(k.tahun) : ''], ['Plat nomor', k.plat],
      ['Pemegang', k.pemegang ? `${k.pemegang}${k.divisi ? ` · ${k.divisi}` : ''}` : 'Kendaraan operasional kantor']);
  } else {
    jenis = b!.jenis; judul = b!.tipe; foto = urlFotoAset(b!.foto);
    const kembali = b!.status === 'dikembalikan';
    baris.push(['Jenis', b!.jenis], ['Merk / tipe', b!.tipe], ['Nomor seri / inventaris', b!.nomor_seri || ''], ['Kondisi', KONDISI[b!.kondisi] ?? ''],
      ['Pemegang', kembali ? `Sudah dikembalikan ke kantor${b!.tgl_kembali ? ` (${tgl(b!.tgl_kembali)})` : ''}` : b!.pemegang ? `${b!.pemegang}${b!.divisi ? ` · ${b!.divisi}` : ''}` : '-'],
      ['Dipegang sejak', kembali ? '' : tgl(b!.sejak)]);
  }
  return (
    <main className="ap">
      <div className="ap-kartu">
        <div className="ap-kop"><img src="/logo-posi.png" alt="POSI" /><div><b>Aset {perusahaan}</b><span>Kode aset: {kode.toUpperCase()}</span></div></div>
        {foto ? <img className="ap-foto" src={foto} alt={judul} /> : <div className="ap-foto ap-kosong">Belum ada foto</div>}
        <div className="ap-isi">
          <span className="ap-jenis">{jenis}</span>
          <h1>{judul}</h1>
          <dl>{baris.filter(([, v]) => v).map(([kk, v]) => <div key={kk}><dt>{kk}</dt><dd>{v}</dd></div>)}</dl>
        </div>
        <p className="ap-kaki">Aset ini milik {perusahaan}. Jika Anda menemukan aset ini di luar tempatnya, mohon hubungi bagian GA / HC {perusahaan}.</p>
      </div>
    </main>
  );
}

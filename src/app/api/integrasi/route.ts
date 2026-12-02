import { NextResponse } from 'next/server';
import { Gagal } from '@/lib/http';
import { jalankanDalamKonteks } from '@/lib/konteks';
import { verifikasiPesan } from '@/lib/fins';
import { hapusDariFins, statusDariFins } from '@/server/aksi/dana';
import { klaimDariFins, klaimHapusDariFins } from '@/server/aksi/klaim';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* Pintu masuk pesan dari FINS (antar-server, bertanda tangan HMAC). Bukan untuk browser. */
const PENANGAN: Record<string, (d: Record<string, any>) => Promise<unknown>> = {
  'pengajuan.status': statusDariFins,
  'klaim.status': klaimDariFins,
  'pengajuan.hapus': hapusDariFins,
  'klaim.hapus': klaimHapusDariFins,
  'ping': async () => ({ pong: true }),
};

export async function POST(req: Request) {
  const isi = await req.text();
  try {
    const pesan = verifikasiPesan(req.headers.get('x-integrasi-waktu'), req.headers.get('x-integrasi-tanda'), isi);
    const fn = PENANGAN[String(pesan.jenis)];
    if (!fn) return NextResponse.json({ ok: false, error: 'Jenis pesan tidak dikenal' }, { status: 400 });
    const data = await jalankanDalamKonteks({ ip: 'fins', ua: 'integrasi' }, () => fn(pesan.data ?? {}));
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    if (e instanceof Gagal) return NextResponse.json({ ok: false, error: e.message }, { status: e.kode });
    console.error('HRIS [integrasi]', e);
    return NextResponse.json({ ok: false, error: 'Terjadi kesalahan di server HRIS' }, { status: 500 });
  }
}

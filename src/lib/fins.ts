/* Integrasi HRIS ↔ FINS (sistem keuangan) — pasangan dari src/lib/integrasi.ts di FINS.
   - Pesan antar-server ditandatangani HMAC-SHA256 (INTEGRASI_RAHASIA) + cap waktu maks. 5 menit.
   - Pesan keluar dicatat di integrasi_outbox lalu dikirim; bila FINS tidak bisa dihubungi, dikirim ulang oleh
     penjadwal (server/pengingat.ts) dengan jeda makin panjang. FINS memproses secara idempoten. */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exec, q } from './db';
import { gagal } from './http';
import { diLuarKonteks } from './konteks';
import { folderPenyimpanan, jalurAman } from './berkas';
import { tglWIB } from './waktu';

const RAHASIA = () => process.env.INTEGRASI_RAHASIA || '';
export const FINS_URL = () => (process.env.FINS_URL || '').replace(/\/+$/, '');
export const finsAktif = () => !!FINS_URL() && RAHASIA().length >= 32;

const tanda = (waktu: string, isi: string) => createHmac('sha256', RAHASIA()).update(waktu + '.' + isi).digest('hex');
export function verifikasiPesan(waktu: string | null, t: string | null, isi: string): Record<string, any> {
  if (RAHASIA().length < 32) gagal('Integrasi belum dikonfigurasi', 503);
  const w = Number(waktu);
  if (!w || Math.abs(Date.now() / 1000 - w) > 300) gagal('Cap waktu tidak sah', 401);
  const harap = Buffer.from(tanda(String(waktu), isi), 'hex'), dapat = Buffer.from(String(t ?? ''), 'hex');
  if (harap.length !== dapat.length || !timingSafeEqual(harap, dapat)) gagal('Tanda tangan tidak sah', 401);
  try { return JSON.parse(isi); } catch { gagal('Isi pesan tidak sah'); }
}

/* kirim langsung (dipakai juga untuk aksi yang butuh jawaban seketika, mis. pembatalan) */
export async function kirimKeFins(jenis: string, data: unknown): Promise<any> {
  if (!finsAktif()) throw new Error('Integrasi FINS belum dikonfigurasi (FINS_URL / INTEGRASI_RAHASIA)');
  const isi = JSON.stringify({ jenis, data }), waktu = String(Math.floor(Date.now() / 1000));
  const r = await fetch(FINS_URL() + '/api/integrasi', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', 'X-Integrasi-Waktu': waktu, 'X-Integrasi-Tanda': tanda(waktu, isi), 'X-Integrasi-Dari': 'hris' }, body: isi,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw Object.assign(new Error(String(j.error ?? `FINS ${r.status}`).slice(0, 300)), { status: r.status });
  return j.data;
}

export async function antrekanKeFins(jenis: string, kunci: string, data: unknown): Promise<void> {
  await exec(`INSERT INTO integrasi_outbox (jenis, kunci, payload, status, kirim_berikut) VALUES (?,?,?,'antri',NOW())
    ON DUPLICATE KEY UPDATE payload=VALUES(payload), status='antri', percobaan=0, galat='', kirim_berikut=NOW()`, [jenis, kunci.slice(0, 120), JSON.stringify(data)]);
  diLuarKonteks(() => { setTimeout(() => { void prosesOutboxFins().catch(() => {}); }, 300); });
}

let berjalan = false;
export async function prosesOutboxFins(): Promise<number> {
  if (berjalan || !finsAktif()) return 0;
  berjalan = true;
  let n = 0;
  try {
    const l = await q("SELECT * FROM integrasi_outbox WHERE status='antri' AND (kirim_berikut IS NULL OR kirim_berikut <= NOW()) ORDER BY id LIMIT 20");
    for (const x of l) {
      try {
        await kirimKeFins(x.jenis, JSON.parse(x.payload));
        await exec("UPDATE integrasi_outbox SET status='terkirim', terkirim_at=NOW(), galat='', percobaan=percobaan+1, payload='{}' WHERE id=?", [x.id]);
        n++;
      } catch (e) {
        // ditolak FINS karena isi (4xx selain 401/429) tidak akan berhasil bila diulang -> gagal permanen
        const st = Number((e as { status?: number }).status ?? 0), permanen = st >= 400 && st < 500 && st !== 401 && st !== 429;
        const jeda = Math.min(60, 2 ** Math.min(Number(x.percobaan), 6));
        await exec(`UPDATE integrasi_outbox SET percobaan=percobaan+1, galat=?, kirim_berikut=DATE_ADD(NOW(), INTERVAL ? MINUTE),
          status=IF(? OR percobaan+1 >= 200, 'gagal', 'antri') WHERE id=?`, [String(e instanceof Error ? e.message : e).slice(0, 500), jeda, permanen ? 1 : 0, x.id]);
      }
    }
  } finally { berjalan = false; }
  return n;
}

/* ---------- berkas lampiran pengajuan dana (storage/private/dana) ---------- */
export const MAKS_LAMPIRAN = 5 * 1024 * 1024;
export function kenaliLampiran(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    if (buf.includes(Buffer.from('xl/'))) return { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    if (buf.includes(Buffer.from('word/'))) return { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  return null;
}
export const sidik = (buf: Buffer) => createHash('sha1').update(buf).digest('hex');
export async function simpanLampiranDana(buf: Buffer, awalan: string): Promise<{ path: string; mime: string; ukuran: number; sidik: string }> {
  if (buf.length > MAKS_LAMPIRAN) gagal('Ukuran lampiran maksimal 5 MB per berkas');
  const j = kenaliLampiran(buf);
  if (!j) gagal('Lampiran harus berupa foto (JPG/PNG/WEBP), PDF, Excel, atau Word');
  const sub = 'dana/' + tglWIB().slice(0, 7);
  const rel = `${sub}/${awalan}_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}.${j.ext}`;
  await mkdir(path.join(folderPenyimpanan('private'), sub), { recursive: true });
  await writeFile(path.join(folderPenyimpanan('private'), rel), buf);
  return { path: rel, mime: j.mime, ukuran: buf.length, sidik: sidik(buf) };
}
/* hapus berkas lampiran (dipakai saat pengajuan dihapus dari FINS); berkas yang masih dipakai baris lain dibiarkan */
export async function hapusLampiranDana(paths: string[]): Promise<void> {
  for (const rel of new Set(paths)) {
    const r = await q('SELECT (SELECT COUNT(*) FROM dana_lampiran WHERE path=?) + (SELECT COUNT(*) FROM klaim_lampiran WHERE path=?) n', [rel, rel]);
    if (Number(r[0]?.n ?? 0) > 0) continue;
    const p = jalurAman(folderPenyimpanan('private'), rel);
    if (p) await unlink(p).catch(() => {});
  }
}
export async function bacaLampiranDana(rel: string): Promise<Buffer | null> {
  const p = jalurAman(folderPenyimpanan('private'), rel);
  if (!p) return null;
  try { return await readFile(p); } catch { return null; }
}

/* AI Asisten HC / Super Admin: menjawab pertanyaan berbasis data HRIS lewat Claude (AI utama) dengan pemanggilan alat;
   Groq menjadi cadangan bila Claude gagal. Data dibaca lewat alat di lib/ai/alat.ts (baca-saja); kolom rahasia tidak pernah dikirim ke model. */
import type Anthropic from '@anthropic-ai/sdk';
import { Gagal, gagal } from '@/lib/http';
import { adaClaude, claude, FALLBACK, modelClaude } from '@/lib/ai/claude';
import { logAksi, need } from '@/lib/aturan';
import { exec, q, q1, sisipkan } from '@/lib/db';
import { i, s } from '@/lib/http';
import { DEFINISI_ALAT, jalankanAlat, konteksAturan } from '@/lib/ai/alat';
import { tglWIB, jamWIB } from '@/lib/waktu';
import type { KumpulanAksi } from '../daftar';

const MODEL = () => process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const MAKS_PUTARAN = 6;
type Pesan = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: unknown[]; tool_call_id?: string; name?: string };

const MODEL_CADANGAN = 'openai/gpt-oss-20b';
const jeda = (ms: number) => new Promise((s) => setTimeout(s, ms));
/* batas kuota (429): tunggu sesuai retry-after bila singkat, lalu coba lagi; masih penuh -> model cadangan */
async function groq(messages: Pesan[]): Promise<{ content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }> {
  const kunci = process.env.GROQ_API_KEY;
  if (!kunci) gagal('AI Asisten belum dikonfigurasi (GROQ_API_KEY belum diisi di .env.local)');
  const urutan = [MODEL(), MODEL(), MODEL_CADANGAN].filter((m, i, l) => i < 2 || m !== l[0]);
  let tunggu = 0;
  for (const model of urutan) {
    if (tunggu) await jeda(tunggu);
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kunci}` },
      body: JSON.stringify({ model, messages, tools: DEFINISI_ALAT, tool_choice: 'auto', temperature: 0.2, max_completion_tokens: 1800 }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j.choices?.[0]?.message ?? { content: null };
    // model sesekali menulis panggilan alat yang rusak (400 tool_use_failed): cukup coba lagi
    if (r.status === 400 && /tool_use_failed|failed to call a function|parse/i.test(JSON.stringify(j))) { tunggu = 0; continue; }
    if (r.status !== 429) {
      console.error('[asisten] groq', r.status, JSON.stringify(j).slice(0, 400));
      gagal('Layanan AI sedang tidak tersedia (' + r.status + ')');
    }
    const detik = Number(r.headers.get('retry-after')) || 5;
    tunggu = detik <= 20 ? detik * 1000 + 300 : 0;
  }
  gagal('Kuota AI per menit sedang penuh. Tunggu sekitar satu menit, lalu kirim ulang pertanyaan.');
}

/* istilah teknis database yang masih lolos diganti istilah aplikasi */
const ISTILAH: [RegExp, string][] = [
  [/`?\batasan_id\b`?/g, 'atasan langsung'], [/`?\bunit_id\b`?/g, 'unit organisasi'], [/`?\bjabatan_id\b`?/g, 'jabatan'],
  [/`?\bunit_organisasi\b`?/g, 'unit organisasi'], [/`users`/g, 'data karyawan'],
  [/\brole\s*=\s*["“']?atasan["”']?/gi, 'peran Supervisor'], [/\brole\s*=\s*["“']?direktur["”']?/gi, 'peran Super Admin'],
  [/\brole\s*=\s*["“']?admin["”']?/gi, 'peran HC'], [/\brole\s*=\s*["“']?karyawan["”']?/gi, 'peran Staff'],
  [/`dept`|\bkolom dept\b/g, 'divisi'], [/\(?set(?:kan)? ke `?null`?\)?/gi, '(dikosongkan)'], [/`null`/g, 'kosong'],
];
/* jaring pengaman bila model tetap menulis detail teknis: buang blok kode, label "Query yang dijalankan", dan "Hasil: N baris" */
function bersihkan(teks: string): string {
  for (const [pola, ganti] of ISTILAH) teks = teks.replace(pola, ganti);
  return teks
    .replace(/^[ \t]*(>[ \t]*)?```[\s\S]*?^[ \t]*(>[ \t]*)?```[ \t]*$/gm, '')
    .replace(/^[ \t]*(>[ \t]*)?[*_]*(query|kueri|sql)\b[^\n]*:[*_]*[ \t]*$/gim, '')
    .replace(/^[ \t]*(>[ \t]*)?[*_]*hasil[*_]*\s*:\s*\d+\s*baris\.?[*_]*[ \t]*$/gim, '')
    .replace(/^[ \t]*>[ \t]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function promptSistem(nama: string): Promise<string> {
  return `Anda adalah "Asisten HRIS POSI", analis SDM untuk Yayasan Pendidikan Posi. Anda membantu ${nama} (HC / Super Admin) menjawab pertanyaan tentang karyawan berdasarkan DATA ASLI di database HRIS.
Hari ini ${tglWIB()} pukul ${jamWIB().slice(0, 5)} WIB. ${await konteksAturan()}

ATURAN WAJIB:
1. Setiap angka/fakta HARUS berasal dari hasil alat. Jangan menebak atau mengarang. Jika data tidak ada, katakan terus terang.
2. Untuk pertanyaan tentang seseorang: panggil cari_karyawan dulu, lalu ringkasan_karyawan. Jika nama ambigu (lebih dari satu hasil), tanyakan yang dimaksud.
3. Untuk perbandingan/peringkat: gunakan rekap_karyawan (abaikan karyawan bernilai 0 dalam peringkat kecuali diminta). Untuk jumlah/total (mis. berapa yang hadir hari ini) pakai bagian ringkasan dari hasilnya, JANGAN menghitung dari kolom data yang dibatasi. Gunakan query_sql hanya bila alat lain tidak cukup; panggil lihat_skema dulu.
4. Jika hasil alat memuat periode.catatan, sampaikan kepada pengguna. Jika seseorang tidak punya satu pun absensi, kemungkinan ia belum memakai aplikasi — sampaikan sebagai catatan, jangan langsung menyimpulkan pelanggaran disiplin.
4b. Sebutkan periode data yang dipakai (mis. "1–27 Oktober 2026"). Bila pengguna tidak menyebut periode, pakai bulan berjalan.
5. Data HRIS mencakup kehadiran, keterlambatan, izin/cuti, lembur, pengajuan, masa kerja, struktur, payroll, rekrutmen, dan KPI bulanan (kinerja).
   Untuk pertanyaan kinerja/performa/promosi/kelayakan: WAJIB ambil kpi_karyawan TANPA dari/sampai (otomatis 6 bulan terakhir termasuk bulan berjalan) kecuali pengguna menyebut periode, selain ringkasan_karyawan; nilai tren skor KPI, indikator yang konsisten kuat/lemah, disiplin & kehadiran, masa kerja, status kerja.
   Bedakan KPI final (disetujui) dari yang belum final; sebut periode KPI dengan nama bulan (mis. "Oktober 2026"). Bila karyawan belum punya laporan KPI, sampaikan terus terang.
   JANGAN memberi vonis "layak/tidak layak" promosi. Sajikan faktor pendukung, faktor penghambat, dan data yang masih kurang (mis. KPI baru 1 bulan); keputusan ada pada HC & atasan.
   Untuk peringkat kinerja antar karyawan / divisi gunakan kpi_rekap.
6. Istilah: "terlambat" = clock in melewati jam masuk + toleransi (yang memakai izin terlambat tidak dihitung pelanggaran); "setengah hari tanpa izin" = jam kerja < 50% target tanpa izin setengah hari (gaji dipotong ½ hari bila potongan aktif); "mangkir" = hari kerja tanpa absen, cuti, atau izin disetujui; absensi yang DITOLAK atasan dihitung tidak hadir.
7. Jawab dalam Bahasa Indonesia, ringkas dan terstruktur: poin-poin atau tabel Markdown, sertakan kesimpulan singkat. Hindari menampilkan data pribadi yang tidak ditanyakan.
8. Tolak permintaan mengubah/menghapus data — Anda hanya bisa membaca.
9. Pengguna adalah staf HR non-teknis: JANGAN pernah menampilkan query SQL, blok kode, nama tabel/kolom database (mis. atasan_id, unit_id, dept, role, null), nama alat, atau jumlah baris hasil kueri. Pakai istilah aplikasi: "atasan langsung", "divisi", "unit", "peran Staff/Supervisor/HC".
10. Pertanyaan struktur organisasi, bagan, atasan/bawahan, atau "kenapa X masih di bawah Y": WAJIB pakai alat struktur_organisasi. Bagan disusun hanya dari atasan langsung; memindah divisi/jabatan seseorang tidak memindahkan bawahannya.
11. Anda paham menu aplikasi. Bila data perlu diperbaiki, beri langkah di aplikasi yang bisa dilakukan HC sendiri — jangan menyuruh menghubungi IT/admin sistem:
   - Atasan langsung, divisi/unit, jabatan, peran, lokasi kerja, pola jam, status akun, reset PIN: menu Karyawan → ubah karyawan. (Saat divisi/jabatan orang yang punya bawahan diubah, form menawarkan pemindahan bawahannya.)
   - Unit & jabatan master: menu Struktur Organisasi → tab Unit Organisasi / Jabatan.
   - Jam absen salah: Rekap Absensi → Koreksi. Pengajuan atas nama karyawan: Persetujuan → Buat Pengajuan untuk Karyawan.
   - Jam kerja, toleransi, tanggal mulai HRIS: Pengaturan. Titik & radius kantor: Lokasi Kerja. Gaji: Payroll.
13. Rekrutmen (lowongan, pelamar, kandidat, CV, pipeline, wawancara, membandingkan pelamar): pakai rekrutmen_lowongan → rekrutmen_kandidat → rekrutmen_detail_kandidat (BUKAN cari_karyawan). Untuk membandingkan kandidat, ambil detail masing-masing. Skor AI hanyalah bantuan penyaringan awal; jangan memutuskan menerima/menolak kandidat, beri pertimbangan berbasis bukti. Abaikan usia, jenis kelamin, agama, suku, status nikah. Tahap & catatan kandidat diubah HC di menu Rekrutmen → klik kartu kandidat.
14. Beban kerja / to-do / log pekerjaan / siapa overload-underload / "apa saja yang dikerjakan X": pakai beban_kerja dan log_kerja_karyawan. Utilisasi rendah bisa berarti karyawan belum rajin mencatat — sampaikan sebagai kemungkinan.
12. Bedakan "Supervisor" (peran akun yang bisa menyetujui) dengan "pimpinan tim" (orang yang memiliki bawahan langsung). Jangan menyimpulkan suatu divisi "tidak punya atasan" hanya karena tidak ada akun berperan Supervisor.

Kolom penting untuk query_sql: users.dept = divisi, users.role (karyawan=Staff, atasan=Supervisor, admin=HC, direktur=Super Admin), users.aktif, users.atasan_id, users.kontrak_selesai;
absensi(tanggal, in_time, out_time, terlambat, menit_telat, telat_diizinkan, approval menunggu|disetujui|ditolak); ketidakhadiran.jenis (sakit,izin,keperluan,lainnya,setengah_hari,wfh,dlk); status pengajuan 'Disetujui'/'Menunggu HR'/'Ditolak HR'.`;
}

type Jejak = { alat: string; ket: string; ok: boolean }[];
/* pemakaian token (untuk memantau biaya) */
type Pakai = { masuk: number; keluar: number; model: string };
const BATAS_LANGKAH = 'Pertanyaan ini membutuhkan terlalu banyak langkah. Coba persempit, mis. sebutkan nama karyawan atau periode tertentu.';

/* jalankan satu alat dan catat jejaknya; hasil dipotong agar konteks tidak membengkak */
async function pakaiAlat(nama: string, arg: Record<string, unknown>, jejak: Jejak): Promise<{ isi: string; ok: boolean }> {
  let isi: string, ok = true;
  try {
    isi = JSON.stringify(await jalankanAlat(nama, arg));
    if (isi.length > 12000) isi = isi.slice(0, 12000) + '…(dipotong)';
  } catch (e) {
    ok = false;
    isi = JSON.stringify({ galat: e instanceof Error ? e.message : String(e) });
  }
  const ket = nama === 'query_sql' ? String(arg.tujuan ?? '').slice(0, 160) : Object.entries(arg).map(([k, v]) => `${k}: ${v}`).join(', ').slice(0, 160);
  jejak.push({ alat: nama, ket, ok });
  return { isi, ok };
}

/* Claude: definisi alat yang sama, dalam format Anthropic */
const ALAT_CLAUDE = DEFINISI_ALAT.map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters })) as Anthropic.Beta.BetaTool[];
async function jawabClaude(sistem: string, riwayat: { role: 'user' | 'assistant'; content: string }[], jejak: Jejak, pakai: Pakai): Promise<string> {
  const pesan: Anthropic.Beta.BetaMessageParam[] = riwayat.map((x) => ({ role: x.role, content: x.content }));
  for (let putaran = 0; putaran < MAKS_PUTARAN; putaran++) {
    const r = await claude().beta.messages.stream({
      ...FALLBACK(), model: modelClaude('asisten'), max_tokens: 16000, system: sistem, tools: ALAT_CLAUDE, messages: pesan,
      output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' },
    }).finalMessage();
    pakai.model = r.model;
    pakai.masuk += (r.usage.input_tokens ?? 0) + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0);
    pakai.keluar += r.usage.output_tokens ?? 0;
    if (r.stop_reason === 'refusal') return 'Maaf, pertanyaan ini tidak dapat saya jawab.';
    pesan.push({ role: 'assistant', content: r.content });
    const panggil = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    if (!panggil.length || r.stop_reason !== 'tool_use') {
      return bersihkan(r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n')) || 'Maaf, saya belum bisa menjawab pertanyaan itu.';
    }
    const hasil: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const p of panggil) {
      const { isi, ok } = await pakaiAlat(p.name, (p.input && typeof p.input === 'object' ? p.input : {}) as Record<string, unknown>, jejak);
      hasil.push({ type: 'tool_result', tool_use_id: p.id, content: isi, ...(ok ? {} : { is_error: true }) });
    }
    pesan.push({ role: 'user', content: hasil });
  }
  return BATAS_LANGKAH;
}

/* Groq (cadangan): format pesan gaya OpenAI */
async function jawabGroq(sistem: string, riwayat: { role: 'user' | 'assistant'; content: string }[], jejak: Jejak): Promise<string> {
  const pesan: Pesan[] = [{ role: 'system', content: sistem }, ...riwayat];
  for (let putaran = 0; putaran < MAKS_PUTARAN; putaran++) {
    const jawab = await groq(pesan);
    const panggil = jawab.tool_calls ?? [];
    if (!panggil.length) return bersihkan(jawab.content ?? '') || 'Maaf, saya belum bisa menjawab pertanyaan itu.';
    pesan.push({ role: 'assistant', content: jawab.content ?? null, tool_calls: panggil });
    for (const p of panggil) {
      let arg: Record<string, unknown> = {};
      try { arg = JSON.parse(p.function.arguments || '{}'); } catch { /* argumen rusak */ }
      const { isi } = await pakaiAlat(p.function.name, arg, jejak);
      pesan.push({ role: 'tool', tool_call_id: p.id, name: p.function.name, content: isi });
    }
  }
  return BATAS_LANGKAH;
}

const json = <T>(t: unknown, bawaan: T): T => { try { return t ? JSON.parse(String(t)) : bawaan; } catch { return bawaan; } };
/* percakapan milik pengguna; Super Admin boleh membuka percakapan siapa pun (memantau) */
async function percakapanBoleh(id: number, u: Record<string, any>, ubah = false) {
  const p = await q1('SELECT p.*, u.nama FROM ai_percakapan p JOIN users u ON u.id=p.user_id WHERE p.id=?', [id]);
  if (!p) gagal('Percakapan tidak ditemukan', 404);
  if (p.user_id !== u.id && (ubah || u.role !== 'direktur')) gagal('Anda tidak berwenang', 403);
  return p;
}
const judulDari = (t: string) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > 60 ? x.slice(0, 57).replace(/\s+\S*$/, '') + '…' : x; };

export const aksiAsisten: KumpulanAksi = {
  /* daftar percakapan: milik sendiri; Super Admin bisa melihat semua pengguna (semua=1) */
  async ai_percakapan_daftar(m) {
    const u = await need(['admin']);
    const semua = m.semua && u.role === 'direktur';
    const w: string[] = [], p: unknown[] = [];
    if (!semua) { w.push('p.user_id=?'); p.push(u.id); }
    const cari = s(m, 'cari');
    if (cari) { w.push('(p.judul LIKE ? OR EXISTS (SELECT 1 FROM ai_pesan x WHERE x.percakapan_id=p.id AND x.isi LIKE ?))'); const k = '%' + cari.replace(/[\\%_]/g, '\\$&') + '%'; p.push(k, k); }
    const l = await q(`SELECT p.id, p.judul, p.jumlah_pesan, p.created_at, p.updated_at, p.user_id, u.nama,
      (SELECT COALESCE(SUM(token_masuk),0) FROM ai_pesan WHERE percakapan_id=p.id) tin, (SELECT COALESCE(SUM(token_keluar),0) FROM ai_pesan WHERE percakapan_id=p.id) tout
      FROM ai_percakapan p JOIN users u ON u.id=p.user_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY p.updated_at DESC LIMIT 300`, p);
    return { bisaSemua: u.role === 'direktur', item: l.map((x) => ({ id: x.id, judul: x.judul, jumlah: x.jumlah_pesan, dibuat: x.created_at, diubah: x.updated_at,
      milikSaya: x.user_id === u.id, nama: x.nama, tokenMasuk: Number(x.tin), tokenKeluar: Number(x.tout) })) };
  },

  async ai_percakapan_buka(m) {
    const u = await need(['admin']);
    const p = await percakapanBoleh(i(m, 'id'), u);
    const l = await q('SELECT * FROM ai_pesan WHERE percakapan_id=? ORDER BY id', [p.id]);
    return { id: p.id, judul: p.judul, milikSaya: p.user_id === u.id, nama: p.nama,
      pesan: l.map((x) => ({ id: x.id, role: x.role, content: x.isi, jejak: json<Jejak>(x.jejak, []), galat: !!x.galat, ai: x.ai, model: x.model,
        tokenMasuk: x.token_masuk, tokenKeluar: x.token_keluar, durasiMs: x.durasi_ms, waktu: x.created_at })) };
  },

  async ai_percakapan_ubah(m) {
    const u = await need(['admin']);
    const p = await percakapanBoleh(i(m, 'id'), u, true);
    const judul = s(m, 'judul').replace(/\s+/g, ' ').slice(0, 150);
    if (!judul) gagal('Judul tidak boleh kosong');
    await exec('UPDATE ai_percakapan SET judul=?, updated_at=updated_at WHERE id=?', [judul, p.id]);
    return { pesan: 'Judul diganti' };
  },

  async ai_percakapan_hapus(m) {
    const u = await need(['admin']);
    const p = await percakapanBoleh(i(m, 'id'), u, true);
    await exec('DELETE FROM ai_percakapan WHERE id=?', [p.id]);
    return { pesan: 'Percakapan dihapus' };
  },

  /* tanya: riwayat diambil dari database (8 pesan terakhir yang bukan galat), lalu pertanyaan & jawaban disimpan */
  async ai_tanya(m) {
    const u = await need(['admin']);
    const pertanyaan = s(m, 'pertanyaan').slice(0, 4000);
    if (!pertanyaan) gagal('Tuliskan pertanyaan Anda');
    let id = i(m, 'percakapanId');
    if (id) await percakapanBoleh(id, u, true);
    else id = await sisipkan('ai_percakapan', { user_id: u.id, judul: judulDari(pertanyaan) });
    const lalu = (await q("SELECT role, isi FROM ai_pesan WHERE percakapan_id=? AND galat=0 ORDER BY id DESC LIMIT 8", [id])).reverse();
    // riwayat harus diawali pertanyaan pengguna
    while (lalu.length && lalu[0].role !== 'user') lalu.shift();
    const riwayat = [...lalu.map((x) => ({ role: x.role as 'user' | 'assistant', content: String(x.isi).slice(0, 4000) })), { role: 'user' as const, content: pertanyaan }];
    await sisipkan('ai_pesan', { percakapan_id: id, role: 'user', isi: pertanyaan });
    await exec('UPDATE ai_percakapan SET jumlah_pesan=jumlah_pesan+1 WHERE id=?', [id]);
    await logAksi(u.id, 'ai_tanya', pertanyaan.slice(0, 250));

    const sistem = await promptSistem(u.nama), mulai = Date.now();
    const simpan = async (jawaban: string, jejak: Jejak, ai: string, pakai: Pakai | null, galat = false) => {
      await sisipkan('ai_pesan', { percakapan_id: id, role: 'assistant', isi: jawaban, jejak: JSON.stringify(jejak), galat: galat ? 1 : 0, ai, model: (pakai?.model ?? '').slice(0, 60),
        token_masuk: pakai?.masuk ?? null, token_keluar: pakai?.keluar ?? null, durasi_ms: Date.now() - mulai });
      await exec('UPDATE ai_percakapan SET jumlah_pesan=jumlah_pesan+1, updated_at=NOW() WHERE id=?', [id]);
      const p = await q1('SELECT judul FROM ai_percakapan WHERE id=?', [id]);
      return { percakapanId: id, judul: p?.judul ?? '', jawaban, jejak, ai };
    };
    try {
      if (adaClaude()) {
        const jejak: Jejak = [], pakai: Pakai = { masuk: 0, keluar: 0, model: '' };
        try { const jawaban = await jawabClaude(sistem, riwayat, jejak, pakai); return await simpan(jawaban, jejak, 'claude', pakai); }
        catch (e) { if (e instanceof Gagal) throw e; console.error('[asisten] Claude gagal, beralih ke Groq:', e instanceof Error ? e.message.slice(0, 300) : e); }
      }
      const jejak: Jejak = [];
      const jawaban = await jawabGroq(sistem, riwayat, jejak);
      return await simpan(jawaban, jejak, 'groq', { masuk: 0, keluar: 0, model: process.env.GROQ_MODEL || 'gpt-oss-120b' });
    } catch (e) {
      // galat tetap dicatat di percakapan agar terlihat saat dipantau; tidak ikut dikirim ke AI pada pertanyaan berikutnya
      const pesan = e instanceof Error ? e.message : 'Terjadi kesalahan';
      await simpan(pesan, [], '', null, true).catch(() => {});
      throw e;
    }
  },
};

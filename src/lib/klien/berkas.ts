'use client';
/* Membaca berkas dari input di browser. Foto dikompres di HP sebelum dikirim (hemat kuota). */
export interface BerkasDibaca { nama: string; data: string; jenis: 'pdf' | 'foto' }

export function bacaBerkas(file: File | undefined, maxDim = 1600): Promise<BerkasDibaca> {
  return new Promise((ok, gagal) => {
    if (!file) return gagal(new Error('Tidak ada berkas'));
    if (file.size > 12 * 1024 * 1024) return gagal(new Error('Berkas lebih dari 12 MB'));
    const fr = new FileReader();
    fr.onerror = () => gagal(new Error('Gagal membaca berkas'));
    if (file.type === 'application/pdf') {
      if (file.size > 5 * 1024 * 1024) return gagal(new Error('PDF maksimal 5 MB'));
      fr.onload = () => ok({ nama: file.name, data: String(fr.result), jenis: 'pdf' });
      fr.readAsDataURL(file);
      return;
    }
    if (!/^image\//.test(file.type)) return gagal(new Error('Gunakan foto (JPG/PNG) atau PDF'));
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const r = Math.min(1, maxDim / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
        const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
        ok({ nama: file.name.replace(/\.\w+$/, '') + '.jpg', data: cv.toDataURL('image/jpeg', 0.82), jenis: 'foto' });
      };
      img.onerror = () => gagal(new Error('Gambar tidak dapat dibaca'));
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}
/* logo / favicon: transparansi dipertahankan */
export function berkasPng(file: File | undefined, maxDim: number): Promise<string> {
  return new Promise((ok, gagal) => {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) return gagal(new Error('Gunakan gambar PNG, JPG, atau WebP'));
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const r = Math.min(1, maxDim / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
        cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
        ok(cv.toDataURL('image/png'));
      };
      img.onerror = () => gagal(new Error('Gambar tidak dapat dibaca'));
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

/* Lampiran bukti (foto / PDF) siap kirim. Foto langsung dari kamera HP sering 5–15 MB: dikecilkan otomatis di browser
   (maks. 2000 px, JPEG) sampai di bawah ~4,5 MB, jadi tidak ditolak batas 5 MB server dan hemat kuota.
   PDF tidak bisa dikecilkan di browser, tetap maksimal 5 MB. */
export const MAKS_FOTO_ASLI = 30 * 1024 * 1024, MAKS_LAMPIRAN_KIRIM = 5 * 1024 * 1024;
const BATAS_HASIL = 4.5 * 1024 * 1024, TARGET_FOTO = 1.5 * 1024 * 1024;
export const ukuranDataUrl = (d: string) => Math.floor((d.length - d.indexOf(',') - 1) * 3 / 4);
/* dipakai saat memilih berkas: pesan galat bila berkas pasti ditolak, null bila boleh */
export function cekLampiran(f: File): string | null {
  const foto = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
  if (foto) return f.size > MAKS_FOTO_ASLI ? `${f.name} lebih dari 30 MB` : null;
  return f.size > MAKS_LAMPIRAN_KIRIM ? `${f.name} lebih dari 5 MB (PDF tidak bisa dikecilkan otomatis)` : null;
}
const bacaDataUrl = (f: Blob) => new Promise<string>((ok, gagal) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => gagal(new Error('Gagal membaca berkas')); r.readAsDataURL(f); });
const muatGambar = (src: string) => new Promise<HTMLImageElement>((ok, gagal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => gagal(new Error('x')); i.src = src; });
export async function siapkanLampiran(f: File): Promise<{ nama: string; data: string }> {
  const asli = await bacaDataUrl(f);
  const foto = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
  if (!foto) {
    if (f.size > MAKS_LAMPIRAN_KIRIM) throw new Error(`${f.name} lebih dari 5 MB (PDF tidak bisa dikecilkan otomatis)`);
    return { nama: f.name, data: asli };
  }
  // foto kecil (≤ 1,5 MB) dikirim apa adanya agar tetap tajam
  if (f.size <= 1.5 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(f.type)) return { nama: f.name, data: asli };
  let img: HTMLImageElement;
  try { img = await muatGambar(asli); }
  catch {
    if (f.size <= MAKS_LAMPIRAN_KIRIM && /^image\/(jpeg|png|webp)$/.test(f.type)) return { nama: f.name, data: asli };
    throw new Error(`${f.name} tidak bisa dibuka browser (mis. format HEIC). Atur kamera ke "Paling Kompatibel"/JPG, atau kirim tangkapan layar fotonya.`);
  }
  // target ≤ 1,5 MB agar cepat terkirim lewat sinyal HP; teks nota/chat tetap terbaca di 1600–2000 px
  let data = '';
  for (const [dim, q] of [[2000, 0.82], [1600, 0.78], [1400, 0.7], [1200, 0.62], [1000, 0.55]] as const) {
    const r = Math.min(1, dim / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * r)); cv.height = Math.max(1, Math.round(img.naturalHeight * r));
    const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
    data = cv.toDataURL('image/jpeg', q);
    if (ukuranDataUrl(data) <= TARGET_FOTO) break;
  }
  if (ukuranDataUrl(data) > BATAS_HASIL) throw new Error(`${f.name} terlalu besar meski sudah dikecilkan`);
  return { nama: f.name.replace(/\.\w+$/, '') + '.jpg', data };
}

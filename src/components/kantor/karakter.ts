/* Karakter 3D bergaya chibi untuk Kantor AI: dibangun dari primitif three.js (tanpa model eksternal) agar ringan
   dan bisa dikustom: warna kulit, gaya & warna rambut (termasuk hijab), warna baju & celana, aksesori, tinggi badan.
   Pose: berdiri · duduk · mengetik · jalan · tidur. */
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

export type Avatar = { kulit: string; rambut: string; warnaRambut: string; baju: string; celana: string; aksesori: string; tinggi: number };
export type Pose = 'berdiri' | 'duduk' | 'mengetik' | 'jalan' | 'tidur';
/* ekspresi dari beban kerja minggu ini: optimal = senang, overload = stres, underload = sedih/bosan */
export type Suasana = '' | 'senang' | 'stres' | 'sedih';
const EMOTE: Record<string, string[]> = { senang: ['😊', '🎵', '✨', '😄'], stres: ['💢', '😵‍💫', '🔥', '😫'], sedih: ['😔', '🌧️', '💤', '😞'] };
export const PILIHAN_KULIT = ['#f8dcc0', '#efc49c', '#dca978', '#c18a5a', '#9a6440', '#6b4428'];
export const PILIHAN_RAMBUT = ['#1c1917', '#3b2a1e', '#5a3a22', '#8b5a2b', '#c08a4a', '#e0c07a', '#9ca3af', '#f5f5f4'];
export const PILIHAN_HIJAB = ['#1e3a5f', '#0f766e', '#7c2d43', '#a16207', '#e7dcc8', '#6d28d9', '#be185d', '#111827', '#475569', '#f8fafc'];
export const PILIHAN_BAJU = ['#2563eb', '#0ea5e9', '#14b8a6', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#db2777', '#7c3aed', '#334155', '#f8fafc', '#a16207'];
export const PILIHAN_CELANA = ['#1f2937', '#374151', '#1e3a8a', '#3f3f46', '#78350f', '#57534e', '#0f172a', '#e5e7eb'];
export const GAYA_RAMBUT: [string, string][] = [['pendek', 'Pendek'], ['rapi', 'Rapi'], ['jabrik', 'Jabrik'], ['keriting', 'Keriting'], ['panjang', 'Panjang'],
  ['kuncir', 'Kuncir'], ['sanggul', 'Sanggul'], ['hijab', 'Hijab'], ['botak', 'Botak']];
export const AKSESORI: [string, string][] = [['', 'Tidak ada'], ['kacamata', 'Kacamata'], ['topi', 'Topi'], ['headset', 'Headset'], ['dasi', 'Dasi']];

const acak = (id: number, n: number, garam: number) => (((id + 7) * 2654435761 + garam * 40503) >>> 0) % n;
/* tampilan bawaan yang stabil per karyawan; baju mengikuti warna divisi agar satu ruangan tampak kompak */
export function avatarBawaan(id: number, warnaDivisi: string, jk = ''): Avatar {
  // gaya rambut bawaan mengikuti jenis kelamin (data HRIS); bila tidak diketahui, campuran netral
  const gaya = jk === 'P' ? ['hijab', 'panjang', 'hijab', 'kuncir', 'sanggul', 'hijab', 'panjang']
    : jk === 'L' ? ['pendek', 'rapi', 'jabrik', 'pendek', 'keriting', 'rapi', 'pendek'] : ['pendek', 'rapi', 'jabrik', 'pendek', 'panjang', 'kuncir', 'keriting'];
  const rambut = gaya[acak(id, gaya.length, 2)];
  return { kulit: PILIHAN_KULIT[acak(id, 4, 1) + 1], rambut, warnaRambut: rambut === 'hijab' ? PILIHAN_HIJAB[acak(id, 7, 3)] : PILIHAN_RAMBUT[acak(id, 4, 3)],
    baju: warnaDivisi, celana: PILIHAN_CELANA[acak(id, 4, 4)], aksesori: acak(id, 6, 5) === 0 ? 'kacamata' : jk === 'L' && acak(id, 9, 6) === 0 ? 'dasi' : '', tinggi: jk === 'P' ? 0.96 : jk === 'L' ? 1.03 : 1 };
}
export const lengkapiAvatar = (a: Partial<Avatar> | null | undefined, bawaan: Avatar): Avatar => ({ ...bawaan, ...(a ?? {}) });

/* bahan & bentuk dipakai bersama antar karakter (hemat memori GPU) */
const BAHAN = new Map<string, THREE.MeshLambertMaterial>();
export function bahan(warna: string, emisi?: string): THREE.MeshLambertMaterial {
  const k = warna + (emisi ?? '');
  let m = BAHAN.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: warna, ...(emisi ? { emissive: emisi } : {}) }); BAHAN.set(k, m); }
  return m;
}
const BENTUK = new Map<string, THREE.BufferGeometry>();
function bentuk(k: string, buat: () => THREE.BufferGeometry) { let g = BENTUK.get(k); if (!g) { g = buat(); BENTUK.set(k, g); } return g; }
const G = {
  kaki: () => bentuk('kaki', () => new THREE.BoxGeometry(0.15, 0.42, 0.17).translate(0, -0.21, 0)),
  sepatu: () => bentuk('sepatu', () => new THREE.BoxGeometry(0.16, 0.08, 0.24).translate(0, -0.42, 0.03)),
  badan: () => bentuk('badan', () => new THREE.CapsuleGeometry(0.2, 0.2, 4, 12).scale(1.05, 1, 0.68)),
  lengan: () => bentuk('lengan', () => new THREE.CapsuleGeometry(0.062, 0.24, 4, 8).translate(0, -0.17, 0)),
  tangan: () => bentuk('tangan', () => new THREE.SphereGeometry(0.068, 10, 8).translate(0, -0.36, 0)),
  kepala: () => bentuk('kepala', () => new THREE.SphereGeometry(0.27, 22, 16).scale(1, 0.94, 0.96)),
  mata: () => bentuk('mata', () => new THREE.SphereGeometry(0.032, 8, 6).scale(1, 1.25, 0.6)),
  topiRambut: () => bentuk('topiRambut', () => new THREE.SphereGeometry(0.287, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
  bola: () => bentuk('bola', () => new THREE.SphereGeometry(1, 12, 10)),
  kotak: () => bentuk('kotak', () => new THREE.BoxGeometry(1, 1, 1)),
  kerucut: () => bentuk('kerucut', () => new THREE.ConeGeometry(0.06, 0.16, 6)),
  cincin: () => bentuk('cincin', () => new THREE.TorusGeometry(0.052, 0.012, 6, 16)),
  silinder: () => bentuk('silinder', () => new THREE.CylinderGeometry(1, 1, 1, 18)),
  busur: () => bentuk('busur', () => new THREE.TorusGeometry(0.3, 0.022, 6, 20, Math.PI)),
  senyum: () => bentuk('senyum', () => new THREE.TorusGeometry(0.06, 0.014, 6, 14, Math.PI)),
};
function jala(g: THREE.BufferGeometry, m: THREE.Material, bayangan = true) {
  const x = new THREE.Mesh(g, m); x.castShadow = bayangan; return x;
}

export class Karakter {
  root = new THREE.Group();
  private badan = new THREE.Group();
  private kakiK = new THREE.Group(); private kakiKa = new THREE.Group();
  private lenganK = new THREE.Group(); private lenganKa = new THREE.Group();
  private kepala = new THREE.Group();
  pose: Pose = 'berdiri';
  suasana: Suasana = '';
  bicara = false;                     // sedang mengobrol: tangan bergerak, kepala mengangguk, balon 💬
  emotePaksa = '';                    // emote sementara dari adegan (mis. 💬 saat diskusi), mengalahkan emote suasana
  emoteEl = document.createElement('div');           // balon emoji (HTML, ukuran tetap di layar)
  private emote: CSS2DObject;
  private emoteKini = '';
  private keringat = new THREE.Group();
  private fase = Math.random() * 10;
  private tengok = 0; private tengokTarget = 0; private tengokWaktu = 0;

  constructor(public avatar: Avatar) {
    this.root.add(this.badan);
    this.emoteEl.className = 'ka-emote';
    this.emote = new CSS2DObject(this.emoteEl); this.emote.position.set(0.5, 1.5, 0); this.emote.visible = false;
    this.root.add(this.emote);
    this.bangun();
  }
  setSuasana(s: Suasana) { if (s !== this.suasana) { this.suasana = s; this.bangun(); } }
  /* bangun ulang bagian tubuh sesuai avatar (dipanggil juga saat tampilan diubah) */
  bangun() {
    const a = this.avatar;
    this.badan.clear(); this.kakiK.clear(); this.kakiKa.clear(); this.lenganK.clear(); this.lenganKa.clear(); this.kepala.clear();
    const kulit = bahan(a.kulit), baju = bahan(a.baju), celana = bahan(a.celana), rambut = bahan(a.warnaRambut), gelap = bahan('#1f2937');
    for (const [kaki, x] of [[this.kakiK, -0.1], [this.kakiKa, 0.1]] as const) {
      kaki.position.set(x, 0.46, 0);
      kaki.add(jala(G.kaki(), celana), jala(G.sepatu(), gelap));
      this.badan.add(kaki);
    }
    const tubuh = jala(G.badan(), baju); tubuh.position.y = 0.7; this.badan.add(tubuh);
    if (a.aksesori === 'dasi') {
      const d = jala(G.kotak(), bahan('#b91c1c'), false); d.scale.set(0.06, 0.24, 0.02); d.position.set(0, 0.74, 0.145); this.badan.add(d);
    }
    for (const [l, x] of [[this.lenganK, -0.27], [this.lenganKa, 0.27]] as const) {
      l.position.set(x, 0.86, 0);
      l.add(jala(G.lengan(), baju), jala(G.tangan(), kulit));
      this.badan.add(l);
    }
    this.kepala.position.y = 0.93;
    // wajah memerah saat stres
    const wajahM = this.suasana === 'stres' ? bahan(a.kulit, '#7a1212') : kulit;
    const kp = jala(G.kepala(), wajahM); kp.position.y = 0.26; this.kepala.add(kp);
    const hijab = a.rambut === 'hijab';
    for (const x of [-0.09, 0.09]) {
      const m = jala(G.mata(), bahan('#111827'), false); m.position.set(x, 0.27, hijab ? 0.262 : 0.25); this.kepala.add(m);
    }
    const pipi = bahan(this.suasana === 'senang' ? '#fb7185' : this.suasana === 'stres' ? '#ef4444' : '#f9a8a8');
    for (const x of [-0.15, 0.15]) {
      const p = jala(G.bola(), pipi, false); p.scale.set(0.035, 0.022, 0.01); p.position.set(x, 0.2, hijab ? 0.252 : 0.235); this.kepala.add(p);
    }
    this.rambut(rambut, wajahM);
    this.aksesori();
    this.mulut(hijab);
    this.badan.add(this.kepala);
    this.root.scale.setScalar(a.tinggi || 1);
  }
  private rambut(m: THREE.Material, kulit: THREE.Material) {
    const g = this.avatar.rambut, k = this.kepala;
    const tutup = (miring = -0.32) => { const t = jala(G.topiRambut(), m); t.position.y = 0.27; t.rotation.x = miring; k.add(t); return t; };
    const bola = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const b = jala(G.bola(), m); b.scale.set(r * sx, r * sy, r * sz); b.position.set(x, y, z); k.add(b); return b; };
    if (g === 'botak') return;
    if (g === 'hijab') {
      bola(0.3, 0, 0.27, -0.015, 1, 1.02, 1);                     // kerudung menutup kepala
      const wajah = jala(G.bola(), kulit); wajah.scale.set(0.19, 0.2, 0.1); wajah.position.set(0, 0.25, 0.2); k.add(wajah);
      const jubah = jala(G.silinder(), m); jubah.scale.set(0.3, 0.2, 0.26); jubah.position.y = 0.03; k.add(jubah);   // menjuntai ke bahu
      const kain = jala(G.bola(), m); kain.scale.set(0.27, 0.16, 0.2); kain.position.set(0, -0.05, 0.05); k.add(kain);
      return;
    }
    tutup(g === 'rapi' ? -0.2 : -0.32);
    if (g === 'rapi') { const p = jala(G.kotak(), m); p.scale.set(0.2, 0.06, 0.24); p.position.set(0.12, 0.47, 0.05); p.rotation.z = -0.35; k.add(p); }
    if (g === 'jabrik') for (const [x, z, rz, rx] of [[0, 0.08, 0, 0.5], [-0.12, 0, 0.5, 0.2], [0.12, 0, -0.5, 0.2], [0, -0.1, 0, -0.4], [-0.08, 0.14, 0.3, 0.8], [0.08, 0.14, -0.3, 0.8]]) {
      const c = jala(G.kerucut(), m); c.position.set(x, 0.53, z); c.rotation.set(rx, 0, rz); k.add(c);
    }
    if (g === 'keriting') for (let n = 0; n < 9; n++) { const a = (n / 9) * Math.PI * 2; bola(0.085, Math.cos(a) * 0.2, 0.44 + (n % 2) * 0.04, Math.sin(a) * 0.2 - 0.03); }
    if (g === 'panjang') { const b = jala(G.kotak(), m); b.scale.set(0.5, 0.48, 0.14); b.position.set(0, 0.16, -0.17); k.add(b); bola(0.1, -0.24, 0.12, 0.02, 0.6, 1.8, 0.8); bola(0.1, 0.24, 0.12, 0.02, 0.6, 1.8, 0.8); }
    if (g === 'kuncir') { bola(0.11, 0, 0.34, -0.3); const c = jala(G.kotak(), m); c.scale.set(0.09, 0.2, 0.09); c.position.set(0, 0.2, -0.36); c.rotation.x = 0.3; k.add(c); }
    if (g === 'sanggul') bola(0.13, 0, 0.55, -0.12);
  }
  private aksesori() {
    const a = this.avatar.aksesori, k = this.kepala, hijab = this.avatar.rambut === 'hijab';
    if (a === 'kacamata') {
      const m = bahan('#111827');
      for (const x of [-0.09, 0.09]) { const c = jala(G.cincin(), m, false); c.position.set(x, 0.27, hijab ? 0.285 : 0.27); k.add(c); }
      const j = jala(G.kotak(), m, false); j.scale.set(0.07, 0.012, 0.012); j.position.set(0, 0.28, hijab ? 0.285 : 0.27); k.add(j);
    }
    if (a === 'topi') {
      const m = bahan(this.avatar.baju === '#f8fafc' ? '#1e3a8a' : '#f8fafc');
      const t = jala(G.silinder(), m); t.scale.set(0.29, 0.13, 0.29); t.position.y = 0.47; k.add(t);
      const p = jala(G.kotak(), m); p.scale.set(0.3, 0.025, 0.2); p.position.set(0, 0.42, 0.26); k.add(p);
    }
    if (a === 'headset') {
      const m = bahan('#111827');
      const b = jala(G.busur(), m); b.position.y = 0.3; k.add(b);
      for (const x of [-0.29, 0.29]) { const c = jala(G.silinder(), m); c.scale.set(0.07, 0.06, 0.07); c.rotation.z = Math.PI / 2; c.position.set(x, 0.27, 0); k.add(c); }
      const mic = jala(G.kotak(), m, false); mic.scale.set(0.015, 0.015, 0.18); mic.position.set(-0.27, 0.2, 0.1); mic.rotation.y = 0.5; k.add(mic);
    }
  }
  /* mulut & tetesan: senyum (senang), cemberut (sedih/stres), datar (biasa) */
  private mulut(hijab: boolean) {
    const k = this.kepala, z = hijab ? 0.27 : 0.252, gelap = bahan('#7f1d1d'), su = this.suasana;
    if (su === 'senang' || su === 'sedih' || su === 'stres') {
      const m = jala(G.senyum(), gelap, false); m.position.set(0, su === 'senang' ? 0.17 : 0.12, z);
      if (su === 'senang') m.rotation.z = Math.PI;      // busur bawah = senyum
      if (su === 'stres') m.scale.set(0.8, 0.6, 1);
      k.add(m);
    } else { const m = jala(G.kotak(), gelap, false); m.scale.set(0.07, 0.014, 0.01); m.position.set(0, 0.14, z); k.add(m); }
    this.keringat.clear();
    if (su === 'stres') {
      const t = jala(G.bola(), bahan('#7dd3fc', '#0ea5e9'), false); t.scale.set(0.035, 0.05, 0.035); t.position.set(0.25, 0.4, 0.12); this.keringat.add(t);
      const t2 = t.clone(); t2.position.set(-0.26, 0.33, 0.1); this.keringat.add(t2);
    }
    if (su === 'sedih') for (const x of [-0.09, 0.09]) {
      const t = jala(G.bola(), bahan('#93c5fd', '#3b82f6'), false); t.scale.set(0.02, 0.032, 0.02); t.position.set(x, 0.2, z + 0.005); this.keringat.add(t);
    }
    k.add(this.keringat);
  }
  ubahAvatar(a: Avatar) { this.avatar = a; this.bangun(); }

  /* animasi per frame; t = waktu berjalan (detik) */
  perbarui(dt: number, t: number) {
    const f = t * 1 + this.fase;
    const p = this.pose;
    this.badan.rotation.set(0, 0, 0); this.badan.position.set(0, 0, 0);
    // sesekali menoleh agar terlihat hidup
    this.tengokWaktu -= dt;
    if (this.tengokWaktu <= 0) { this.tengokTarget = Math.random() < 0.6 ? 0 : (Math.random() - 0.5) * 1.1; this.tengokWaktu = 2 + Math.random() * 5; }
    this.tengok += (this.tengokTarget - this.tengok) * Math.min(1, dt * 3);
    this.kepala.rotation.set(0, p === 'jalan' ? 0 : this.tengok, 0);
    if (p === 'jalan') {
      const s = Math.sin(t * 9 + this.fase);
      this.kakiK.rotation.x = s * 0.6; this.kakiKa.rotation.x = -s * 0.6;
      this.lenganK.rotation.set(-s * 0.5, 0, 0.08); this.lenganKa.rotation.set(s * 0.5, 0, -0.08);
      this.badan.position.y = Math.abs(Math.cos(t * 9 + this.fase)) * 0.04;
    } else if (p === 'duduk' || p === 'mengetik') {
      this.kakiK.rotation.x = this.kakiKa.rotation.x = -1.45;
      if (p === 'mengetik') {
        this.lenganK.rotation.set(-1.35 + Math.sin(f * 14) * 0.07, 0, 0.12);
        this.lenganKa.rotation.set(-1.35 + Math.sin(f * 14 + 1.7) * 0.07, 0, -0.12);
        this.kepala.rotation.x = 0.08;
      } else {
        this.lenganK.rotation.set(-0.5, 0, 0.12); this.lenganKa.rotation.set(-0.5, 0, -0.12);
      }
      this.badan.position.y = Math.sin(f * 1.6) * 0.006;
    } else if (p === 'tidur') {
      this.kakiK.rotation.x = this.kakiKa.rotation.x = 0;
      this.lenganK.rotation.set(0, 0, 0.1); this.lenganKa.rotation.set(0, 0, -0.1);
      this.badan.rotation.x = -Math.PI / 2; this.badan.position.set(0, 0.62, 0.55);
      this.kepala.rotation.set(0, 0, 0);
    } else {
      this.kakiK.rotation.x = this.kakiKa.rotation.x = 0;
      const s = Math.sin(f * 1.8) * 0.05;
      this.lenganK.rotation.set(s, 0, 0.1); this.lenganKa.rotation.set(-s, 0, -0.1);
      this.badan.position.y = Math.sin(f * 2) * 0.008;
    }
    // ekspresi beban kerja
    const su = this.suasana;
    if (su === 'senang' && p !== 'jalan' && p !== 'tidur') { this.kepala.rotation.z = Math.sin(f * 2.2) * 0.09; this.badan.position.y += Math.abs(Math.sin(f * 3)) * 0.015; }
    if (su === 'stres' && p !== 'tidur') {
      const ledak = Math.sin(t * 0.9 + this.fase) > 0.55;                     // sesekali menggeleng frustrasi
      if (ledak) this.kepala.rotation.y += Math.sin(t * 22) * 0.16;
      this.keringat.position.y = -((t * 0.25 + this.fase) % 0.25);
      if (p === 'mengetik') { this.lenganK.rotation.x += Math.sin(f * 30) * 0.08; this.lenganKa.rotation.x += Math.sin(f * 30 + 1) * 0.08; }
    }
    if (su === 'sedih' && p !== 'tidur' && p !== 'jalan') {
      this.kepala.rotation.x = 0.32;                                          // menunduk lesu
      this.keringat.position.y = -((t * 0.12 + this.fase) % 0.16);
      if (p === 'mengetik') { this.lenganK.rotation.x = -1.2; this.lenganKa.rotation.x = -1.2; }
    }
    if (this.bicara) {
      this.kepala.rotation.x = Math.sin(t * 6 + this.fase) * 0.1;            // mengangguk
      this.lenganKa.rotation.set(-0.9 + Math.sin(t * 5 + this.fase) * 0.35, 0, -0.35 + Math.sin(t * 3) * 0.15);
    }
    // balon emote: 💬 saat diskusi, selain itu bergantian sesuai suasana
    const daftar = this.emotePaksa ? [this.emotePaksa] : su ? EMOTE[su] : [];
    const e = daftar.length ? daftar[Math.floor((t + this.fase * 3) / 2.6) % daftar.length] : '';
    if (e !== this.emoteKini) {
      this.emoteKini = e; this.emote.visible = !!e;
      this.emoteEl.textContent = e;
      this.emoteEl.className = 'ka-emote' + (su ? ' ' + su : '') + (this.emotePaksa ? ' bicara' : '');
    }
    if (this.emote.visible) {
      this.emote.position.y = p === 'tidur' ? 0.9 : 1.5;
      this.emote.position.x = p === 'tidur' ? 0 : 0.5;
    }
  }
}

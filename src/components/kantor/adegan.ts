/* Adegan 3D Kantor AI (three.js). Tata letak dibuat otomatis dari data HRIS:
   - satu ruangan per divisi di kiri-kanan koridor, satu meja per anggota (meja kosong = anggota tidak di kantor)
   - lobi + pojok kopi di ujung barat, ruang meeting di ujung timur (leader rapat berkala, animasi)
   - halte di luar gedung: belum absen · jalan raya di samping gedung: dinas luar kota (dalam mobil)
   - deretan rumah: cuti · sakit · izin · WFH · libur · sudah pulang
   Status karyawan diperbarui berkala tanpa membangun ulang adegan; karakter yang baru absen berjalan dari halte ke mejanya. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { avatarBawaan, bahan, Karakter, lengkapiAvatar, type Avatar, type Suasana } from './karakter';

export type Karyawan = { id: number; nama: string; divisi: string; jabatan: string; leader: boolean; status: string; ket: string;
  masuk: string; pulang: string; telat: boolean; avatar: Partial<Avatar> | null; saya: boolean; beban: string; util: number | null; jk: string };
const POLA_GUDANG = /operasional|posi ?store|gudang|logistik|warehouse/i;
const GUDANG = 3.4;
export const SUASANA_BEBAN: Record<string, Suasana> = { optimal: 'senang', overload: 'stres', underload: 'sedih' };
export type DataKantor = { tanggal: string; jam: string; karyawan: Karyawan[]; aktivitas: { id: number; nama: string; jam: string; teks: string; jenis: string }[]; bolehUbahSemua: boolean };
export type Tema = 'terang' | 'gelap';

export const WARNA_DIVISI = ['#2563eb', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#db2777', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#65a30d', '#9333ea', '#0284c7', '#c2410c', '#be123c'];
export const LABEL_STATUS: Record<string, [string, string]> = {
  kantor: ['Di kantor', '#16a34a'], wfh: ['WFH', '#0891b2'], dlk: ['Dinas luar kota', '#7c3aed'], cuti: ['Cuti', '#ea580c'], sakit: ['Sakit', '#dc2626'],
  izin: ['Izin', '#ca8a04'], libur: ['Libur', '#64748b'], pulang: ['Sudah pulang', '#475569'], belum: ['Belum absen', '#94a3b8'],
};
const RUMAH: [string, string, string, string][] = [
  ['cuti', 'Sedang cuti', '#fed7aa', '#c2410c'], ['sakit', 'Sedang sakit', '#fecaca', '#b91c1c'], ['izin', 'Izin', '#fef08a', '#a16207'],
  ['wfh', 'WFH · kerja dari rumah', '#bae6fd', '#0369a1'], ['libur', 'Libur', '#e2e8f0', '#475569'], ['pulang', 'Sudah pulang', '#ddd6fe', '#5b21b6'],
];
const MEJA_PANJANG = 4, ISI_MEJA = 6, PX = 3.7, SELA = 1.1;   // divisi ≥4 orang memakai meja panjang (maks. 6 orang/meja)
const DX = 2.4, DZ = 2.5, KORIDOR = 1.6, LOBI = 7.5, MEET = 9, LAJU = 1.8;
const RAPAT_PERTAMA = 30, RAPAT_LAMA = 75, RAPAT_JEDA = 240;

type V = { x: number; z: number };
type Ruang = { nama: string; warna: string; anggota: Karyawan[]; x0: number; x1: number; z0: number; z1: number; utara: boolean; pintu: V; gudang: boolean;
  kursi: Kursi[]; meja: { x: number; z: number; pj: number }[]; label?: HTMLDivElement; layar: THREE.Mesh[] };
/* tempat duduk: ry = arah hadap, lorong = jalur x untuk menuju kursi, berdiri = posisi rekan saat diskusi */
type Kursi = V & { mejaX: number; mejaZ: number; ry: number; lorong: number; berdiri: V };
type Ent = { k: Karakter; d: Karyawan; el: HTMLDivElement; lbl: CSS2DObject; kunci: string;
  jalur: V[] | null; saatTiba: (() => void) | null; tunggu: number; kegiatan: '' | 'rapat' | 'kopi' | 'masuk' | 'diskusi'; tempat: string; mobil?: THREE.Group; mobilLaju?: number; mobilArah?: number };

const UNIT = new THREE.BoxGeometry(1, 1, 1), SIL = new THREE.CylinderGeometry(1, 1, 1, 20), BOLA = new THREE.SphereGeometry(1, 14, 10), KERUCUT = new THREE.ConeGeometry(1, 1, 4);
const CAKRAM = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
let teksturSinar: THREE.CanvasTexture | null = null;
const sinarLembut = () => {
  if (teksturSinar) return teksturSinar;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  teksturSinar = new THREE.CanvasTexture(c); teksturSinar.colorSpace = THREE.SRGBColorSpace;
  return teksturSinar;
};
const bahanKolam = new Map<string, THREE.MeshBasicMaterial>();
const campur = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const namaPendek = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 2 ? `${p[0]} ${p[1]}` : n; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class Adegan {
  private renderer: THREE.WebGLRenderer;
  private label: CSS2DRenderer;
  private scene = new THREE.Scene();
  private cam: THREE.OrthographicCamera;
  private kontrol: OrbitControls;
  private jam = new THREE.Clock();
  private raf = 0;
  private ro: ResizeObserver;
  private gedung = new THREE.Group();
  private luar = new THREE.Group();
  private ent = new Map<number, Ent>();
  private ruang: Ruang[] = [];
  private tandaGedung = '';
  private tandaLuar = '';
  private batas = { xb: 0, zn: 0, zs: 0, xr: 0, hx: 0 };
  private hemi: THREE.HemisphereLight;
  private mentari: THREE.DirectionalLight;
  private tema: Tema = 'terang';
  private bahanTema: Record<string, THREE.MeshLambertMaterial> = {};
  private kaca = new THREE.MeshLambertMaterial({ color: '#bfdbfe', transparent: true, opacity: 0.22, depthWrite: false });
  private cincin: THREE.Mesh;
  private pilihan: number | null = null;
  private tv?: { kanvas: HTMLCanvasElement; tekstur: THREE.CanvasTexture };
  private tempatRapat: (V & { ry: number })[] = [];
  private rapat: { mulai: number; selesai: number; ids: number[] } | null = null;
  private rapatBerikut = RAPAT_PERTAMA;
  private kopiBerikut = 20;
  private animFokus: { dari: THREE.Vector3; ke: THREE.Vector3; zDari: number; zKe: number; t: number } | null = null;
  private tekan: { x: number; y: number } | null = null;
  private ray = new THREE.Raycaster();
  private labelRuangMeet?: HTMLDivElement;
  private labelHalte?: HTMLDivElement;
  private labelJalan?: HTMLDivElement;
  private dataTerakhir: DataKantor | null = null;
  private warnaDivisi = new Map<string, string>();

  constructor(private wadah: HTMLElement, private opsi: { saatPilih: (id: number | null) => void; saatAktivitas: (teks: string, jenis?: string) => void }) {
    const w = wadah.clientWidth || 800, h = wadah.clientHeight || 500;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wadah.appendChild(this.renderer.domElement);
    this.label = new CSS2DRenderer();
    this.label.setSize(w, h);
    Object.assign(this.label.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    this.label.domElement.className = 'ka-lapisan';
    wadah.appendChild(this.label.domElement);

    this.cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, -500, 1000);
    this.kontrol = new OrbitControls(this.cam, this.renderer.domElement);
    /* kontrol bergaya game kota 3D:
       seret kiri = geser peta · seret kanan = putar & miringkan (terbatas) · scroll = zoom ke arah kursor
       layar sentuh: 1 jari geser · 2 jari cubit zoom + putar. Zoom-out paling jauh = seluruh peta, geser dibatasi di area peta. */
    Object.assign(this.kontrol, {
      enableDamping: true, dampingFactor: 0.12, screenSpacePanning: false, zoomToCursor: true, zoomSpeed: 1.4, panSpeed: 1.1, rotateSpeed: 0.6,
      minPolarAngle: 0.45, maxPolarAngle: 1.17, minZoom: 6, maxZoom: 95,
      mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
      touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE },
    });
    this.kontrol.addEventListener('start', () => { this.animFokus = null; this.renderer.domElement.classList.add('seret'); });
    this.kontrol.addEventListener('end', () => this.renderer.domElement.classList.remove('seret'));
    this.kontrol.addEventListener('change', () => this.tandaiJarak());

    this.hemi = new THREE.HemisphereLight('#ffffff', '#b7c4d6', 2.3);
    this.mentari = new THREE.DirectionalLight('#fff4e0', 2.2);
    this.mentari.castShadow = true;
    this.mentari.shadow.mapSize.set(2048, 2048);
    this.mentari.shadow.bias = -0.0006;
    this.scene.add(this.hemi, this.mentari, this.mentari.target, this.gedung, this.luar);
    this.cincin = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.9 }));
    this.cincin.visible = false; this.scene.add(this.cincin);
    for (const k of ['tanah', 'lantai', 'lobi', 'koridor', 'dinding', 'jalan', 'trotoar', 'kayu', 'meeting']) this.bahanTema[k] = new THREE.MeshLambertMaterial({ color: '#ffffff' });

    this.ro = new ResizeObserver(() => this.ukur()); this.ro.observe(wadah);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.saatTekan);
    el.addEventListener('pointerup', this.saatLepas);
    el.addEventListener('pointermove', this.saatGerak);
    el.addEventListener('dblclick', this.saatKlikGanda);
    el.addEventListener('contextmenu', this.tolakMenu);
    window.addEventListener('keydown', this.saatTombol);
    this.setTema('terang');
    this.putar();
  }

  /* ---------------- data ---------------- */
  muat(d: DataKantor) {
    this.dataTerakhir = d;
    const divisi = [...new Set(d.karyawan.map((k) => k.divisi))];
    divisi.sort((a, b) => d.karyawan.filter((k) => k.divisi === b).length - d.karyawan.filter((k) => k.divisi === a).length || a.localeCompare(b));
    divisi.forEach((n, i) => { if (!this.warnaDivisi.has(n)) this.warnaDivisi.set(n, WARNA_DIVISI[this.warnaDivisi.size % WARNA_DIVISI.length]); void i; });
    const tanda = divisi.map((n) => n + ':' + d.karyawan.filter((k) => k.divisi === n).map((k) => k.id).join(',')).join('|');
    const baru = tanda !== this.tandaGedung;
    if (baru) { this.tandaGedung = tanda; this.bangunGedung(d, divisi); }
    // karakter
    const ada = new Set(d.karyawan.map((k) => k.id));
    for (const [id, e] of this.ent) if (!ada.has(id)) { this.lepasEnt(e); this.ent.delete(id); }
    for (const k of d.karyawan) {
      const bawaan = avatarBawaan(k.id, this.warnaDivisi.get(k.divisi) ?? '#2563eb', k.jk);
      const av = lengkapiAvatar(k.avatar, bawaan), kunci = JSON.stringify(av);
      let e = this.ent.get(k.id);
      const lama = e?.d.status;
      if (!e) e = this.buatEnt(k, av, kunci);
      else if (e.kunci !== kunci) { e.k.ubahAvatar(av); e.kunci = kunci; }
      e.d = k;
      e.k.setSuasana(k.status === 'kantor' || k.status === 'wfh' ? SUASANA_BEBAN[k.beban] ?? '' : '');
      this.isiLabel(e);
      const dariLuar = lama === 'belum' && k.status === 'kantor' && !baru;
      this.tempatkan(e, dariLuar);
    }
    this.bangunLuar(d);
    this.perbaruiPapan();
    this.divisiSaya = d.karyawan.find((k) => k.saya)?.divisi ?? '';
    if (baru) this.sudutAwal(true);
    if (this.pilihan != null && !this.ent.has(this.pilihan)) this.pilih(null);
  }

  private buatEnt(d: Karyawan, av: Avatar, kunci: string): Ent {
    const k = new Karakter(av);
    k.root.userData.id = d.id;
    const el = document.createElement('div');
    el.className = 'ka-lbl';
    el.addEventListener('click', () => this.pilih(d.id, true));
    el.style.pointerEvents = 'auto';
    const lbl = new CSS2DObject(el); lbl.position.set(0, 1.78, 0); k.root.add(lbl);
    this.scene.add(k.root);
    const e: Ent = { k, d, el, lbl, kunci, jalur: null, saatTiba: null, tunggu: 0, kegiatan: '', tempat: '' };
    this.ent.set(d.id, e);
    return e;
  }
  private lepasEnt(e: Ent) { e.lbl.removeFromParent(); e.el.remove(); e.k.emoteEl.remove(); e.k.root.removeFromParent(); e.mobil?.removeFromParent(); }
  private isiLabel(e: Ent) {
    const d = e.d, [ts, warna] = LABEL_STATUS[d.status] ?? ['', '#94a3b8'];
    const bawah = d.status === 'kantor' ? (e.kegiatan === 'rapat' ? 'Rapat leader' : e.kegiatan === 'kopi' ? 'Ambil kopi' : e.kegiatan === 'diskusi' ? 'Diskusi' : d.divisi)
      : d.status === 'dlk' && d.ket ? `Dinas · ${d.ket}` : `${ts} · ${d.divisi}`;
    e.el.innerHTML = `<i style="background:${warna}"></i><b>${esc(namaPendek(d.nama))}</b><span>${esc(bawah)}</span>`;
    e.el.classList.toggle('saya', d.saya);
    e.el.classList.toggle('pilih', this.pilihan === d.id);
  }

  /* ---------------- tata letak gedung ---------------- */
  private bangunGedung(d: DataKantor, divisi: string[]) {
    this.bersihkan(this.gedung);
    for (const r of this.ruang) r.label?.remove();
    this.ruang = [];
    const ukur = divisi.map((nama) => {
      const anggota = d.karyawan.filter((k) => k.divisi === nama).sort((a, b) => Number(b.leader) - Number(a.leader) || a.nama.localeCompare(b.nama));
      const n = Math.max(1, anggota.length), kol = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(n * 1.3)))), bar = Math.ceil(n / kol);
      const gudang = POLA_GUDANG.test(nama);   // divisi yang mengelola barang punya gudang di ujung ruangannya
      if (n >= MEJA_PANJANG) {
        // meja panjang seperti meja meeting, membujur utara–selatan, 3 orang tiap sisi
        const nMeja = Math.ceil(n / ISI_MEJA), mk = Math.min(3, nMeja), mb = Math.ceil(nMeja / 3);
        const sisi = Math.ceil(Math.ceil(n / nMeja) / 2), pjMeja = sisi * SELA + 0.6;
        return { nama, anggota, kol: mk, bar: mb, gudang, panjang: { nMeja, sisi, pjMeja },
          w: Math.max(5.2, 4.8 + (mk - 1) * PX) + (gudang ? GUDANG : 0), dalam: Math.max(5.4, 1.2 + mb * pjMeja + (mb - 1) * 1.8 + 2.4) };
      }
      return { nama, anggota, kol, bar, gudang, panjang: null, w: Math.max(5.2, kol * DX + 1.6) + (gudang ? GUDANG : 0), dalam: Math.max(5.4, bar * DZ + 2.1) };
    });
    // bagi ke baris utara / selatan agar panjang seimbang
    const utara: typeof ukur = [], selatan: typeof ukur = [];
    let pu = 0, ps = 0;
    for (const u of ukur) { if (pu <= ps) { utara.push(u); pu += u.w; } else { selatan.push(u); ps += u.w; } }
    const dn = Math.max(5.4, ...utara.map((u) => u.dalam)), ds = Math.max(5.4, ...selatan.map((u) => u.dalam), 0);
    const zn = -KORIDOR - dn, zs = KORIDOR + ds, xr = LOBI + Math.max(pu, ps, 10), xb = xr + MEET;
    this.batas = { xb, zn, zs, xr, hx: xb + 10 };
    const pasang = (daftar: typeof ukur, isUtara: boolean) => {
      let x = LOBI;
      for (const u of daftar) {
        const x0 = x, x1 = x + u.w, z0 = isUtara ? zn : KORIDOR, z1 = isUtara ? -KORIDOR : zs;
        const pintu = { x: (x0 + x1) / 2, z: isUtara ? -KORIDOR : KORIDOR };
        const meja: Ruang['meja'] = [];
        let kursi: Kursi[];
        if (u.panjang) {
          const { nMeja, sisi, pjMeja } = u.panjang, n = u.anggota.length;
          kursi = [];
          let sisaOrang = n;
          for (let t = 0; t < nMeja; t++) {
            const c = t % 3, b = Math.floor(t / 3), tx = x0 + 2.4 + c * PX;
            const zAwal = isUtara ? z0 + 1.2 + b * (pjMeja + 1.8) : z0 + 2.4 + b * (pjMeja + 1.8), tz = zAwal + pjMeja / 2;
            meja.push({ x: tx, z: tz, pj: pjMeja });
            const isi = Math.ceil(sisaOrang / (nMeja - t)); sisaOrang -= isi;
            for (let j = 0; j < isi; j++) {
              const barat = j % 2 === 0, slot = Math.floor(j / 2), sz = tz - (sisi - 1) * SELA / 2 + slot * SELA;
              const sx = barat ? tx - 0.95 : tx + 0.95, lorong = barat ? tx - 1.85 : tx + 1.85;
              kursi.push({ x: sx, z: sz, mejaX: tx, mejaZ: tz, ry: barat ? Math.PI / 2 : -Math.PI / 2, lorong, berdiri: { x: lorong, z: sz } });
            }
          }
        } else {
          kursi = u.anggota.map((_, i) => {
            const c = i % u.kol, b = Math.floor(i / u.kol), mejaX = x0 + 1.4 + c * DX;
            const mejaZ = isUtara ? z0 + 1.75 + b * DZ : z0 + 2.15 + b * DZ, z = mejaZ - 0.7;
            return { x: mejaX, z, mejaX, mejaZ, ry: 0, lorong: mejaX + DX / 2, berdiri: { x: mejaX + 0.78, z } };
          });
        }
        this.ruang.push({ nama: u.nama, warna: this.warnaDivisi.get(u.nama)!, anggota: u.anggota, x0, x1, z0, z1, utara: isUtara, pintu, kursi, meja, layar: [], gudang: u.gudang });
        x = x1;
      }
    };
    pasang(utara, true); pasang(selatan, false);
    const T = this.bahanTema;
    // lantai gedung, lobi, koridor
    this.kotak(xb, 0.2, zs - zn, T.lantai, xb / 2, -0.1, (zn + zs) / 2, this.gedung, false, true);
    this.kotak(LOBI, 0.02, zs - zn, T.lobi, LOBI / 2, 0.01, (zn + zs) / 2, this.gedung, false, true);
    this.kotak(xr - LOBI, 0.02, KORIDOR * 2, T.koridor, (LOBI + xr) / 2, 0.012, 0, this.gedung, false, true);
    this.kotak(MEET, 0.02, zs - zn, T.meeting, xr + MEET / 2, 0.012, (zn + zs) / 2, this.gedung, false, true);
    // dinding luar: utara & barat padat (berjendela), selatan & timur rendah agar isi terlihat
    this.kotak(xb + 0.2, 2.9, 0.22, T.dinding, xb / 2, 1.45, zn - 0.11, this.gedung, true);
    for (let x = 2; x < xb - 1; x += 3.2) this.jendela(x, 1.65, zn + 0.005, 'utara');
    this.kotak(0.22, 2.9, -zn - 1.1, T.dinding, -0.11, 1.45, (zn - 1.1) / 2, this.gedung, true);
    this.kotak(0.22, 2.9, zs - 1.1, T.dinding, -0.11, 1.45, (zs + 1.1) / 2, this.gedung, true);
    this.kotak(0.1, 2.5, 2.2, this.kaca, -0.11, 1.25, 0, this.gedung);                     // pintu kaca lobi
    this.kotak(xb + 0.2, 0.35, 0.22, T.dinding, xb / 2, 0.175, zs + 0.11, this.gedung, true);
    this.kotak(0.22, 0.35, zs - zn, T.dinding, xb + 0.11, 0.175, (zn + zs) / 2, this.gedung, true);
    // ruangan divisi
    for (const r of this.ruang) this.isiRuang(r);
    this.isiLobi(zn, zs);
    this.isiMeeting(xr, zn, zs);
    this.lampuGedung(xr, zn, zs);
    // pengisi bila baris tidak sama panjang
    for (const [isUtara, pj] of [[true, pu], [false, ps]] as const) {
      const sisa = xr - (LOBI + pj);
      if (sisa > 1.5) { const zc = isUtara ? (zn - KORIDOR) / 2 : (zs + KORIDOR) / 2; this.lounge(LOBI + pj + sisa / 2, zc, sisa); }
    }
    // cahaya bayangan mencakup seluruh area
    const s = this.mentari.shadow.camera as THREE.OrthographicCamera, lebar = Math.max(xb + 40, zs - zn + 40);
    Object.assign(s, { left: -lebar / 2, right: lebar / 2, top: lebar / 2, bottom: -lebar / 2, near: 1, far: 300 });
    s.updateProjectionMatrix();
    this.mentari.position.set(xb / 2 - 30, 60, 40); this.mentari.target.position.set(xb / 2, 0, 0);
    this.tandaLuar = '';
  }
  private isiRuang(r: Ruang) {
    const lantaiW = campur(r.warna, this.tema === 'gelap' ? '#0f172a' : '#ffffff', this.tema === 'gelap' ? 0.78 : 0.86);
    const karpet = this.kotak(r.x1 - r.x0 - 0.5, 0.025, r.z1 - r.z0 - 0.5, new THREE.MeshLambertMaterial({ color: lantaiW }), (r.x0 + r.x1) / 2, 0.02, (r.z0 + r.z1) / 2, this.gedung, false, true);
    karpet.userData.warnaDivisi = r.warna; karpet.userData.ruang = r.nama;
    const tinggi = 2.0, x0 = r.x0, x1 = r.x1;
    // dinding kaca samping & depan (pintu di tengah sisi koridor)
    for (const x of [x0, x1]) this.dindingKaca(x, r.z0, x, r.z1, tinggi);
    const zp = r.pintu.z, lebarPintu = 1.7;
    this.dindingKaca(x0, zp, r.pintu.x - lebarPintu / 2, zp, tinggi);
    this.dindingKaca(r.pintu.x + lebarPintu / 2, zp, x1, zp, tinggi);
    // papan nama divisi di dinding belakang
    const papan = document.createElement('div'); papan.className = 'ka-ruang';
    papan.style.setProperty('--w', r.warna);
    const lp = new CSS2DObject(papan); lp.position.set((x0 + x1) / 2, 2.55, r.utara ? r.z0 + 0.3 : r.z1 - 0.3); this.gedung.add(lp);
    r.label = papan;
    // meja & kursi
    // meja panjang (bila ada) + laptop & kursi tiap orang menghadap meja
    for (const m of r.meja) {
      const g = new THREE.Group(); g.position.set(m.x, 0, m.z);
      this.kotak(1.3, 0.07, m.pj, this.bahanTema.kayu, 0, 0.74, 0, g, true);
      for (const [lx, lz] of [[-0.56, -m.pj / 2 + 0.12], [0.56, -m.pj / 2 + 0.12], [-0.56, m.pj / 2 - 0.12], [0.56, m.pj / 2 - 0.12]]) this.kotak(0.06, 0.72, 0.06, bahan('#94a3b8'), lx, 0.36, lz, g);
      this.kotak(0.04, 0.2, m.pj - 0.5, bahan('#64748b'), 0, 0.86, 0, g);                       // sekat rendah di tengah meja
      this.gedung.add(g);
    }
    if (r.meja.length) r.kursi.forEach((k) => {
      const g = new THREE.Group(); g.position.set(k.x, 0, k.z); g.rotation.y = k.ry;
      this.kotak(0.46, 0.025, 0.3, bahan('#cbd5e1'), 0, 0.79, 0.52, g, true);
      const tutup = new THREE.Group(); tutup.position.set(0, 0.8, 0.68); tutup.rotation.x = -0.25; g.add(tutup);
      this.kotak(0.46, 0.3, 0.02, bahan('#cbd5e1'), 0, 0.15, 0, tutup, true);
      const layar = this.kotak(0.42, 0.26, 0.005, bahan('#0f172a'), 0, 0.15, -0.012, tutup);
      const logo = this.kotak(0.08, 0.08, 0.005, bahan('#94a3b8'), 0, 0.16, 0.012, tutup);
      r.layar.push(layar, logo);
      this.kotak(0.16, 0.02, 0.22, bahan('#f8fafc'), 0.36, 0.785, 0.5, g);                        // kertas
      const kursi = new THREE.Group(); kursi.position.set(0, 0, -0.04); g.add(kursi);
      this.kotak(0.5, 0.08, 0.48, bahan('#334155'), 0, 0.44, 0, kursi, true);
      this.kotak(0.5, 0.55, 0.07, bahan('#334155'), 0, 0.78, -0.24, kursi, true);
      this.silinder(0.04, 0.4, bahan('#64748b'), 0, 0.2, 0, kursi);
      this.silinder(0.24, 0.04, bahan('#475569'), 0, 0.02, 0, kursi);
      this.gedung.add(g);
    });
    else r.kursi.forEach((k) => {
      const meja = new THREE.Group(); meja.position.set(k.mejaX, 0, k.mejaZ);
      this.kotak(1.45, 0.07, 0.78, this.bahanTema.kayu, 0, 0.74, 0, meja, true);
      for (const [lx, lz] of [[-0.66, -0.33], [0.66, -0.33], [-0.66, 0.33], [0.66, 0.33]]) this.kotak(0.05, 0.72, 0.05, bahan('#94a3b8'), lx, 0.36, lz, meja);
      // laptop rendah agar wajah karakter tetap terlihat; layar menghadap karakter, logo menyala di punggung layar
      this.kotak(0.46, 0.025, 0.3, bahan('#cbd5e1'), 0, 0.79, -0.1, meja, true);
      const tutup = new THREE.Group(); tutup.position.set(0, 0.8, 0.06); tutup.rotation.x = -0.25; meja.add(tutup);
      this.kotak(0.46, 0.3, 0.02, bahan('#cbd5e1'), 0, 0.15, 0, tutup, true);
      const layar = this.kotak(0.42, 0.26, 0.005, bahan('#0f172a'), 0, 0.15, -0.012, tutup);
      const logo = this.kotak(0.08, 0.08, 0.005, bahan('#94a3b8'), 0, 0.16, 0.012, tutup);
      r.layar.push(layar, logo);
      this.kotak(0.18, 0.02, 0.24, bahan('#f8fafc'), 0.48, 0.785, 0.05, meja);                       // kertas
      this.gedung.add(meja);
      const kursi = new THREE.Group(); kursi.position.set(k.x, 0, k.z - 0.04);
      this.kotak(0.5, 0.08, 0.48, bahan('#334155'), 0, 0.44, 0, kursi, true);
      this.kotak(0.5, 0.55, 0.07, bahan('#334155'), 0, 0.78, -0.24, kursi, true);
      this.silinder(0.04, 0.4, bahan('#64748b'), 0, 0.2, 0, kursi);
      this.silinder(0.24, 0.04, bahan('#475569'), 0, 0.02, 0, kursi);
      this.gedung.add(kursi);
    });
    if (r.gudang) this.isiGudang(r);
    else this.tanaman((r.utara ? x1 - 0.45 : x0 + 0.45), r.utara ? r.z0 + 0.45 : r.z1 - 0.45, 0.9);
    this.rak(r.utara || r.gudang ? x0 + 0.55 : x1 - 0.55, r.utara ? r.z0 + 0.35 : r.z1 - 0.35);
    this.lampuRuang(r);
  }
  private isiLobi(zn: number, zs: number) {
    // meja resepsionis + papan POSI
    this.kotak(2.6, 1.0, 0.8, this.bahanTema.kayu, 3.2, 0.5, -3, this.gedung, true);
    this.kotak(2.6, 0.06, 0.95, bahan('#f8fafc'), 3.2, 1.03, -3, this.gedung);
    const papan = document.createElement('div'); papan.className = 'ka-papan'; papan.textContent = 'POSI · Lobi';
    const lp = new CSS2DObject(papan); lp.position.set(3.2, 2.4, zn + 0.4); this.gedung.add(lp);
    // pojok kopi
    this.kotak(2.4, 0.95, 0.7, bahan('#cbd5e1'), 5.6, 0.475, zn + 0.6, this.gedung, true);
    this.kotak(0.45, 0.6, 0.4, bahan('#1f2937'), 5.2, 1.25, zn + 0.6, this.gedung, true);
    this.kotak(0.3, 0.35, 0.3, bahan('#b91c1c'), 6.1, 1.12, zn + 0.6, this.gedung, true);
    const kopi = document.createElement('div'); kopi.className = 'ka-papan kecil'; kopi.textContent = 'Pojok kopi';
    const lk = new CSS2DObject(kopi); lk.position.set(5.6, 1.9, zn + 0.6); this.gedung.add(lk);
    // sofa tunggu
    const sofa = bahan('#64748b');
    this.kotak(2.6, 0.45, 0.9, sofa, 3, 0.25, zs - 1.4, this.gedung, true);
    this.kotak(2.6, 0.6, 0.25, sofa, 3, 0.6, zs - 0.95, this.gedung, true);
    this.kotak(1.1, 0.4, 0.7, this.bahanTema.kayu, 3, 0.2, zs - 2.7, this.gedung, true);
    this.tanaman(0.6, zn + 0.6, 1.1); this.tanaman(0.6, zs - 0.6, 1.1); this.tanaman(LOBI - 0.5, zs - 0.5, 0.9);
  }
  private isiMeeting(xr: number, zn: number, zs: number) {
    const mx = xr + MEET / 2;
    this.dindingKaca(xr, zn, xr, -1.0, 2.2); this.dindingKaca(xr, 1.0, xr, zs, 2.2); this.dindingKaca(xr + MEET, zn, xr + MEET, zs, 2.2);
    this.kotak(1.5, 0.08, 7.2, bahan('#3f2a1d'), mx, 0.76, 0, this.gedung, true);
    for (const z of [-3, 0, 3]) this.kotak(0.16, 0.74, 0.16, bahan('#1f2937'), mx, 0.37, z, this.gedung);
    this.tempatRapat = [];
    for (let i = 0; i < 6; i++) {
      const z = -2.75 + i * 1.1;
      this.tempatRapat.push({ x: mx - 1.15, z, ry: Math.PI / 2 }, { x: mx + 1.15, z, ry: -Math.PI / 2 });
      for (const [x, ry] of [[mx - 1.15, Math.PI / 2], [mx + 1.15, -Math.PI / 2]]) {
        const k = new THREE.Group(); k.position.set(x, 0, z); k.rotation.y = ry;
        this.kotak(0.48, 0.08, 0.46, bahan('#111827'), 0, 0.44, 0, k, true);
        this.kotak(0.48, 0.5, 0.07, bahan('#111827'), 0, 0.75, -0.23, k, true);
        this.silinder(0.035, 0.4, bahan('#64748b'), 0, 0.2, 0, k);
        this.gedung.add(k);
      }
    }
    // TV jam di dinding utara
    const kanvas = document.createElement('canvas'); kanvas.width = 512; kanvas.height = 256;
    const tekstur = new THREE.CanvasTexture(kanvas); tekstur.colorSpace = THREE.SRGBColorSpace;
    this.tv = { kanvas, tekstur };
    this.kotak(3.2, 1.75, 0.08, bahan('#0b1220'), mx, 1.7, zn + 0.1, this.gedung);
    const layar = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.55), new THREE.MeshBasicMaterial({ map: tekstur }));
    layar.position.set(mx, 1.7, zn + 0.15); this.gedung.add(layar);
    this.gambarTv();
    const papan = document.createElement('div'); papan.className = 'ka-ruang meet';
    const lp = new CSS2DObject(papan); lp.position.set(mx, 2.95, zn + 0.3); this.gedung.add(lp);
    this.labelRuangMeet = papan;
    this.tanaman(xr + MEET - 0.5, zs - 0.5, 1.1); this.tanaman(xr + MEET - 0.5, zn + 0.5, 1.1);
  }
  private lounge(x: number, z: number, lebar: number) {
    const sofa = bahan('#94a3b8');
    this.kotak(Math.min(3, lebar - 1), 0.45, 0.9, sofa, x, 0.25, z, this.gedung, true);
    this.tanaman(x - lebar / 2 + 0.6, z, 1); this.tanaman(x + lebar / 2 - 0.6, z, 1);
  }

  /* ---------------- lampu: menyala & menerangi kantor saat mode gelap ---------------- */
  private malam<T extends THREE.Object3D>(o: T) { o.userData.malam = true; o.visible = this.tema === 'gelap'; return o; }
  private kapLampu() { return this.tema === 'gelap' ? bahan('#fff7d6', '#fbbf24') : bahan('#f8fafc'); }
  /* genangan cahaya lembut di lantai (murah, tanpa hitungan cahaya) */
  private kolam(x: number, z: number, r: number, induk: THREE.Object3D, warna = '#ffcf80', kuat = 0.28) {
    const kunci = warna + kuat;
    let m = bahanKolam.get(kunci);
    if (!m) { m = new THREE.MeshBasicMaterial({ map: sinarLembut(), color: warna, transparent: true, opacity: kuat, blending: THREE.AdditiveBlending, depthWrite: false }); bahanKolam.set(kunci, m); }
    const k = new THREE.Mesh(CAKRAM, m); k.scale.set(r, 1, r); k.position.set(x, 0.07, z); k.renderOrder = 2;
    induk.add(this.malam(k));
  }
  private sinar(x: number, y: number, z: number, jangkau: number, kuat: number, induk: THREE.Object3D, warna = '#ffd9a3') {
    const l = new THREE.PointLight(warna, kuat * 3.2, jangkau, 1); l.position.set(x, y, z); induk.add(this.malam(l));
  }
  private lampuBerdiri(x: number, z: number, induk: THREE.Object3D) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.silinder(0.16, 0.04, bahan('#334155'), 0, 0.02, 0, g);
    this.silinder(0.022, 1.4, bahan('#475569'), 0, 0.72, 0, g);
    const kap = new THREE.Mesh(SIL, this.kapLampu()); kap.scale.set(0.19, 0.26, 0.19); kap.position.y = 1.5; kap.userData.kap = true; g.add(kap);
    induk.add(g);
    this.kolam(x, z, 1.5, induk, '#ffc46b', 0.5);
  }
  private lampuGantung(x: number, z: number, induk: THREE.Object3D) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.silinder(0.01, 0.55, bahan('#334155'), 0, 2.72, 0, g);
    const kap = new THREE.Mesh(KERUCUT, this.kapLampu()); kap.scale.set(0.3, 0.22, 0.3); kap.rotation.y = Math.PI / 4; kap.position.y = 2.36; kap.userData.kap = true; g.add(kap);
    induk.add(g);
    this.kolam(x, z, 1.9, induk, '#ffd08a', 0.45);
  }
  private lampuJalan(x: number, z: number, arah: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.silinder(0.06, 3.2, bahan('#475569'), 0, 1.6, 0, g).castShadow = true;
    this.kotak(0.06, 0.06, 0.9, bahan('#475569'), 0, 3.17, 0.42 * arah, g);
    const kap = this.kotak(0.36, 0.1, 0.24, this.kapLampu(), 0, 3.1, 0.82 * arah, g); kap.userData.kap = true;
    this.luar.add(g);
    this.kolam(x, z + 0.82 * arah, 2.8, this.luar, '#ffd58a', 0.5);
  }
  private lampuRuang(r: Ruang) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    this.sinar(cx, 2.7, cz, Math.max(w, d) + 2.5, 4.2, this.gedung);
    this.kolam(cx, cz, Math.max(w, d) * 0.66, this.gedung, '#ffe2b0', 0.3);
    // lampu berdiri di dua sudut depan ruangan (dekat dinding koridor)
    const zf = r.pintu.z + (r.utara ? -0.45 : 0.45), xKanan = r.gudang ? r.x1 - GUDANG - 0.4 : r.x1 - 0.45;
    this.lampuBerdiri(r.x0 + 0.45, zf, this.gedung); this.lampuBerdiri(xKanan, zf, this.gedung);
    if (r.gudang) this.lampuGantung(r.x1 - GUDANG / 2, cz, this.gedung);
  }
  private lampuGedung(xr: number, zn: number, zs: number) {
    // lobi
    this.sinar(LOBI / 2, 2.8, 0, 11, 4.5, this.gedung);
    this.lampuBerdiri(1.0, zn + 0.6, this.gedung); this.lampuBerdiri(1.0, zs - 0.6, this.gedung);
    this.lampuGantung(3.2, -3, this.gedung); this.lampuGantung(LOBI - 1.2, 2.6, this.gedung);
    // koridor
    for (let x = LOBI + 2.5; x < xr - 1; x += 5) {
      this.kolam(x, 0, 2.0, this.gedung, '#ffe0a8', 0.42);
      if (Math.round((x - LOBI - 2.5) / 5) % 2 === 0) this.sinar(x, 2.4, 0, 8, 2.6, this.gedung);
    }
    // ruang meeting: tiga lampu gantung di atas meja
    const mx = xr + MEET / 2;
    this.sinar(mx, 2.8, 0, 11, 5, this.gedung);
    for (const z of [-2.4, 0, 2.4]) this.lampuGantung(mx, z, this.gedung);
  }

  /* ---------------- area luar: halte, jalan (DLK), rumah ---------------- */
  private bangunLuar(d: DataKantor) {
    const hitung = (s: string) => d.karyawan.filter((k) => k.status === s).length;
    const tanda = [...RUMAH.map(([s]) => s), 'belum', 'dlk'].map((s) => s + hitung(s)).join(',') + '|' + this.tandaGedung.length + '|' + this.tema;
    if (tanda === this.tandaLuar) { this.atur(); return; }
    this.tandaLuar = tanda;
    this.bersihkan(this.luar);
    const { xb, zn, zs, hx } = this.batas, T = this.bahanTema;
    // rumah: hanya kategori yang ada orangnya; ditumpuk dari selatan ke utara
    let z = zs + 0.5;
    const tempat: Record<string, V[]> = {};
    for (const [s, judul, dinding, atap] of RUMAH) {
      const n = hitung(s);
      if (!n) continue;
      const bar = Math.ceil(n / 4), dalam = Math.max(6.5, bar * 1.35 + 3);
      const zc = z - dalam / 2;
      this.rumah(hx, zc, dinding, atap, s === 'sakit');
      const p = document.createElement('div'); p.className = 'ka-rumah'; p.style.setProperty('--w', atap); p.innerHTML = `<b>${esc(judul)}</b><span>${n} orang</span>`;
      const lp = new CSS2DObject(p); lp.position.set(hx, 4.4, zc); this.luar.add(lp);
      tempat[s] = Array.from({ length: n }, (_, i) => ({ x: hx + 3.6 + (i % 4) * 1.25, z: zc - (bar - 1) * 0.675 + Math.floor(i / 4) * 1.35 }));
      // halaman + pagar
      this.kotak(6.2, 0.03, dalam - 0.6, bahan(this.tema === 'gelap' ? '#1d3b2a' : '#bbf7d0'), hx + 5.4, 0.02, zc, this.luar, false, true);
      z -= dalam;
    }
    const hxAkhir = hx + 9.5;
    // jalan raya di sisi selatan gedung
    const xa = -16, xz = Math.max(hxAkhir, xb + 10) + 6, zj = zs + 6.2;
    this.kotak(xz - xa, 0.03, 2.2, T.trotoar, (xa + xz) / 2, 0.015, zs + 2.4, this.luar, false, true);
    this.kotak(xz - xa, 0.03, 5.4, T.jalan, (xa + xz) / 2, 0.02, zj, this.luar, false, true);
    for (let x = xa + 1; x < xz - 1; x += 3) this.kotak(1.5, 0.035, 0.14, bahan('#fde68a'), x, 0.03, zj, this.luar);
    this.kotak(xz - xa, 0.03, 1.6, T.trotoar, (xa + xz) / 2, 0.015, zj + 3.5, this.luar, false, true);
    for (let x = xa + 3; x < xz; x += 7) { this.pohon(x, zs + 1.6); this.pohon(x + 3.5, zj + 3.6); }
    for (let x = xa + 6.5; x < xz - 1; x += 7) {
      if (x < -4.5 && x > -11.5) continue;                       // jangan menabrak halte
      this.lampuJalan(x, zs + 3.2, 1); this.lampuJalan(x + 3.5, zj + 3.3, -1);
    }
    // halte: belum absen
    this.kotak(4.2, 0.1, 1.6, bahan('#0369a1'), -8, 2.6, zs + 1.6, this.luar, true);
    for (const x of [-9.9, -6.1]) this.kotak(0.1, 2.6, 0.1, bahan('#94a3b8'), x, 1.3, zs + 2.2, this.luar, true);
    this.kotak(3.6, 0.1, 0.5, bahan('#cbd5e1'), -8, 0.5, zs + 2.1, this.luar, true);
    this.parkiran(zn);
    const nb = hitung('belum'), barB = Math.ceil(nb / 5);
    tempat.belum = Array.from({ length: nb }, (_, i) => ({ x: -3.2 - (i % 5) * 1.15, z: zs + 0.3 - Math.floor(i / 5) * 1.2 }));
    const ph = document.createElement('div'); ph.className = 'ka-rumah'; ph.style.setProperty('--w', '#64748b');
    const lh = new CSS2DObject(ph); lh.position.set(-8, 3.7, zs + 1.6); this.luar.add(lh); this.labelHalte = ph;
    void barB;
    const pj = document.createElement('div'); pj.className = 'ka-rumah'; pj.style.setProperty('--w', '#7c3aed');
    const lj = new CSS2DObject(pj); lj.position.set(xb / 2, 2.2, zj + 3.4); this.luar.add(lj); this.labelJalan = pj;
    // tanah
    const lebar = xz - xa + 20, zUtara = Math.min(zn, z) - 14, zSelatan = zj + 14;
    this.kotak(lebar, 0.1, zSelatan - zUtara, T.tanah, (xa + xz) / 2, -0.06, (zUtara + zSelatan) / 2, this.luar, false, true);
    this.tempatLuar = tempat; this.jalanX = [xa + 3, xz - 3]; this.jalanZ = zj;
    this.luasLuar = { x0: -15, x1: hxAkhir + 0.5, z0: z - 1, z1: zj + 3 };
    this.atur();
  }
  private tempatLuar: Record<string, V[]> = {};
  private luasLuar = { x0: -11, x1: 40, z0: -10, z1: 20 };
  private jalanX: [number, number] = [0, 0];
  private jalanZ = 0;

  /* tempatkan ulang semua karakter luar sesuai urutan (dipanggil setelah data/area luar berubah) */
  private atur() {
    const urut: Record<string, Ent[]> = {};
    for (const e of this.ent.values()) if (e.d.status !== 'kantor' && e.d.status !== 'dlk') (urut[e.d.status] ??= []).push(e);
    for (const [s, daftar] of Object.entries(urut)) {
      daftar.sort((a, b) => a.d.divisi.localeCompare(b.d.divisi) || a.d.nama.localeCompare(b.d.nama));
      daftar.forEach((e, i) => {
        const p = this.tempatLuar[s]?.[i];
        if (!p || e.jalur) return;
        e.k.root.position.set(p.x, 0, p.z);
        e.k.root.rotation.y = s === 'belum' ? Math.PI * 0.75 : -Math.PI / 2 + 0.6;
        e.k.pose = s === 'sakit' ? 'tidur' : s === 'belum' ? 'berdiri' : 'duduk';
        e.tempat = s;
        if (s === 'sakit') this.tempatTidur(e, p);
        else if (s !== 'belum') this.bangku(e, p);
      });
    }
    // DLK: setiap orang di dalam mobil yang melaju di jalan
    let i = 0;
    for (const e of this.ent.values()) {
      if (e.d.status !== 'dlk') { if (e.mobil) { e.mobil.removeFromParent(); e.mobil = undefined; } continue; }
      if (!e.mobil) this.naikMobil(e, i);
      i++;
    }
    const nDlk = i, nBelum = urut.belum?.length ?? 0;
    if (this.labelHalte) { this.labelHalte.innerHTML = `<b>Halte · Belum absen</b><span>${nBelum} orang</span>`; this.labelHalte.style.display = nBelum ? '' : 'none'; }
    if (this.labelJalan) { this.labelJalan.innerHTML = `<b>Jalan · Dinas luar kota</b><span>${nDlk} orang</span>`; this.labelJalan.style.display = nDlk ? '' : 'none'; }
  }
  private perabotLuar = new Map<number, THREE.Object3D>();
  private bangku(e: Ent, p: V) {
    this.perabotLuar.get(e.d.id)?.removeFromParent();
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = e.k.root.rotation.y;
    this.kotak(0.55, 0.08, 0.5, bahan('#a16207'), 0, 0.42, 0, g, true);
    for (const [x, z] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]]) this.kotak(0.05, 0.4, 0.05, bahan('#78350f'), x, 0.2, z, g);
    this.kotak(0.55, 0.4, 0.06, bahan('#a16207'), 0, 0.68, -0.23, g, true);
    this.luar.add(g); this.perabotLuar.set(e.d.id, g);
  }
  private tempatTidur(e: Ent, p: V) {
    this.perabotLuar.get(e.d.id)?.removeFromParent();
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = e.k.root.rotation.y;
    this.kotak(0.75, 0.35, 1.7, bahan('#e2e8f0'), 0, 0.3, 0.55, g, true);
    this.kotak(0.6, 0.1, 0.35, bahan('#ffffff'), 0, 0.52, -0.1, g);
    this.kotak(0.78, 0.08, 1.0, bahan('#93c5fd'), 0, 0.5, 0.85, g);
    this.luar.add(g); this.perabotLuar.set(e.d.id, g);
  }
  private naikMobil(e: Ent, i: number) {
    const warna = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#f97316', '#14b8a6', '#e11d48'][i % 8];
    const m = this.mobil(warna);
    const arah = i % 2 ? -1 : 1, [xa, xz] = this.jalanX;
    m.position.set(xa + ((i * 9.7) % Math.max(1, xz - xa)), 0, this.jalanZ + (arah > 0 ? 1.25 : -1.25));
    m.rotation.y = arah > 0 ? 0 : Math.PI;
    this.scene.add(m);
    e.mobil = m; e.mobilArah = arah; e.mobilLaju = 3 + (i % 3) * 0.6;
    e.jalur = null; e.saatTiba = null; e.kegiatan = '';
    m.add(e.k.root);
    e.k.root.position.set(-0.3, 0.12, arah > 0 ? -0.22 : 0.22); e.k.root.rotation.y = Math.PI / 2; e.k.root.scale.setScalar((e.k.avatar.tinggi || 1) * 0.78);
    e.k.pose = 'duduk';
    this.perabotLuar.get(e.d.id)?.removeFromParent();
    e.tempat = 'dlk';
  }
  private mobil(warna: string) {
    const m = new THREE.Group();
    this.kotak(2.3, 0.55, 1.15, bahan(warna), 0, 0.5, 0, m, true);
    this.kotak(1.3, 0.5, 1.05, bahan(warna), -0.15, 1.0, 0, m, true);
    this.kotak(1.32, 0.38, 1.07, this.kacaMobil, -0.15, 1.02, 0, m);
    for (const [x, z] of [[-0.75, -0.58], [0.75, -0.58], [-0.75, 0.58], [0.75, 0.58]]) {
      const r = new THREE.Mesh(SIL, bahan('#111827')); r.scale.set(0.27, 0.18, 0.27); r.rotation.x = Math.PI / 2; r.position.set(x, 0.27, z); m.add(r);
    }
    this.kotak(0.06, 0.16, 0.9, bahan('#fef3c7', '#fde68a'), 1.16, 0.55, 0, m);
    return m;
  }
  private kacaMobil = new THREE.MeshLambertMaterial({ color: '#bfdbfe', transparent: true, opacity: 0.55 });
  /* parkiran di sisi barat gedung: 3 mobil terparkir */
  private parkiran(zn: number) {
    const x0 = -14.5, x1 = -2.2, z0 = zn + 0.3, z1 = -1.8, T = this.bahanTema;
    this.kotak(x1 - x0, 0.03, z1 - z0, T.jalan, (x0 + x1) / 2, 0.02, (z0 + z1) / 2, this.luar, false, true);
    const n = 4, lebar = (z1 - z0) / n;
    for (let i = 0; i <= n; i++) this.kotak(4.4, 0.035, 0.08, bahan('#f8fafc'), x0 + 2.6, 0.035, z0 + i * lebar, this.luar);
    ['#dc2626', '#f8fafc', '#1e3a8a'].forEach((w, i) => {
      const m = this.mobil(w); m.position.set(x0 + 2.6, 0, z0 + lebar * (i + 0.5) + (i === 1 ? lebar : 0)); m.rotation.y = i === 1 ? 0.04 : -0.03; this.luar.add(m);
    });
    // jalur masuk ke pintu lobi
    this.kotak(x1 - x0 - 5.4, 0.032, 1.4, T.trotoar, (x0 + 5.4 + x1) / 2, 0.03, (z0 + z1) / 2, this.luar, false, true);
    const p = document.createElement('div'); p.className = 'ka-rumah'; p.style.setProperty('--w', '#1e40af'); p.innerHTML = '<b>🅿️ Parkiran</b><span>3 mobil</span>';
    const lp = new CSS2DObject(p); lp.position.set(x0 + 2.6, 2.4, z0 - 0.2); this.luar.add(lp);
    this.lampuJalan(x0 + 5.6, z0 + 0.5, 1); this.lampuJalan(x0 + 5.6, z1 - 0.5, -1);
    this.sinar(x0 + 4, 3.2, (z0 + z1) / 2, 10, 2.5, this.luar);
  }
  /* gudang di ujung ruangan: rak berisi kardus, tumpukan buku, peralatan & troli */
  private isiGudang(r: Ruang) {
    const gx0 = r.x1 - GUDANG, gx = r.x1 - GUDANG / 2, zDalam = r.utara ? r.z0 : r.z1, arah = r.utara ? 1 : -1;
    const lantai = this.kotak(GUDANG - 0.3, 0.03, r.z1 - r.z0 - 0.5, bahan(this.tema === 'gelap' ? '#3f3a2e' : '#e7dcc4'), gx, 0.035, (r.z0 + r.z1) / 2, this.gedung, false, true);
    lantai.userData.ruang = r.nama;
    if (r.utara) this.dindingKaca(gx0, r.z0, gx0, r.z1 - 1.8, 1.2); else this.dindingKaca(gx0, r.z0 + 1.8, gx0, r.z1, 1.2);
    const kardus = ['#c08a4a', '#b07a3a', '#d4a15f', '#a86f32'], buku = ['#ef4444', '#3b82f6', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2'];
    const rakDi = (x: number, z: number, isi: 'kardus' | 'buku' | 'alat') => {
      const g = new THREE.Group(); g.position.set(x, 0, z);
      for (const [px, pz] of [[-0.7, -0.28], [0.7, -0.28], [-0.7, 0.28], [0.7, 0.28]]) this.kotak(0.06, 2.0, 0.06, bahan('#1d4ed8'), px, 1.0, pz, g, true);
      for (const y of [0.08, 0.7, 1.32, 1.94]) this.kotak(1.5, 0.05, 0.62, bahan('#f97316'), 0, y, 0, g, true);
      for (const [i, y] of [0.1, 0.72, 1.34].entries()) {
        if (isi === 'kardus') for (let k = 0; k < 3; k++) { const h = 0.32 + ((k + i) % 2) * 0.12; this.kotak(0.42, h, 0.48, bahan(kardus[(k + i) % 4]), -0.48 + k * 0.48, y + h / 2, 0, g, true); }
        if (isi === 'buku') for (let k = 0; k < 9; k++) { const h = 0.28 + ((k * 7 + i) % 3) * 0.05; this.kotak(0.12, h, 0.4, bahan(buku[(k + i) % 6]), -0.6 + k * 0.15, y + h / 2, 0, g, true); }
        if (isi === 'alat') {
          this.kotak(0.5, 0.25, 0.4, bahan('#475569'), -0.4, y + 0.125, 0, g, true);              // kotak perkakas
          this.kotak(0.3, 0.35, 0.3, bahan('#facc15'), 0.15, y + 0.175, 0, g, true);              // printer label / mesin
          this.silinder(0.12, 0.34, bahan('#0ea5e9'), 0.5, y + 0.17, 0, g);                       // gulungan lakban / plastik
        }
      }
      this.gedung.add(g);
    };
    rakDi(gx, zDalam + arah * 0.55, 'kardus');
    rakDi(gx, zDalam + arah * 1.9, 'buku');
    if (r.z1 - r.z0 > 6.5) rakDi(gx, zDalam + arah * 3.25, 'alat');
    // tumpukan kardus di palet + troli dekat pintu gudang
    const zp = (r.utara ? r.z1 - 1.2 : r.z0 + 1.2);
    this.kotak(1.1, 0.12, 0.9, bahan('#92400e'), gx - 0.6, 0.06, zp, this.gedung, true);
    for (let k = 0; k < 5; k++) this.kotak(0.46, 0.4, 0.4, bahan(kardus[k % 4]), gx - 0.83 + (k % 2) * 0.47, 0.32 + Math.floor(k / 2) * 0.4, zp, this.gedung, true);
    const troli = new THREE.Group(); troli.position.set(gx + 0.8, 0, zp); troli.rotation.y = 0.4;
    this.kotak(0.5, 0.04, 0.7, bahan('#64748b'), 0, 0.12, 0, troli, true);
    this.kotak(0.5, 0.8, 0.04, bahan('#64748b'), 0, 0.52, -0.33, troli, true);
    this.kotak(0.4, 0.35, 0.5, bahan(kardus[1]), 0, 0.32, 0.03, troli, true);
    this.gedung.add(troli);
    const p = document.createElement('div'); p.className = 'ka-papan kecil gudang'; p.textContent = '📦 Gudang';
    const lp = new CSS2DObject(p); lp.position.set(gx, 2.35, zDalam + arah * 0.4); this.gedung.add(lp);
  }
  private turunMobil(e: Ent) {
    if (!e.mobil) return;
    this.scene.add(e.k.root); e.k.root.scale.setScalar(e.k.avatar.tinggi || 1);
    e.mobil.removeFromParent(); e.mobil = undefined;
  }

  /* ---------------- penempatan karakter kantor ---------------- */
  private kursiOf(id: number) {
    for (const r of this.ruang) { const i = r.anggota.findIndex((a) => a.id === id); if (i >= 0) return { r, k: r.kursi[i] }; }
    return null;
  }
  private tempatkan(e: Ent, dariLuar: boolean) {
    const s = e.d.status;
    if (s !== 'dlk') this.turunMobil(e);
    if (s !== 'kantor') {
      if (e.kegiatan) { e.kegiatan = ''; e.jalur = null; e.saatTiba = null; }
      if (s === 'dlk' && !e.mobil) { /* dibuat di atur() */ }
      return;
    }
    this.perabotLuar.get(e.d.id)?.removeFromParent(); this.perabotLuar.delete(e.d.id);
    if (e.kegiatan) return;                     // sedang rapat / ambil kopi: kembali sendiri
    const m = this.kursiOf(e.d.id);
    if (!m) return;
    if (dariLuar) {
      // baru absen: berjalan dari halte masuk lewat lobi ke mejanya
      const p = e.k.root.position;
      e.kegiatan = 'masuk';
      this.jalan(e, [{ x: p.x, z: p.z }, { x: -1.6, z: 0 }, { x: 1.5, z: 0 }, ...this.jalurKeMeja(m.r, m.k)], () => { e.kegiatan = ''; this.duduk(e, m.k); });
      return;
    }
    if (e.tempat !== 'meja' || e.jalur) { e.jalur = null; this.duduk(e, m.k); }
  }
  private duduk(e: Ent, k: Kursi) {
    e.k.root.position.set(k.x, 0, k.z); e.k.root.rotation.y = k.ry; e.k.pose = 'mengetik'; e.tempat = 'meja'; this.isiLabel(e);
  }
  private jalurKeMeja(r: Ruang, k: Kursi): V[] {
    const dalam = r.utara ? r.pintu.z - 0.7 : r.pintu.z + 0.7, lorong = k.lorong;
    return [{ x: r.pintu.x, z: 0 }, { x: r.pintu.x, z: r.pintu.z }, { x: lorong, z: dalam }, { x: lorong, z: k.z }, { x: k.x, z: k.z }];
  }
  private jalurKeKoridor(r: Ruang, k: Kursi): V[] { return this.jalurKeMeja(r, k).reverse(); }
  private jalan(e: Ent, jalur: V[], saatTiba: () => void) {
    e.jalur = jalur.slice(1); e.saatTiba = saatTiba; e.k.pose = 'jalan'; e.tempat = 'jalan'; this.isiLabel(e);
  }

  /* ---------------- rapat leader & ambil kopi (animasi berkala) ---------------- */
  private jadwal(t: number) {
    if (!this.rapat && t >= this.rapatBerikut) {
      const leader = [...this.ent.values()].filter((e) => e.d.leader && e.d.status === 'kantor' && e.tempat === 'meja' && !e.kegiatan).slice(0, this.tempatRapat.length);
      if (leader.length >= 2) {
        const xr = this.batas.xr, mx = xr + MEET / 2;
        this.rapat = { mulai: t, selesai: t + RAPAT_LAMA, ids: leader.map((e) => e.d.id) };
        leader.forEach((e, i) => {
          const m = this.kursiOf(e.d.id)!, kursi = this.tempatRapat[i];
          const masukMeet = [{ x: xr - 0.8, z: 0 }, { x: xr + 0.6, z: 0 }, { x: mx - 2.1, z: 0 }];
          const keKursi = kursi.x < mx ? [{ x: mx - 2.1, z: kursi.z }] : [{ x: mx - 2.1, z: -4 }, { x: mx + 2.1, z: -4 }, { x: mx + 2.1, z: kursi.z }];
          e.kegiatan = 'rapat';
          this.jalan(e, [{ x: m.k.x, z: m.k.z }, ...this.jalurKeKoridor(m.r, m.k), ...masukMeet, ...keKursi, { x: kursi.x, z: kursi.z }], () => {
            e.k.root.rotation.y = kursi.ry; e.k.pose = 'duduk'; e.tempat = 'rapat';
          });
        });
        this.opsi.saatAktivitas(`Rapat leader dimulai (${leader.length} orang): ${leader.map((e) => namaPendek(e.d.nama)).join(', ')}`);
        this.gambarTv(); this.perbaruiPapan();
      } else this.rapatBerikut = t + 60;
    }
    if (this.rapat && t >= this.rapat.selesai) {
      const xr = this.batas.xr, mx = xr + MEET / 2;
      for (const id of this.rapat.ids) {
        const e = this.ent.get(id); if (!e || e.kegiatan !== 'rapat') continue;
        e.k.bicara = false; e.k.emotePaksa = '';
        const m = this.kursiOf(id); if (!m) { e.kegiatan = ''; continue; }
        const p = e.k.root.position, kiri = p.x < mx;
        const keluar = kiri ? [{ x: mx - 2.1, z: p.z }] : [{ x: mx + 2.1, z: p.z }, { x: mx + 2.1, z: -4 }, { x: mx - 2.1, z: -4 }];
        this.jalan(e, [{ x: p.x, z: p.z }, ...keluar, { x: mx - 2.1, z: 0 }, { x: xr + 0.6, z: 0 }, { x: xr - 0.8, z: 0 }, ...this.jalurKeMeja(m.r, m.k)], () => {
          e.kegiatan = ''; if (e.d.status === 'kantor') this.duduk(e, m.k);
        });
      }
      this.opsi.saatAktivitas('Rapat leader selesai, kembali ke meja masing-masing');
      this.rapat = null; this.rapatBerikut = t + RAPAT_JEDA;
      this.gambarTv(); this.perbaruiPapan();
    }
    // rapat: leader bergiliran berbicara
    if (this.rapat && t >= this.giliranBerikut) {
      this.giliranBerikut = t + 3 + Math.random() * 2;
      const hadir = this.rapat.ids.map((id) => this.ent.get(id)).filter((e): e is Ent => !!e && e.tempat === 'rapat');
      hadir.forEach((e) => { e.k.bicara = false; e.k.emotePaksa = ''; });
      const pembicara = hadir[Math.floor(Math.random() * hadir.length)];
      if (pembicara) { pembicara.k.bicara = true; pembicara.k.emotePaksa = '💬'; }
    }
    if (t >= this.diskusiBerikut) { this.diskusiBerikut = t + 22 + Math.random() * 20; this.mulaiDiskusi(t); }
    if (t >= this.kopiBerikut) {
      this.kopiBerikut = t + 45 + Math.random() * 40;
      const calon = [...this.ent.values()].filter((e) => e.d.status === 'kantor' && e.tempat === 'meja' && !e.kegiatan);
      const e = calon[Math.floor(Math.random() * calon.length)];
      const m = e && this.kursiOf(e.d.id);
      if (e && m) {
        const zn = this.batas.zn, titik = { x: 5.6, z: zn + 1.5 };
        const pergi = [{ x: m.k.x, z: m.k.z }, ...this.jalurKeKoridor(m.r, m.k), { x: 5.6, z: 0 }, titik];
        e.kegiatan = 'kopi';
        this.jalan(e, pergi, () => {
          e.k.pose = 'berdiri'; e.k.root.rotation.y = Math.PI; e.tunggu = 7;
          e.saatTiba = () => this.jalan(e, [titik, { x: 5.6, z: 0 }, ...this.jalurKeMeja(m.r, m.k)], () => { e.kegiatan = ''; if (e.d.status === 'kantor') this.duduk(e, m.k); });
        });
      }
    }
  }

  /* ---------------- diskusi: satu karyawan mendatangi meja rekan (sedivisi atau antar divisi) ---------------- */
  private giliranBerikut = 0;
  private diskusiBerikut = 12;
  private nDiskusi = 0;
  private selang = new Set<ReturnType<typeof setInterval>>();
  private mulaiDiskusi(t: number) {
    if (this.nDiskusi >= 2) return;
    const bebas = [...this.ent.values()].filter((e) => e.d.status === 'kantor' && e.tempat === 'meja' && !e.kegiatan && !e.jalur);
    if (bebas.length < 2) return;
    const a = bebas[Math.floor(Math.random() * bebas.length)];
    const sama = bebas.filter((e) => e !== a && e.d.divisi === a.d.divisi), lain = bebas.filter((e) => e !== a && e.d.divisi !== a.d.divisi);
    const kolam = (Math.random() < 0.6 && sama.length) || !lain.length ? sama : lain;
    const b = kolam[Math.floor(Math.random() * kolam.length)];
    const ma = a && this.kursiOf(a.d.id), mb = b && this.kursiOf(b.d.id);
    if (!a || !b || !ma || !mb) return;
    // jalan lewat lorong antar meja, menyeberang di area depan ruangan agar tidak menembus meja
    const berdiri = mb.k.berdiri, lorongB = mb.k.lorong, lorongA = ma.k.lorong;
    const depanA = ma.r.utara ? ma.r.pintu.z - 0.7 : ma.r.pintu.z + 0.7;
    const keB = [{ x: lorongB, z: mb.k.z }, berdiri];
    const jalur = ma.r === mb.r
      ? [{ x: ma.k.x, z: ma.k.z }, { x: lorongA, z: ma.k.z }, { x: lorongA, z: depanA }, { x: lorongB, z: depanA }, ...keB]
      : [{ x: ma.k.x, z: ma.k.z }, ...this.jalurKeKoridor(ma.r, ma.k), { x: mb.r.pintu.x, z: 0 }, { x: mb.r.pintu.x, z: mb.r.pintu.z },
        { x: lorongB, z: mb.r.utara ? mb.r.pintu.z - 0.7 : mb.r.pintu.z + 0.7 }, ...keB];
    a.kegiatan = 'diskusi'; b.kegiatan = 'diskusi'; this.nDiskusi++;
    this.isiLabel(b);
    const antar = ma.r !== mb.r;
    this.opsi.saatAktivitas(`${namaPendek(a.d.nama)} (${a.d.divisi}) ${antar ? 'berdiskusi lintas divisi dengan' : 'berdiskusi dengan rekan'} ${namaPendek(b.d.nama)}${antar ? ` (${b.d.divisi})` : ''}`, 'diskusi');
    this.jalan(a, jalur, () => {
      const hadap = (dari: V, ke: V) => Math.atan2(ke.x - dari.x, ke.z - dari.z);
      a.k.root.rotation.y = hadap(berdiri, mb.k); a.k.pose = 'berdiri'; a.tempat = 'diskusi';
      b.k.root.rotation.y = hadap(mb.k, berdiri); b.k.pose = 'duduk';
      for (const e of [a, b]) { e.k.bicara = true; e.k.emotePaksa = '💬'; this.isiLabel(e); }
      // bergantian bicara, lalu kembali ke meja
      let giliran = 0;
      const tukar = () => { giliran++; a.k.bicara = giliran % 2 === 0; b.k.bicara = !a.k.bicara; };
      a.tunggu = 14 + Math.random() * 8;
      const selang = setInterval(tukar, 2600); this.selang.add(selang);
      a.saatTiba = () => {
        clearInterval(selang); this.selang.delete(selang);
        for (const e of [a, b]) { e.k.bicara = false; e.k.emotePaksa = ''; }
        b.kegiatan = ''; if (b.d.status === 'kantor' && !b.jalur) this.duduk(b, mb.k); else b.k.root.rotation.y = mb.k.ry;
        const pulang = ma.r === mb.r
          ? [berdiri, { x: lorongB, z: mb.k.z }, { x: lorongB, z: depanA }, { x: lorongA, z: depanA }, { x: lorongA, z: ma.k.z }, { x: ma.k.x, z: ma.k.z }]
          : [berdiri, ...[...keB].reverse().slice(1), { x: lorongB, z: mb.r.utara ? mb.r.pintu.z - 0.7 : mb.r.pintu.z + 0.7 }, { x: mb.r.pintu.x, z: mb.r.pintu.z }, { x: mb.r.pintu.x, z: 0 }, ...this.jalurKeMeja(ma.r, ma.k)];
        this.jalan(a, pulang, () => { a.kegiatan = ''; this.nDiskusi = Math.max(0, this.nDiskusi - 1); if (a.d.status === 'kantor') this.duduk(a, ma.k); });
      };
    });
    void t;
  }

  /* ---------------- papan nama & TV ---------------- */
  private perbaruiPapan() {
    for (const r of this.ruang) {
      if (!r.label) continue;
      const hadir = r.anggota.filter((a) => this.ent.get(a.id)?.d.status === 'kantor').length;
      r.label.innerHTML = `<b>${esc(r.nama)}</b><span>${hadir}/${r.anggota.length} di kantor</span>`;
      r.anggota.forEach((a, i) => {
        const on = this.ent.get(a.id)?.d.status === 'kantor';
        r.layar[i * 2].material = on ? bahan('#38bdf8', '#0ea5e9') : bahan('#0f172a');
        r.layar[i * 2 + 1].material = on ? bahan('#e0f2fe', '#7dd3fc') : bahan('#94a3b8');
      });
    }
    if (this.labelRuangMeet) this.labelRuangMeet.innerHTML = `<b>Ruang Meeting</b><span>${this.rapat ? `Rapat leader · ${this.rapat.ids.length} orang` : 'Kosong'}</span>`;
    this.labelRuangMeet?.classList.toggle('aktif', !!this.rapat);
  }
  private gambarTv() {
    if (!this.tv) return;
    const c = this.tv.kanvas.getContext('2d')!, d = new Date();
    const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
    const g = c.createLinearGradient(0, 0, 512, 256); g.addColorStop(0, '#0b1a33'); g.addColorStop(1, '#1e3a8a');
    c.fillStyle = g; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#e0f2fe'; c.font = 'bold 96px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(jam, 256, 125);
    c.font = '600 30px system-ui, sans-serif'; c.fillStyle = this.rapat ? '#fde68a' : '#93c5fd';
    c.fillText(this.rapat ? 'Rapat leader berlangsung' : 'Kantor AI · POSI', 256, 195);
    this.tv.tekstur.needsUpdate = true;
  }

  /* ---------------- primitif ---------------- */
  private kotak(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, induk: THREE.Object3D, bayangan = false, terima = false) {
    const k = new THREE.Mesh(UNIT, m); k.scale.set(w, h, d); k.position.set(x, y, z); k.castShadow = bayangan; k.receiveShadow = terima || bayangan; induk.add(k); return k;
  }
  private silinder(r: number, h: number, m: THREE.Material, x: number, y: number, z: number, induk: THREE.Object3D) {
    const k = new THREE.Mesh(SIL, m); k.scale.set(r, h, r); k.position.set(x, y, z); induk.add(k); return k;
  }
  private dindingKaca(xa: number, za: number, xb: number, zb: number, h: number) {
    const pj = Math.hypot(xb - xa, zb - za); if (pj < 0.05) return;
    const g = new THREE.Group(); g.position.set((xa + xb) / 2, 0, (za + zb) / 2); g.rotation.y = -Math.atan2(zb - za, xb - xa);
    this.kotak(pj, h, 0.05, this.kaca, 0, h / 2, 0, g);
    this.kotak(pj, 0.06, 0.08, bahan('#475569'), 0, h, 0, g);
    this.kotak(pj, 0.08, 0.08, bahan('#475569'), 0, 0.04, 0, g);
    this.gedung.add(g);
  }
  private jendela(x: number, y: number, z: number, _sisi: string) {
    const m = this.tema === 'gelap' ? bahan('#93c5fd', '#1e3a8a') : bahan('#bae6fd');
    this.kotak(2.2, 1.3, 0.04, m, x, y, z + 0.02, this.gedung);
    this.kotak(0.06, 1.3, 0.06, bahan('#e2e8f0'), x, y, z + 0.05, this.gedung);
  }
  private tanaman(x: number, z: number, s: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    this.silinder(0.2, 0.35, bahan('#b45309'), 0, 0.18, 0, g).castShadow = true;
    const d = new THREE.Mesh(BOLA, bahan('#16a34a')); d.scale.set(0.32, 0.45, 0.32); d.position.y = 0.7; d.castShadow = true; g.add(d);
    const d2 = new THREE.Mesh(BOLA, bahan('#22c55e')); d2.scale.set(0.22, 0.3, 0.22); d2.position.set(0.12, 0.95, 0.05); d2.castShadow = true; g.add(d2);
    this.gedung.add(g);
  }
  private rak(x: number, z: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.kotak(0.8, 1.6, 0.35, this.bahanTema.kayu, 0, 0.8, 0, g, true);
    ['#ef4444', '#3b82f6', '#f59e0b', '#10b981'].forEach((c, i) => this.kotak(0.6, 0.22, 0.25, bahan(c), 0, 0.35 + i * 0.36, 0.02, g));
    this.gedung.add(g);
  }
  private pohon(x: number, z: number) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.silinder(0.14, 1.2, bahan('#78350f'), 0, 0.6, 0, g).castShadow = true;
    const d = new THREE.Mesh(BOLA, bahan(this.tema === 'gelap' ? '#166534' : '#22c55e')); d.scale.set(0.95, 1.1, 0.95); d.position.y = 1.75; d.castShadow = true; g.add(d);
    this.luar.add(g);
  }
  private rumah(x: number, z: number, dinding: string, atap: string, ranjang: boolean) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.kotak(4.2, 2.6, 4.2, bahan(dinding), 0, 1.3, 0, g, true);
    const a = new THREE.Mesh(KERUCUT, bahan(atap)); a.scale.set(3.4, 1.6, 3.4); a.rotation.y = Math.PI / 4; a.position.y = 3.4; a.castShadow = true; g.add(a);
    this.kotak(0.06, 1.5, 0.9, bahan('#78350f'), 2.12, 0.75, 0, g);
    for (const zz of [-1.2, 1.2]) this.kotak(0.06, 0.8, 0.8, this.tema === 'gelap' ? bahan('#fde68a', '#f59e0b') : bahan('#bae6fd'), 2.12, 1.6, zz, g);
    if (ranjang) this.kotak(0.06, 0.5, 0.5, bahan('#ef4444'), 2.13, 2.3, 0, g);   // tanda palang merah sederhana
    this.luar.add(g);
  }
  private bersihkan(g: THREE.Group) {
    g.traverse((o) => { if (o instanceof CSS2DObject) o.element.remove(); });
    g.clear();
    if (g === this.luar) this.perabotLuar.clear();
  }

  /* ---------------- tema & kamera ---------------- */
  setTema(t: Tema) {
    this.tema = t;
    const gelap = t === 'gelap', T = this.bahanTema;
    this.scene.background = new THREE.Color(gelap ? '#0b1526' : '#e8eef6');
    T.tanah.color.set(gelap ? '#14261c' : '#d9f2d0'); T.lantai.color.set(gelap ? '#1e293b' : '#f1f5f9'); T.lobi.color.set(gelap ? '#273449' : '#e7e5e4');
    T.koridor.color.set(gelap ? '#334155' : '#ffffff'); T.dinding.color.set(gelap ? '#334155' : '#f8fafc'); T.jalan.color.set(gelap ? '#1f2937' : '#4b5563');
    T.trotoar.color.set(gelap ? '#374151' : '#d6d3d1'); T.kayu.color.set(gelap ? '#a16207' : '#d6a86a'); T.meeting.color.set(gelap ? '#1e293b' : '#e0e7ff');
    this.hemi.intensity = gelap ? 1.3 : 2.3; this.hemi.color.set(gelap ? '#9db4ff' : '#ffffff'); this.hemi.groundColor.set(gelap ? '#0f172a' : '#b7c4d6');
    this.mentari.intensity = gelap ? 0.7 : 2.2; this.mentari.color.set(gelap ? '#a5b4fc' : '#fff4e0');
    this.kaca.color.set(gelap ? '#60a5fa' : '#bfdbfe'); this.kaca.opacity = gelap ? 0.16 : 0.22;
    this.gedung.traverse((o) => {
      if (o.userData.malam) o.visible = gelap;
      if (o instanceof THREE.Mesh && o.userData.kap) o.material = this.kapLampu();
      if (o instanceof THREE.Mesh && o.userData.warnaDivisi) (o.material as THREE.MeshLambertMaterial).color.set(campur(o.userData.warnaDivisi, gelap ? '#0f172a' : '#ffffff', gelap ? 0.78 : 0.86));
    });
    this.wadah.classList.toggle('ka-gelap', gelap);
    if (this.dataTerakhir) { this.tandaLuar = ''; this.bangunLuar(this.dataTerakhir); }
  }
  private tandaiJarak() {
    this.wadah.classList.toggle('ka-jauh', this.cam.zoom < 24);
    this.wadah.classList.toggle('ka-jauh2', this.cam.zoom < 13);
  }
  private divisiSaya = '';
  /* hitung pusat & zoom agar kotak (x0..x1, z0..z1) pas di layar dari arah pandang awal */
  private pas(x0: number, x1: number, z0: number, z1: number, tinggi: number, ruangAtas: number) {
    const pusat = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), arah = new THREE.Vector3(46, 44, 50);
    const cam = this.cam.clone(); cam.position.copy(pusat).add(arah); cam.lookAt(pusat); cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse;
    let ax = Infinity, bx = -Infinity, ay = Infinity, by = -Infinity;
    for (const x of [x0, x1]) for (const y of [0, tinggi]) for (const z of [z0, z1]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(inv); ax = Math.min(ax, v.x); bx = Math.max(bx, v.x); ay = Math.min(ay, v.y); by = Math.max(by, v.y);
    }
    const w = this.wadah.clientWidth || 800, h = this.wadah.clientHeight || 500;
    const zoom = Math.min(w / (bx - ax), (h - ruangAtas) / (by - ay)) * 0.97;
    const tengah = new THREE.Vector3((ax + bx) / 2, (ay + by) / 2 - (ruangAtas / 2 - 23) / zoom, 0).applyMatrix4(cam.matrixWorld);
    const n = arah.clone().normalize(), target = tengah.clone().sub(n.multiplyScalar(tengah.y / n.y));
    return { target, zoom, arah };
  }
  /* sudut awal: langsung ke ruangan divisi pengguna (bila ada); semua = seluruh peta */
  sudutAwal(langsung = false, semua = false) {
    const { zn } = this.batas, L = this.luasLuar;
    const peta = this.pas(L.x0, L.x1, Math.min(zn, L.z0) - 1, L.z1, 3.5, 70);
    this.kontrol.minZoom = peta.zoom * 0.9; this.kontrol.maxZoom = Math.max(95, peta.zoom * 4);
    const r = semua ? undefined : this.ruang.find((x) => x.nama === this.divisiSaya);
    const tuju = r ? this.pas(r.x0 - 0.5, r.x1 + 0.5, r.z0 - 0.3, r.z1 + 0.3, 2.6, 110) : peta;
    if (r) tuju.zoom = Math.min(tuju.zoom, 70);
    if (langsung) {
      this.kontrol.target.copy(tuju.target); this.cam.position.copy(tuju.target).add(tuju.arah); this.cam.zoom = tuju.zoom; this.cam.updateProjectionMatrix();
    } else {
      this.cam.position.copy(this.kontrol.target).add(tuju.arah);
      this.animFokus = { dari: this.kontrol.target.clone(), ke: tuju.target, zDari: this.cam.zoom, zKe: tuju.zoom, t: 0 };
    }
    this.kontrol.update(); this.tandaiJarak();
  }
  punyaDivisi() { return this.ruang.some((x) => x.nama === this.divisiSaya); }
  private fokus(p: THREE.Vector3, zoom: number) {
    zoom = Math.min(this.kontrol.maxZoom, Math.max(this.kontrol.minZoom, zoom));
    this.animFokus = { dari: this.kontrol.target.clone(), ke: new THREE.Vector3(p.x, 0, p.z), zDari: this.cam.zoom, zKe: zoom, t: 0 };
  }
  /* tombol di layar & keyboard */
  zoomBy(f: number) { this.fokus(this.kontrol.target, this.cam.zoom * f); }
  putarBy(sudut: number) {
    const t = this.kontrol.target, v = this.cam.position.clone().sub(t).applyAxisAngle(new THREE.Vector3(0, 1, 0), sudut);
    this.animPutar = { dari: this.cam.position.clone().sub(t), ke: v, t: 0 };
  }
  private animPutar: { dari: THREE.Vector3; ke: THREE.Vector3; t: number } | null = null;
  private geserBy(dx: number, dz: number) {
    // geser relatif arah pandang kamera, besarnya mengikuti zoom
    const maju = new THREE.Vector3(); this.cam.getWorldDirection(maju); maju.y = 0; maju.normalize();
    const kanan = new THREE.Vector3().crossVectors(maju, new THREE.Vector3(0, 1, 0)).normalize();
    const s = 260 / this.cam.zoom, d = kanan.multiplyScalar(dx * s).add(maju.multiplyScalar(dz * s));
    this.kontrol.target.add(d); this.cam.position.add(d);
  }
  private batasiGeser() {
    // pusat pandang tidak boleh keluar dari area peta
    const L = this.luasLuar, zn = Math.min(this.batas.zn, L.z0), t = this.kontrol.target;
    const x = Math.min(L.x1, Math.max(L.x0, t.x)), z = Math.min(L.z1, Math.max(zn, t.z));
    if (x !== t.x || z !== t.z || t.y !== 0) { const d = new THREE.Vector3(x - t.x, -t.y, z - t.z); t.add(d); this.cam.position.add(d); }
  }
  fokusDivisi(nama: string) {
    const r = this.ruang.find((x) => x.nama === nama); if (!r) return;
    this.fokus(new THREE.Vector3((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2), Math.max(this.cam.zoom, 34));
  }
  pilih(id: number | null, fokus = false) {
    const lama = this.pilihan; this.pilihan = id;
    for (const i of [lama, id]) { const e = i != null ? this.ent.get(i) : undefined; if (e) this.isiLabel(e); }
    this.opsi.saatPilih(id);
    if (id != null && fokus) {
      const e = this.ent.get(id); if (e) { const p = new THREE.Vector3(); e.k.root.getWorldPosition(p); this.fokus(p, Math.max(this.cam.zoom, 42)); }
    }
  }
  ubahAvatar(id: number, av: Avatar) { const e = this.ent.get(id); if (e) { e.k.ubahAvatar(av); e.kunci = JSON.stringify(av); } }
  posisiLayar(id: number) { void id; return null; }

  /* ---------------- input ---------------- */
  private saatTekan = (ev: PointerEvent) => { this.tekan = { x: ev.clientX, y: ev.clientY }; };
  private saatLepas = (ev: PointerEvent) => {
    if (!this.tekan || Math.hypot(ev.clientX - this.tekan.x, ev.clientY - this.tekan.y) > 5) { this.tekan = null; return; }
    this.tekan = null;
    const id = this.kena(ev);
    this.pilih(id, id != null);
  };
  private tolakMenu = (ev: Event) => ev.preventDefault();
  private saatKlikGanda = (ev: MouseEvent) => {
    // klik ganda: karakter = detail; lantai ruangan = zoom ke ruangan; tempat lain = zoom ke titik itu
    const id = this.kena(ev as PointerEvent); if (id != null) return;
    const b = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1), this.cam);
    const hit = this.ray.intersectObjects(this.gedung.children, false).find((h) => h.object.userData.ruang);
    if (hit) { this.fokusDivisi(hit.object.userData.ruang); return; }
    const titik = new THREE.Vector3();
    if (this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), titik)) this.fokus(titik, this.cam.zoom * 1.8);
  };
  private saatTombol = (ev: KeyboardEvent) => {
    const el = ev.target as HTMLElement;
    if (ev.ctrlKey || ev.metaKey || ev.altKey || /INPUT|TEXTAREA|SELECT/.test(el?.tagName ?? '') || el?.isContentEditable || document.querySelector('.mask')) return;
    if (!this.wadah.isConnected || !this.wadah.offsetParent && !document.fullscreenElement) return;
    const k = ev.key.toLowerCase(), g = 0.35;
    const aksi: Record<string, () => void> = {
      arrowleft: () => this.geserBy(-g, 0), a: () => this.geserBy(-g, 0), arrowright: () => this.geserBy(g, 0), d: () => this.geserBy(g, 0),
      arrowup: () => this.geserBy(0, g), w: () => this.geserBy(0, g), arrowdown: () => this.geserBy(0, -g), s: () => this.geserBy(0, -g),
      q: () => this.putarBy(Math.PI / 4), e: () => this.putarBy(-Math.PI / 4),
      '+': () => this.zoomBy(1.35), '=': () => this.zoomBy(1.35), '-': () => this.zoomBy(1 / 1.35),
      r: () => this.sudutAwal(),
    };
    const f = aksi[k]; if (!f) return;
    ev.preventDefault(); f();
  };
  private saatGerak = (ev: PointerEvent) => { if (ev.buttons) return; this.renderer.domElement.classList.toggle('tunjuk', this.kena(ev) != null); };
  private kena(ev: PointerEvent): number | null {
    const b = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1), this.cam);
    const hit = this.ray.intersectObjects([...this.ent.values()].map((e) => e.k.root), true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && o.userData.id == null) o = o.parent;
    return o ? Number(o.userData.id) : null;
  }
  private ukur() {
    const w = this.wadah.clientWidth, h = this.wadah.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.label.setSize(w, h);
    Object.assign(this.cam, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 }); this.cam.updateProjectionMatrix();
  }

  /* ---------------- putaran animasi ---------------- */
  private tvMenit = -1;
  private putar = () => {
    this.raf = requestAnimationFrame(this.putar);
    const dt = Math.min(0.05, this.jam.getDelta()), t = this.jam.elapsedTime;
    if (this.animFokus) {
      const a = this.animFokus; a.t = Math.min(1, a.t + dt / 0.7); const s = a.t * a.t * (3 - 2 * a.t);
      const baru = a.dari.clone().lerp(a.ke, s), geser = baru.clone().sub(this.kontrol.target);
      this.kontrol.target.copy(baru); this.cam.position.add(geser);
      this.cam.zoom = a.zDari + (a.zKe - a.zDari) * s; this.cam.updateProjectionMatrix();
      if (a.t >= 1) this.animFokus = null;
    }
    if (this.animPutar) {
      const a = this.animPutar; a.t = Math.min(1, a.t + dt / 0.45); const k = a.t * a.t * (3 - 2 * a.t);
      const sd = Math.atan2(a.ke.x, a.ke.z) - Math.atan2(a.dari.x, a.dari.z), sudut = Math.atan2(Math.sin(sd), Math.cos(sd)) * k;
      this.cam.position.copy(this.kontrol.target).add(a.dari.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), sudut));
      if (a.t >= 1) this.animPutar = null;
    }
    this.batasiGeser();
    this.kontrol.update();
    if (this.dataTerakhir) this.jadwal(t);
    for (const e of this.ent.values()) {
      if (e.tunggu > 0) { e.tunggu -= dt; if (e.tunggu <= 0 && e.saatTiba) { const f = e.saatTiba; e.saatTiba = null; f(); } }
      else if (e.jalur && e.jalur.length) {
        const p = e.k.root.position, tuju = e.jalur[0], dx = tuju.x - p.x, dz = tuju.z - p.z, jarak = Math.hypot(dx, dz), langkah = LAJU * dt;
        if (jarak > 0.001) e.k.root.rotation.y = Math.atan2(dx, dz);
        if (jarak <= langkah) { p.x = tuju.x; p.z = tuju.z; e.jalur.shift(); }
        else { p.x += (dx / jarak) * langkah; p.z += (dz / jarak) * langkah; }
        if (!e.jalur.length) { e.jalur = null; const f = e.saatTiba; e.saatTiba = null; f?.(); this.isiLabel(e); }
      }
      if (e.mobil) {
        const m = e.mobil, [xa, xz] = this.jalanX;
        m.position.x += (e.mobilArah ?? 1) * (e.mobilLaju ?? 3) * dt;
        if (m.position.x > xz) { e.mobilArah = -1; m.rotation.y = Math.PI; m.position.z = this.jalanZ - 1.25; }
        if (m.position.x < xa) { e.mobilArah = 1; m.rotation.y = 0; m.position.z = this.jalanZ + 1.25; }
        m.position.y = Math.abs(Math.sin(t * 12 + e.d.id)) * 0.015;
      }
      e.k.perbarui(dt, t);
    }
    if (this.pilihan != null) {
      const e = this.ent.get(this.pilihan);
      if (e) { e.k.root.getWorldPosition(this.cincin.position); this.cincin.position.y = 0.04; this.cincin.visible = !e.mobil; this.cincin.scale.setScalar(1 + Math.sin(t * 4) * 0.06); }
    } else this.cincin.visible = false;
    const menit = new Date().getMinutes(); if (menit !== this.tvMenit) { this.tvMenit = menit; this.gambarTv(); }
    this.renderer.render(this.scene, this.cam);
    this.label.render(this.scene, this.cam);
  };

  hancurkan() {
    cancelAnimationFrame(this.raf);
    for (const x of this.selang) clearInterval(x);
    this.ro.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.saatTekan); el.removeEventListener('pointerup', this.saatLepas); el.removeEventListener('pointermove', this.saatGerak);
    el.removeEventListener('dblclick', this.saatKlikGanda); el.removeEventListener('contextmenu', this.tolakMenu); window.removeEventListener('keydown', this.saatTombol);
    this.kontrol.dispose();
    this.scene.traverse((o) => { if (o instanceof CSS2DObject) o.element.remove(); });
    this.tv?.tekstur.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
    el.remove(); this.label.domElement.remove();
  }
}

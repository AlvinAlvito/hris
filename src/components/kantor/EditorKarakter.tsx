'use client';
/* Editor tampilan karakter Kantor AI: pratinjau 3D berputar + pilihan kulit, rambut/hijab, baju, celana, aksesori, tinggi. */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Ikon } from '@/components/Ikon';
import { AKSESORI, GAYA_RAMBUT, Karakter, PILIHAN_BAJU, PILIHAN_CELANA, PILIHAN_HIJAB, PILIHAN_KULIT, PILIHAN_RAMBUT, type Avatar } from './karakter';

function Pratinjau({ avatar }: { avatar: Avatar }) {
  const wadah = useRef<HTMLDivElement>(null), kar = useRef<Karakter | null>(null);
  useEffect(() => {
    const el = wadah.current!, w = el.clientWidth || 240, h = el.clientHeight || 280;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2)); r.setSize(w, h); el.appendChild(r.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50);
    cam.position.set(0, 1.1, 4.2); cam.lookAt(0, 0.8, 0);
    scene.add(new THREE.HemisphereLight('#ffffff', '#94a3b8', 2.4));
    const d = new THREE.DirectionalLight('#ffffff', 1.8); d.position.set(2, 4, 3); scene.add(d);
    const alas = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 40), new THREE.MeshLambertMaterial({ color: '#cbd5e1' })); alas.position.y = -0.03; scene.add(alas);
    const k = new Karakter(avatar); kar.current = k; scene.add(k.root);
    const jam = new THREE.Clock(); let raf = 0;
    const putar = () => { raf = requestAnimationFrame(putar); const dt = jam.getDelta(); k.root.rotation.y = Math.sin(jam.elapsedTime * 0.7) * 0.75; k.perbarui(dt, jam.elapsedTime); r.render(scene, cam); };
    putar();
    return () => { cancelAnimationFrame(raf); r.dispose(); r.forceContextLoss(); r.domElement.remove(); kar.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { kar.current?.ubahAvatar(avatar); }, [avatar]);
  return <div ref={wadah} className="ka-pratinjau" />;
}

function Swatch({ daftar, nilai, ubah, label }: { daftar: string[]; nilai: string; ubah: (v: string) => void; label: string }) {
  return (<div className="ka-swatch" role="radiogroup" aria-label={label}>
    {daftar.map((c) => <button key={c} type="button" role="radio" aria-checked={nilai === c} aria-label={c} className={nilai === c ? 'on' : ''} style={{ background: c }} onClick={() => ubah(c)} />)}
    <label className="ka-swatch-lain" title="Warna lain"><input type="color" value={nilai} onChange={(e) => ubah(e.target.value)} /><Ikon n="plus" /></label>
  </div>);
}

export function EditorKarakter({ nama, awal, bawaan, simpan, tutup }: { nama: string; awal: Avatar; bawaan: Avatar; simpan: (a: Avatar | null) => Promise<void>; tutup: () => void }) {
  const [a, setA] = useState<Avatar>(awal), [kirim, setKirim] = useState(false);
  const set = <K extends keyof Avatar>(k: K, v: Avatar[K]) => setA((x) => ({ ...x, [k]: v }));
  const jalankan = async (v: Avatar | null) => { setKirim(true); try { await simpan(v); } finally { setKirim(false); } };
  const hijab = a.rambut === 'hijab';
  return (<>
    <h3><Ikon n="user" />Karakter {nama}</h3>
    <div className="ka-editor">
      <Pratinjau avatar={a} />
      <div className="ka-editor-isi">
        <label>Warna kulit</label><Swatch label="Warna kulit" daftar={PILIHAN_KULIT} nilai={a.kulit} ubah={(v) => set('kulit', v)} />
        <label>Gaya rambut</label>
        <div className="seg ka-pilih">{GAYA_RAMBUT.map(([k, t]) => <button key={k} type="button" className={a.rambut === k ? 'on' : ''}
          onClick={() => setA((x) => ({ ...x, rambut: k, warnaRambut: k === 'hijab' && !PILIHAN_HIJAB.includes(x.warnaRambut) ? PILIHAN_HIJAB[0] : k !== 'hijab' && x.rambut === 'hijab' ? PILIHAN_RAMBUT[0] : x.warnaRambut }))}>{t}</button>)}</div>
        {a.rambut !== 'botak' && <><label>{hijab ? 'Warna hijab' : 'Warna rambut'}</label>
          <Swatch label="Warna rambut" daftar={hijab ? PILIHAN_HIJAB : PILIHAN_RAMBUT} nilai={a.warnaRambut} ubah={(v) => set('warnaRambut', v)} /></>}
        <label>Warna baju</label><Swatch label="Warna baju" daftar={PILIHAN_BAJU} nilai={a.baju} ubah={(v) => set('baju', v)} />
        <label>Warna celana / rok</label><Swatch label="Warna celana" daftar={PILIHAN_CELANA} nilai={a.celana} ubah={(v) => set('celana', v)} />
        <label>Aksesori</label>
        <div className="seg ka-pilih">{AKSESORI.map(([k, t]) => <button key={k || 'x'} type="button" className={a.aksesori === k ? 'on' : ''} onClick={() => set('aksesori', k)}>{t}</button>)}</div>
        <label>Tinggi badan <span className="tiny muted">({Math.round((a.tinggi || 1) * 100)}%)</span></label>
        <input type="range" min={0.9} max={1.12} step={0.01} value={a.tinggi || 1} onChange={(e) => set('tinggi', Number(e.target.value))} />
      </div>
    </div>
    <div className="row" style={{ marginTop: 14 }}>
      <button className="btn ghost" disabled={kirim} onClick={() => { setA(bawaan); void jalankan(null); }}><Ikon n="undo-2" />Kembalikan bawaan</button>
      <button className="btn" disabled={kirim} onClick={() => jalankan(a)}><Ikon n="check" />{kirim ? 'Menyimpan…' : 'Simpan karakter'}</button>
    </div>
    <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={tutup}>Tutup</button>
  </>);
}

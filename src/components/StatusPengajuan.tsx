'use client';
/* Kartu geser "Status Pengajuan" di Beranda: pengajuan Dana / Refund / Cashback lebih dulu, lalu cuti, izin, dinas, lembur, dll.
   Dibuat pendek (satu baris per kartu) agar menu Layanan tetap terlihat tanpa menggulir. Tidak tampil bila tidak ada pengajuan. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ikon } from '@/components/Ikon';
import { api } from '@/lib/klien/api';

type Kartu = { kunci: string; grup: 'keuangan' | 'lain'; jenis: string; nama: string; status: string; nada: 'proses' | 'aksi' | 'ok' | 'tolak'; tautan: string };
const WARNA = { proses: 'b-blue', aksi: 'b-amber', ok: 'b-green', tolak: 'b-red' } as const;
const IKON: Record<string, string> = { 'Pengajuan Dana': 'hand-coins', 'Pengajuan Refund': 'undo-2', 'Pengajuan Cashback': 'banknote' };

export function StatusPengajuan({ pemicu }: { pemicu?: unknown }) {
  const [l, setL] = useState<Kartu[] | null>(null), [aktif, setAktif] = useState(0);
  const jalur = useRef<HTMLDivElement>(null);
  useEffect(() => { api<{ item: Kartu[] }>('beranda_pengajuan', {}, true).then((r) => setL(r.item)).catch(() => setL([])); }, [pemicu]);
  const geser = (n: number) => { const el = jalur.current?.children[n] as HTMLElement | undefined; if (el && jalur.current) jalur.current.scrollTo({ left: el.offsetLeft - jalur.current.offsetLeft, behavior: 'smooth' }); };
  const saatGulir = () => {
    const j = jalur.current; if (!j) return;
    const anak = [...j.children] as HTMLElement[];
    let dekat = 0, jarak = Infinity;
    anak.forEach((el, n) => { const d = Math.abs(el.offsetLeft - j.offsetLeft - j.scrollLeft); if (d < jarak) { jarak = d; dekat = n; } });
    setAktif(dekat);
  };
  if (!l || !l.length) return null;
  return (<>
    <div className="judul-seksi sp-judul"><span>Status Pengajuan <span className="sp-n">{l.length}</span></span>
      {l.length > 1 && <span className="sp-nav">
        <button type="button" aria-label="Sebelumnya" disabled={aktif === 0} onClick={() => geser(aktif - 1)}><Ikon n="chevron-left" /></button>
        <span className="tiny muted">{aktif + 1}/{l.length}</span>
        <button type="button" aria-label="Berikutnya" disabled={aktif >= l.length - 1} onClick={() => geser(aktif + 1)}><Ikon n="chevron-right" /></button></span>}</div>
    <div className="sp-jalur" ref={jalur} onScroll={saatGulir}>
      {l.map((k) => (
        <div key={k.kunci} className={'sp-kartu sp-' + k.grup}>
          <span className="sp-ik"><Ikon n={IKON[k.jenis] ?? 'send'} /></span>
          <div className="sp-isi">
            <div className="sp-jenis">{k.jenis}</div>
            <div className="sp-bawah" title={`${k.status} · ${k.nama}`}><span className={'badge ' + WARNA[k.nada]}>{k.status}</span><span className="sp-nama">{k.nama}</span></div>
          </div>
          <Link href={k.tautan} className="btn ghost sm auto sp-lihat">Lihat detail</Link>
        </div>))}
    </div>
  </>);
}

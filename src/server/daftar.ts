/* Daftar semua aksi API: nama aksi => fungsi penangan.
   Nama aksi sama dengan versi PHP (login, absen, kr_import, lap_harian, …). */
import type { Masukan } from '@/lib/http';

export type Penangan = (m: Masukan, req: Request) => Promise<unknown>;
export type KumpulanAksi = Record<string, Penangan>;

import { aksiAuth } from './aksi/auth';
import { aksiAbsen } from './aksi/absen';
import { aksiPengajuan } from './aksi/pengajuan';
import { aksiInfo } from './aksi/informasi';
import { aksiInbox } from './aksi/inbox';
import { aksiBranding } from './aksi/branding';
import { aksiPersetujuan } from './aksi/persetujuan';
import { aksiAdmin } from './aksi/admin';
import { aksiKaryawan } from './aksi/karyawan';
import { aksiDashboard } from './aksi/dashboard';
import { aksiLaporan } from './aksi/laporan';
import { aksiPayroll } from './aksi/payroll';
import { aksiOrganisasi } from './aksi/organisasi';
import { aksiRekap } from './aksi/rekap';
import { aksiNotifikasi } from './aksi/notifikasi';
import { aksiPengajuanAdmin } from './aksi/pengajuanAdmin';
import { aksiAsisten } from './aksi/asisten';
import { aksiRekrutmen } from './aksi/rekrutmen';
import { aksiKpi } from './aksi/kpi';
import { aksiLogKerja } from './aksi/logKerja';
import { aksiBackup } from './aksi/backup';
import { aksiAset } from './aksi/aset';
import { aksiTesRekrutmen } from './aksi/tesRekrutmen';
import { aksiAsetKaryawan } from './aksi/asetKaryawan';
import { aksiAsetFoto } from './aksi/asetFoto';
import { aksiProyek } from './aksi/proyek';
import { aksiBerandaPengajuan } from './aksi/berandaPengajuan';
import { aksiDana } from './aksi/dana';
import { aksiKebijakan } from './aksi/kebijakan';
import { aksiBpjs } from './aksi/bpjs';
import { aksiImporKaryawan } from './aksi/imporKaryawan';
import { aksiKlaim } from './aksi/klaim';
import { aksiKantor } from './aksi/kantor';
import { aksiMakanSiang } from './aksi/makanSiang';
import { aksiSlipBerkas } from './aksi/slipBerkas';

export const AKSI: KumpulanAksi = {
  ...aksiAuth, ...aksiAbsen, ...aksiPengajuan, ...aksiInfo, ...aksiInbox, ...aksiBranding,
  ...aksiPersetujuan, ...aksiAdmin, ...aksiKaryawan, ...aksiDashboard, ...aksiLaporan, ...aksiPayroll, ...aksiOrganisasi, ...aksiRekap, ...aksiNotifikasi, ...aksiPengajuanAdmin, ...aksiAsisten,
  ...aksiRekrutmen, ...aksiTesRekrutmen, ...aksiKpi, ...aksiLogKerja, ...aksiBackup, ...aksiAset, ...aksiAsetKaryawan, ...aksiAsetFoto, ...aksiProyek, ...aksiBerandaPengajuan, ...aksiDana, ...aksiKebijakan, ...aksiBpjs, ...aksiImporKaryawan, ...aksiKlaim, ...aksiKantor, ...aksiMakanSiang, ...aksiSlipBerkas,
};

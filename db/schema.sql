-- =====================================================================
-- Skema database Posi HRIS — Yayasan Pendidikan Posi
-- Aman dijalankan berulang (CREATE TABLE IF NOT EXISTS / INSERT IGNORE).
-- Kolom baru pada tabel lama ditambahkan otomatis oleh scripts/migrate.mjs (npm run migrate).
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS cabang (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  nama       VARCHAR(120) NOT NULL,
  tipe       ENUM('pusat','cabang','kegiatan') NOT NULL DEFAULT 'cabang',  -- pusat / perwakilan / lokasi kegiatan
  alamat     VARCHAR(255) NOT NULL DEFAULT '',
  lat        DECIMAL(10,7) NULL,
  lng        DECIMAL(10,7) NULL,
  radius     INT NOT NULL DEFAULT 200,
  aktif      TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (tipe), INDEX (aktif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS shift (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  nama        VARCHAR(80)  NOT NULL,
  jam_masuk   TIME NOT NULL,
  jam_pulang  TIME NOT NULL,
  toleransi   INT  NOT NULL DEFAULT 10,
  lintas_hari TINYINT(1) NOT NULL DEFAULT 0,   -- pulang di hari berikutnya (shift malam)
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_shift_nama (nama)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS unit_organisasi (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  nama       VARCHAR(120) NOT NULL,
  kode       VARCHAR(20)  NOT NULL DEFAULT '',
  tingkat    ENUM('direksi','divisi','departemen','unit') NOT NULL DEFAULT 'divisi',
  induk_id   INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (induk_id), INDEX (tingkat),
  CONSTRAINT fk_unit_induk FOREIGN KEY (induk_id) REFERENCES unit_organisasi(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jabatan (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  nama       VARCHAR(120) NOT NULL,
  unit_id    INT NULL,
  atasan_jabatan_id INT NULL,                  -- jabatan yang membawahi (melapor ke)
  jenis      ENUM('struktural','fungsional','staf') NOT NULL DEFAULT 'staf',
  keterangan VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (unit_id), INDEX (atasan_jabatan_id),
  CONSTRAINT fk_jabatan_unit FOREIGN KEY (unit_id) REFERENCES unit_organisasi(id) ON DELETE SET NULL,
  CONSTRAINT fk_jabatan_atasan FOREIGN KEY (atasan_jabatan_id) REFERENCES jabatan(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  nik           VARCHAR(50)  NOT NULL UNIQUE,
  nama          VARCHAR(120) NOT NULL,
  jabatan       VARCHAR(120) NOT NULL DEFAULT 'Staff',
  dept          VARCHAR(120) NOT NULL DEFAULT '',
  pin_hash      VARCHAR(255) NOT NULL,
  tgl_masuk     DATE         NOT NULL,
  role          ENUM('karyawan','atasan','finance','admin','direktur') NOT NULL DEFAULT 'karyawan',
  akses         VARCHAR(20) NOT NULL DEFAULT '',          -- akses terbatas: 'aset' = akun GA (hanya menu Aset); kosong = sesuai peran
  cuti_mode     ENUM('auto','on','off')             NOT NULL DEFAULT 'auto',
  jatah         INT          NOT NULL DEFAULT 12,
  lokasi_mode   ENUM('kantor','lapangan','bebas')   NOT NULL DEFAULT 'kantor',
  min_jarak_km  DECIMAL(5,2) NOT NULL DEFAULT 2.50,
  base_lat      DECIMAL(10,7) NULL,
  base_lng      DECIMAL(10,7) NULL,
  base_label    VARCHAR(150) NOT NULL DEFAULT '',
  base_set_by   VARCHAR(120) NOT NULL DEFAULT '',
  base_set_at   DATETIME     NULL,
  cabang_id     INT          NULL,
  jam_mode      ENUM('tetap','shift','fleksibel') NOT NULL DEFAULT 'tetap',
  shift_id      INT          NULL,              -- shift bawaan bila jam_mode='shift'
  target_menit  INT          NOT NULL DEFAULT 480,
  inti_mulai    TIME         NULL,              -- jam inti (opsional, mode fleksibel)
  inti_selesai  TIME         NULL,
  libur_hari    VARCHAR(20)  NULL,              -- hari libur mingguan (1-7 ISO, koma). NULL=bawaan, '0'=tidak ada
  -- ---- data kepegawaian ----
  atasan_id     INT          NULL,              -- atasan langsung (struktur organisasi)
  unit_id       INT          NULL,              -- unit organisasi (master unit_organisasi); teks di kolom dept
  jabatan_id    INT          NULL,              -- jabatan (master jabatan); teks di kolom jabatan
  level_jabatan ENUM('','staff','senior_staff','supervisor','manager','direktur') NOT NULL DEFAULT '',  -- jenjang jabatan
  status_kerja  ENUM('tetap','kontrak','probation','magang','harian','freelance') NOT NULL DEFAULT 'tetap',
  kontrak_mulai DATE         NULL,
  kontrak_selesai DATE       NULL,
  tgl_keluar    DATE         NULL,
  alasan_keluar VARCHAR(255) NOT NULL DEFAULT '',   -- diisi saat dinonaktifkan (resign, kontrak habis, dll)
  -- ---- biodata ----
  jk            ENUM('','L','P') NOT NULL DEFAULT '',
  tempat_lahir  VARCHAR(80)  NOT NULL DEFAULT '',
  tgl_lahir     DATE         NULL,
  agama         VARCHAR(30)  NOT NULL DEFAULT '',
  status_nikah  ENUM('','lajang','menikah','cerai') NOT NULL DEFAULT '',
  no_ktp        VARCHAR(30)  NOT NULL DEFAULT '',
  npwp          VARCHAR(30)  NOT NULL DEFAULT '',
  no_hp         VARCHAR(30)  NOT NULL DEFAULT '',
  email         VARCHAR(120) NOT NULL DEFAULT '',
  alamat        VARCHAR(255) NOT NULL DEFAULT '',
  alamat_domisili VARCHAR(255) NOT NULL DEFAULT '',
  pendidikan    VARCHAR(40)  NOT NULL DEFAULT '',
  jurusan       VARCHAR(100) NOT NULL DEFAULT '',
  institusi     VARCHAR(120) NOT NULL DEFAULT '',
  bank_nama     VARCHAR(60)  NOT NULL DEFAULT '',
  bank_rekening VARCHAR(40)  NOT NULL DEFAULT '',
  bank_atas_nama VARCHAR(120) NOT NULL DEFAULT '',
  bpjs_kes_no   VARCHAR(30)  NOT NULL DEFAULT '',
  bpjs_tk_no    VARCHAR(30)  NOT NULL DEFAULT '',
  darurat_nama  VARCHAR(120) NOT NULL DEFAULT '',
  darurat_hubungan VARCHAR(40) NOT NULL DEFAULT '',
  darurat_hp    VARCHAR(30)  NOT NULL DEFAULT '',
  foto_profil   VARCHAR(120) NOT NULL DEFAULT '',
  -- ---- preferensi tampilan ----
  tema          VARCHAR(20)  NOT NULL DEFAULT '',
  mode_tampilan ENUM('auto','terang','gelap') NOT NULL DEFAULT 'auto',
  aktif         TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (role), INDEX (aktif), INDEX (cabang_id), INDEX (jam_mode), INDEX (atasan_id), INDEX (kontrak_selesai),
  CONSTRAINT fk_user_cabang FOREIGN KEY (cabang_id) REFERENCES cabang(id) ON DELETE SET NULL,
  CONSTRAINT fk_user_shift FOREIGN KEY (shift_id) REFERENCES shift(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS absensi (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT  NOT NULL,
  tanggal     DATE NOT NULL,
  mode        VARCHAR(20)  NOT NULL DEFAULT 'kantor',
  in_time     TIME NULL,
  in_photo    VARCHAR(200) NOT NULL DEFAULT '',
  in_lat      DECIMAL(10,7) NULL,
  in_lng      DECIMAL(10,7) NULL,
  in_jarak    INT NULL,
  in_luar     TINYINT(1) NOT NULL DEFAULT 0,
  out_time    TIME NULL,
  out_photo   VARCHAR(200) NOT NULL DEFAULT '',
  out_lat     DECIMAL(10,7) NULL,
  out_lng     DECIMAL(10,7) NULL,
  out_jarak   INT NULL,
  out_luar    TINYINT(1) NOT NULL DEFAULT 0,
  base_label  VARCHAR(150) NOT NULL DEFAULT '',
  cabang_id   INT NULL,
  cabang_nama VARCHAR(120) NOT NULL DEFAULT '',
  jam_mode    VARCHAR(12) NOT NULL DEFAULT 'tetap',
  kerja_dari  VARCHAR(10) NOT NULL DEFAULT '',     -- 'wfh' / 'dlk' bila absen dengan izin kerja di luar kantor
  izin_sesi   VARCHAR(10) NOT NULL DEFAULT '',     -- 'pagi' / 'siang' bila izin setengah hari (data lama); 'awal' = izin pulang lebih awal disetujui
  shift_id    INT NULL,
  shift_nama  VARCHAR(80) NOT NULL DEFAULT '',
  jadwal_in   TIME NULL,                        -- jam masuk seharusnya (tetap/shift)
  jadwal_out  TIME NULL,
  target_menit INT NOT NULL DEFAULT 0,
  kurang_menit INT NOT NULL DEFAULT 0,
  lembur_menit INT NOT NULL DEFAULT 0,
  tgl_pulang  DATE NULL,                        -- diisi bila clock out lewat tengah malam
  langgar_inti TINYINT(1) NOT NULL DEFAULT 0,
  terlambat   TINYINT(1) NOT NULL DEFAULT 0,
  menit_telat INT NOT NULL DEFAULT 0,
  menit_kerja INT NOT NULL DEFAULT 0,
  telat_diizinkan TINYINT(1) NOT NULL DEFAULT 0,  -- pengajuan izin terlambat disetujui
  lupa_out    TINYINT(1) NOT NULL DEFAULT 0,      -- clock in tanpa clock out, sudah lewat batas wajar
  dikoreksi   TINYINT(1) NOT NULL DEFAULT 0,      -- pernah diperbaiki HR / Direktur
  koreksi_oleh VARCHAR(150) NOT NULL DEFAULT '',
  koreksi_catatan VARCHAR(1000) NOT NULL DEFAULT '',
  tgl_koreksi DATETIME NULL,
  -- persetujuan absensi oleh Supervisor (timnya) / HC / Super Admin; ditolak = dihitung tidak hadir
  approval    ENUM('menunggu','disetujui','ditolak') NOT NULL DEFAULT 'menunggu',
  approval_oleh VARCHAR(150) NOT NULL DEFAULT '',
  approval_catatan VARCHAR(1000) NOT NULL DEFAULT '',
  tgl_approval DATETIME NULL,
  ip          VARCHAR(45)  NOT NULL DEFAULT '',
  ua          VARCHAR(255) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_tgl (user_id, tanggal),
  INDEX (tanggal), INDEX (cabang_id), INDEX (approval),
  CONSTRAINT fk_abs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jadwal_shift (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  user_id  INT  NOT NULL,
  tanggal  DATE NOT NULL,
  shift_id INT  NULL,                            -- NULL = dijadwalkan LIBUR
  catatan  VARCHAR(150) NOT NULL DEFAULT '',
  tukar_id INT NULL,
  asal     VARCHAR(20) NOT NULL DEFAULT 'manual',
  dibuat_oleh VARCHAR(120) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_jadwal (user_id, tanggal),
  INDEX (tanggal),
  CONSTRAINT fk_jadwal_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_jadwal_shift FOREIGN KEY (shift_id) REFERENCES shift(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pengajuan (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  jenis         ENUM('ganti_shift','libur','lembur','lupa_in','lupa_out','izin_telat','pulang_awal') NOT NULL,   -- ganti_shift & libur: data lama
  tanggal       DATE NOT NULL,
  tanggal2      DATE NULL,               -- libur pengganti (untuk pindah libur)
  shift_id      INT NULL,                -- shift yang diminta (ganti shift)
  jam_mulai     TIME NULL,               -- lembur; jam sebenarnya untuk lupa clock in / out; perkiraan tiba untuk izin terlambat
  jam_selesai   TIME NULL,
  menit         INT NOT NULL DEFAULT 0,  -- durasi lembur yang diajukan
  jenis_lembur  ENUM('biasa','event_onsite','event_rumah') NOT NULL DEFAULT 'biasa',  -- tarif lembur (event online hari Minggu: on site / di rumah)
  lokasi_lembur ENUM('','kantor','rumah') NOT NULL DEFAULT '',  -- lokasi lembur (sejak 27 Nov 2026); event: mengikuti jenis_lembur
  alasan        VARCHAR(1000) NOT NULL DEFAULT '',
  bukti_link    VARCHAR(1000) NOT NULL DEFAULT '',
  dibuat_oleh   VARCHAR(150) NOT NULL DEFAULT '',  -- diisi bila dibuat HC / Super Admin atas nama karyawan
  status        ENUM('Menunggu Rekomendasi','Menunggu HR','Disetujui','Ditolak Kepala Toko','Ditolak HR','Dibatalkan')
                NOT NULL DEFAULT 'Menunggu HR',
  rekomendasi   ENUM('','Direkomendasikan','Tidak Direkomendasikan') NOT NULL DEFAULT '',
  perekomendasi VARCHAR(150) NOT NULL DEFAULT '',
  catatan_rekomendasi VARCHAR(1000) NOT NULL DEFAULT '',
  approver      VARCHAR(150) NOT NULL DEFAULT '',
  catatan_hr    VARCHAR(1000) NOT NULL DEFAULT '',
  jadwal_sebelum VARCHAR(80) NOT NULL DEFAULT '',
  jadwal_sesudah VARCHAR(80) NOT NULL DEFAULT '',
  tgl_rekomendasi DATETIME NULL,
  tgl_putusan     DATETIME NULL,
  dibayar_periode CHAR(7) NULL,               -- lembur / DLK: sudah direkap & dibayar di periode gaji ini (ditandai HC)
  dibayar_at      DATETIME NULL,
  dibayar_oleh    VARCHAR(150) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (status), INDEX (tanggal), INDEX (jenis),
  CONSTRAINT fk_pengajuan_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_pengajuan_shift FOREIGN KEY (shift_id) REFERENCES shift(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tukar_jadwal (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  jenis         ENUM('shift','libur') NOT NULL DEFAULT 'shift',
  pemohon_id    INT  NOT NULL,
  tgl_pemohon   DATE NOT NULL,
  rekan_id      INT  NOT NULL,
  tgl_rekan     DATE NOT NULL,
  alasan        VARCHAR(255) NOT NULL DEFAULT '',
  bukti_link    VARCHAR(1000) NOT NULL DEFAULT '',
  status        ENUM('Menunggu Rekan','Menunggu Rekomendasi','Menunggu HR','Disetujui','Ditolak Rekan','Ditolak Kepala Toko','Ditolak HR','Dibatalkan')
                NOT NULL DEFAULT 'Menunggu Rekan',
  rekomendasi   ENUM('','Direkomendasikan','Tidak Direkomendasikan') NOT NULL DEFAULT '',
  perekomendasi VARCHAR(150) NOT NULL DEFAULT '',
  catatan_rekomendasi VARCHAR(255) NOT NULL DEFAULT '',
  tgl_rekomendasi DATETIME NULL,
  catatan_rekan VARCHAR(255) NOT NULL DEFAULT '',
  catatan_hr    VARCHAR(255) NOT NULL DEFAULT '',
  approver      VARCHAR(150) NOT NULL DEFAULT '',
  -- rekaman kondisi sebelum & sesudah tukar, agar jejaknya tetap terbaca
  shift_pemohon_sebelum VARCHAR(80) NOT NULL DEFAULT '',
  shift_rekan_sebelum   VARCHAR(80) NOT NULL DEFAULT '',
  shift_pemohon_sesudah VARCHAR(80) NOT NULL DEFAULT '',
  shift_rekan_sesudah   VARCHAR(80) NOT NULL DEFAULT '',
  tgl_respon_rekan DATETIME NULL,
  tgl_putusan      DATETIME NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (pemohon_id), INDEX (rekan_id), INDEX (status), INDEX (tgl_pemohon),
  CONSTRAINT fk_tukar_pemohon FOREIGN KEY (pemohon_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tukar_rekan   FOREIGN KEY (rekan_id)   REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cuti (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  jenis       VARCHAR(40) NOT NULL,
  mulai       DATE NOT NULL,
  selesai     DATE NOT NULL,
  hari        INT  NOT NULL,
  alasan      TEXT NOT NULL,
  bukti_link  VARCHAR(1000) NOT NULL DEFAULT '',
  dibuat_oleh VARCHAR(150) NOT NULL DEFAULT '',   -- diisi bila dibuat HC / Super Admin atas nama karyawan
  status      ENUM('Menunggu','Disetujui','Ditolak','Dibatalkan') NOT NULL DEFAULT 'Menunggu',
  approver    VARCHAR(150) NOT NULL DEFAULT '',
  catatan     TEXT NULL,
  tgl_putusan DATETIME NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (status), INDEX (mulai),
  CONSTRAINT fk_cuti_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Keterangan ketidakhadiran: penjelasan saat karyawan tidak absen sama sekali
-- (sakit/izin/keperluan pribadi/libur di luar cuti). Diisi karyawan, dikonfirmasi
-- Kepala Toko (rekomendasi) lalu HR (keputusan). Tidak memotong saldo cuti.
CREATE TABLE IF NOT EXISTS ketidakhadiran (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  tanggal       DATE NOT NULL,
  jenis         ENUM('sakit','izin','keperluan','libur','lainnya','setengah_hari','wfh','dlk') NOT NULL DEFAULT 'izin',
  sesi          ENUM('','pagi','siang') NOT NULL DEFAULT '',    -- khusus izin setengah hari
  alasan        VARCHAR(1000) NOT NULL DEFAULT '',
  bukti_link    VARCHAR(1000) NOT NULL DEFAULT '',
  dibuat_oleh   VARCHAR(150) NOT NULL DEFAULT '',  -- diisi bila dibuat HC / Super Admin atas nama karyawan
  status        ENUM('Menunggu Rekomendasi','Menunggu HR','Disetujui','Ditolak Kepala Toko','Ditolak HR','Dibatalkan')
                NOT NULL DEFAULT 'Menunggu HR',
  rekomendasi   ENUM('','Direkomendasikan','Tidak Direkomendasikan') NOT NULL DEFAULT '',
  perekomendasi VARCHAR(150) NOT NULL DEFAULT '',
  catatan_rekomendasi VARCHAR(1000) NOT NULL DEFAULT '',
  approver      VARCHAR(150) NOT NULL DEFAULT '',
  catatan_hr    VARCHAR(1000) NOT NULL DEFAULT '',
  tgl_rekomendasi DATETIME NULL,
  tgl_putusan     DATETIME NULL,
  dibayar_periode CHAR(7) NULL,               -- lembur / DLK: sudah direkap & dibayar di periode gaji ini (ditandai HC)
  dibayar_at      DATETIME NULL,
  dibayar_oleh    VARCHAR(150) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (status), INDEX (tanggal), INDEX (jenis),
  CONSTRAINT fk_ket_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- BERKAS PRIVAT (dokumen karyawan, bukti reimburse, lampiran kasbon)
-- File disimpan di folder private/ di luar web root, diunduh lewat api.php
-- dengan pemeriksaan hak akses.
-- =====================================================================
CREATE TABLE IF NOT EXISTS berkas (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,                       -- karyawan pemilik
  kategori    VARCHAR(20)  NOT NULL DEFAULT 'dokumen',  -- dokumen | reimburse | kasbon
  ref_id      INT NULL,                           -- id reimburse / kasbon
  jenis       VARCHAR(60)  NOT NULL DEFAULT '',   -- KTP, Kontrak, Ijazah, Nota, ...
  nama_asli   VARCHAR(200) NOT NULL DEFAULT '',
  path        VARCHAR(200) NOT NULL,
  mime        VARCHAR(80)  NOT NULL DEFAULT '',
  ukuran      INT NOT NULL DEFAULT 0,
  berlaku_sampai DATE NULL,
  diunggah_oleh INT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (kategori, ref_id),
  CONSTRAINT fk_berkas_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- INFORMASI: pengumuman & kalender libur
-- =====================================================================
CREATE TABLE IF NOT EXISTS pengumuman (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  judul       VARCHAR(150) NOT NULL,
  isi         TEXT NOT NULL,
  penting     TINYINT(1) NOT NULL DEFAULT 0,
  cabang_id   INT NULL,                           -- NULL = untuk semua lokasi
  mulai       DATE NOT NULL,
  sampai      DATE NULL,
  dibuat_oleh INT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (mulai), INDEX (sampai)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pengumuman_baca (
  pengumuman_id INT NOT NULL,
  user_id       INT NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (pengumuman_id, user_id),
  CONSTRAINT fk_pb_p FOREIGN KEY (pengumuman_id) REFERENCES pengumuman(id) ON DELETE CASCADE,
  CONSTRAINT fk_pb_u FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hari_libur (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  tanggal  DATE NOT NULL,
  nama     VARCHAR(120) NOT NULL,
  jenis    ENUM('nasional','cuti_bersama','perusahaan') NOT NULL DEFAULT 'nasional',
  UNIQUE KEY uq_libur_tgl (tanggal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- REIMBURSE: karyawan ajukan -> HR verifikasi -> Finance setujui & bayar
-- =====================================================================
CREATE TABLE IF NOT EXISTS reimburse (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  kategori      VARCHAR(60)  NOT NULL,
  kegiatan      VARCHAR(150) NOT NULL DEFAULT '',   -- mis. nama olimpiade / event
  tanggal       DATE NOT NULL,                      -- tanggal transaksi pada nota
  nominal       BIGINT NOT NULL,
  keterangan    VARCHAR(255) NOT NULL DEFAULT '',
  bukti_link    VARCHAR(1000) NOT NULL DEFAULT '',
  status        ENUM('Menunggu HR','Menunggu Finance','Disetujui','Dibayar','Ditolak HR','Ditolak Finance','Dibatalkan')
                NOT NULL DEFAULT 'Menunggu HR',
  hr_oleh       VARCHAR(150) NOT NULL DEFAULT '',
  hr_catatan    VARCHAR(255) NOT NULL DEFAULT '',
  tgl_hr        DATETIME NULL,
  fin_oleh      VARCHAR(150) NOT NULL DEFAULT '',
  fin_catatan   VARCHAR(255) NOT NULL DEFAULT '',
  tgl_fin       DATETIME NULL,
  nominal_disetujui BIGINT NULL,
  metode_bayar  ENUM('','transfer','gaji') NOT NULL DEFAULT '',
  periode_gaji  CHAR(7) NULL,                       -- YYYY-MM bila dibayar lewat gaji
  tgl_bayar     DATE NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (status), INDEX (tanggal), INDEX (periode_gaji),
  CONSTRAINT fk_rb_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- KASBON / PINJAMAN: HR -> Finance, cicilan dipotong lewat payroll
-- =====================================================================
CREATE TABLE IF NOT EXISTS kasbon (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  nominal       BIGINT NOT NULL,
  tenor         INT NOT NULL DEFAULT 1,             -- jumlah bulan cicilan
  cicilan       BIGINT NOT NULL,                    -- potongan per bulan
  alasan        VARCHAR(255) NOT NULL DEFAULT '',
  bukti_link    VARCHAR(1000) NOT NULL DEFAULT '',
  status        ENUM('Menunggu HR','Menunggu Finance','Aktif','Lunas','Ditolak HR','Ditolak Finance','Dibatalkan')
                NOT NULL DEFAULT 'Menunggu HR',
  hr_oleh       VARCHAR(150) NOT NULL DEFAULT '',
  hr_catatan    VARCHAR(255) NOT NULL DEFAULT '',
  tgl_hr        DATETIME NULL,
  fin_oleh      VARCHAR(150) NOT NULL DEFAULT '',
  fin_catatan   VARCHAR(255) NOT NULL DEFAULT '',
  tgl_fin       DATETIME NULL,
  tgl_cair      DATE NULL,
  mulai_potong  CHAR(7) NULL,                       -- periode gaji pertama yang dipotong
  terbayar      BIGINT NOT NULL DEFAULT 0,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (status),
  CONSTRAINT fk_ks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kasbon_bayar (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  kasbon_id   INT NOT NULL,
  periode     CHAR(7) NOT NULL,
  nominal     BIGINT NOT NULL,
  sumber      ENUM('gaji','manual') NOT NULL DEFAULT 'gaji',
  slip_id     INT NULL,
  catatan     VARCHAR(255) NOT NULL DEFAULT '',
  dicatat_oleh VARCHAR(150) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (kasbon_id), INDEX (periode),
  CONSTRAINT fk_kb_ks FOREIGN KEY (kasbon_id) REFERENCES kasbon(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- PAYROLL
-- =====================================================================
CREATE TABLE IF NOT EXISTS komponen_gaji (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  kode        VARCHAR(12)  NOT NULL,
  nama        VARCHAR(80)  NOT NULL,
  jenis       ENUM('tunjangan','potongan') NOT NULL DEFAULT 'tunjangan',
  hitung      ENUM('bulanan','per_hadir') NOT NULL DEFAULT 'bulanan',   -- per_hadir = nominal x hari hadir
  kena_pajak  TINYINT(1) NOT NULL DEFAULT 1,
  masuk_bpjs  TINYINT(1) NOT NULL DEFAULT 0,        -- termasuk dasar upah BPJS (tunjangan tetap)
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  urut        INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_komp_kode (kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gaji_karyawan (
  user_id       INT PRIMARY KEY,
  gaji_pokok    BIGINT NOT NULL DEFAULT 0,
  ptkp          ENUM('TK/0','TK/1','TK/2','TK/3','K/0','K/1','K/2','K/3') NOT NULL DEFAULT 'TK/0',
  ikut_bpjs_kes TINYINT(1) NOT NULL DEFAULT 1,
  ikut_bpjs_tk  TINYINT(1) NOT NULL DEFAULT 1,      -- JHT, JKK, JKM
  ikut_jp       TINYINT(1) NOT NULL DEFAULT 1,
  dasar_bpjs    BIGINT NULL,                        -- (lama) dasar upah BPJS bersama; sekarang dipakai bila upah per program kosong
  upah_bpjs_tk  BIGINT NULL,                        -- upah BPJS Ketenagakerjaan (menu BPJS); kosong = gaji pokok + tunjangan tetap
  upah_bpjs_kes BIGINT NULL,                        -- upah BPJS Kesehatan (menu BPJS); kosong = gaji pokok + tunjangan tetap
  dapat_lembur  TINYINT(1) NOT NULL DEFAULT 1,
  lembur_tanpa_batas TINYINT(1) NOT NULL DEFAULT 0,  -- driver: lembur tanpa batas maksimal jam, hanya lembur biasa (arahan HRD Des 2026)
  kena_pph21    TINYINT(1) NOT NULL DEFAULT 1,
  diubah_oleh   VARCHAR(150) NOT NULL DEFAULT '',
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_gk_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Peserta BPJS yang bukan karyawan HRIS (tidak punya akun, tidak masuk payroll), mis. didaftarkan yayasan atas arahan HRD.
-- Ikut dihitung di menu BPJS (jumlah peserta, total iuran, Excel rincian). Satu baris per program (tk / kes).
CREATE TABLE IF NOT EXISTS bpjs_peserta_lain (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  jenis       ENUM('tk','kes') NOT NULL,
  nama        VARCHAR(150) NOT NULL,
  kartu       VARCHAR(30)  NOT NULL DEFAULT '',     -- KPJ (TK) / nomor kartu (Kesehatan)
  no_ktp      VARCHAR(30)  NOT NULL DEFAULT '',
  tgl_lahir   DATE NULL,
  upah        BIGINT NOT NULL DEFAULT 0,
  ikut_jp     TINYINT(1) NOT NULL DEFAULT 0,
  keterangan  VARCHAR(200) NOT NULL DEFAULT '',
  diubah_oleh VARCHAR(150) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (jenis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gaji_komponen (
  user_id     INT NOT NULL,
  komponen_id INT NOT NULL,
  nominal     BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, komponen_id),
  CONSTRAINT fk_gkm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_gkm_komp FOREIGN KEY (komponen_id) REFERENCES komponen_gaji(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- PPh 21 & penghasilan sebelum aplikasi dipakai (untuk hitungan akhir tahun)
CREATE TABLE IF NOT EXISTS pajak_saldo_awal (
  user_id     INT NOT NULL,
  tahun       INT NOT NULL,
  bruto       BIGINT NOT NULL DEFAULT 0,
  pph21       BIGINT NOT NULL DEFAULT 0,
  iuran       BIGINT NOT NULL DEFAULT 0,             -- iuran JHT+JP pegawai
  bulan       INT NOT NULL DEFAULT 0,                -- jumlah bulan kerja tercakup
  PRIMARY KEY (user_id, tahun),
  CONSTRAINT fk_psa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cuti_penyesuaian (
  user_id     INT NOT NULL,
  tahun       INT NOT NULL,                          -- tahun mulai periode cuti (periode = 12 bulan sejak tanggal masuk)
  hari        INT NOT NULL DEFAULT 0,                -- cuti tahunan terpakai di luar HRIS, negatif berarti sisa melebihi jatah
  diubah_oleh VARCHAR(150) NOT NULL DEFAULT '',
  diubah_pada DATETIME NULL,
  PRIMARY KEY (user_id, tahun),
  CONSTRAINT fk_cp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_periode (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  periode     CHAR(7) NOT NULL,                     -- YYYY-MM
  status      ENUM('draft','final') NOT NULL DEFAULT 'draft',
  catatan     VARCHAR(255) NOT NULL DEFAULT '',
  dibuat_oleh VARCHAR(150) NOT NULL DEFAULT '',
  tgl_hitung  DATETIME NULL,
  final_oleh  VARCHAR(150) NOT NULL DEFAULT '',
  tgl_final   DATETIME NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_periode (periode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_penyesuaian (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  periode_id  INT NOT NULL,
  user_id     INT NOT NULL,
  nama        VARCHAR(100) NOT NULL,               -- bonus, THR, honor kegiatan, koreksi...
  jenis       ENUM('tunjangan','potongan') NOT NULL DEFAULT 'tunjangan',
  nominal     BIGINT NOT NULL,
  kena_pajak  TINYINT(1) NOT NULL DEFAULT 1,
  dibuat_oleh VARCHAR(150) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (periode_id, user_id),
  CONSTRAINT fk_pp_periode FOREIGN KEY (periode_id) REFERENCES payroll_periode(id) ON DELETE CASCADE,
  CONSTRAINT fk_pp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_slip (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  periode_id      INT NOT NULL,
  user_id         INT NOT NULL,
  gaji_pokok      BIGINT NOT NULL DEFAULT 0,
  prorata         DECIMAL(6,4) NOT NULL DEFAULT 1,
  hari_hadir      INT NOT NULL DEFAULT 0,
  hari_mangkir    INT NOT NULL DEFAULT 0,
  total_pendapatan BIGINT NOT NULL DEFAULT 0,
  total_potongan  BIGINT NOT NULL DEFAULT 0,
  bruto_pajak     BIGINT NOT NULL DEFAULT 0,
  pph21           BIGINT NOT NULL DEFAULT 0,
  pph21_metode    VARCHAR(40) NOT NULL DEFAULT '',
  iuran_pegawai   BIGINT NOT NULL DEFAULT 0,          -- JHT + JP pegawai (pengurang pajak tahunan)
  bpjs_perusahaan BIGINT NOT NULL DEFAULT 0,          -- total iuran ditanggung pemberi kerja
  thp             BIGINT NOT NULL DEFAULT 0,          -- take home pay
  ptkp            VARCHAR(5) NOT NULL DEFAULT '',
  rincian         MEDIUMTEXT NOT NULL,                -- JSON baris-baris slip
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_slip (periode_id, user_id),
  CONSTRAINT fk_ps_periode FOREIGN KEY (periode_id) REFERENCES payroll_periode(id) ON DELETE CASCADE,
  CONSTRAINT fk_ps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- pusat notifikasi pengguna (lonceng) & sumber notifikasi push
CREATE TABLE IF NOT EXISTS notifikasi (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,
  jenis      VARCHAR(30)  NOT NULL DEFAULT 'info',     -- pengingat, approval, pengajuan, absensi, pengumuman, payroll, uji
  judul      VARCHAR(150) NOT NULL,
  isi        VARCHAR(500) NOT NULL DEFAULT '',
  tautan     VARCHAR(200) NOT NULL DEFAULT '',
  kunci      VARCHAR(100) NULL,                        -- pencegah notifikasi ganda (mis. pengingat per hari)
  dibaca     TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notif_kunci (kunci),
  INDEX (user_id, dibaca), INDEX (created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- langganan Web Push per perangkat / browser
CREATE TABLE IF NOT EXISTS push_langganan (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,
  endpoint   VARCHAR(700) NOT NULL,
  p256dh     VARCHAR(200) NOT NULL,
  auth       VARCHAR(100) NOT NULL,
  asal       VARCHAR(150) NOT NULL DEFAULT '',          -- origin situs saat berlangganan (lokal vs produksi)
  ua         VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint(255)),
  INDEX (user_id),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- REKRUTMEN: lowongan (portal publik /rekrutmen), lamaran pelamar, riwayat pipeline
-- CV disimpan di storage/private/rekrutmen dan hanya bisa dibuka HC.
-- =====================================================================
CREATE TABLE IF NOT EXISTS lowongan (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  judul       VARCHAR(150) NOT NULL,
  divisi      VARCHAR(100) NOT NULL DEFAULT '',
  lokasi      VARCHAR(150) NOT NULL DEFAULT '',
  tipe        ENUM('tetap','kontrak','magang','freelance','paruh_waktu') NOT NULL DEFAULT 'kontrak',
  deskripsi   TEXT,
  kualifikasi TEXT,                                   -- syarat wajib, satu per baris
  nilai_plus  TEXT,                                   -- nilai tambah, satu per baris
  pertanyaan  TEXT,                                   -- pertanyaan tambahan untuk pelamar (JSON array)
  kuota       INT NOT NULL DEFAULT 1,
  batas       DATE NULL,                              -- batas akhir lamaran (kosong = sampai ditutup)
  status      ENUM('draf','buka','tutup') NOT NULL DEFAULT 'draf',
  wajib_video TINYINT(1) NOT NULL DEFAULT 0,          -- pelamar wajib menyertakan tautan video (mis. video mengajar)
  petunjuk_video VARCHAR(500) NOT NULL DEFAULT '',    -- petunjuk pembuatan video untuk pelamar
  bidang      TEXT,                                   -- pilihan bidang (JSON [{nama, paketId}]); paketId kosong = pakai tes_paket_id
  tes_paket_id INT NULL,                              -- paket tes pilihan ganda yang dikerjakan setelah melamar
  dibuat_oleh INT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lamaran (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  lowongan_id  INT NOT NULL,
  kode         VARCHAR(20) NOT NULL,
  nama         VARCHAR(150) NOT NULL,
  email        VARCHAR(150) NOT NULL,
  no_hp        VARCHAR(30)  NOT NULL,
  domisili     VARCHAR(120) NOT NULL DEFAULT '',
  pendidikan   VARCHAR(40)  NOT NULL DEFAULT '',
  jurusan      VARCHAR(100) NOT NULL DEFAULT '',
  pengalaman   VARCHAR(30)  NOT NULL DEFAULT '',     -- lama pengalaman kerja (isian pelamar)
  kerja_terakhir VARCHAR(150) NOT NULL DEFAULT '',   -- posisi & tempat kerja terakhir (isian pelamar)
  tautan       VARCHAR(300) NOT NULL DEFAULT '',     -- portofolio / LinkedIn
  bidang       VARCHAR(100) NOT NULL DEFAULT '',     -- bidang yang dipilih pelamar (mis. Matematika)
  link_video   VARCHAR(500) NOT NULL DEFAULT '',     -- tautan video pelamar (YouTube, Google Drive, dll.)
  jawaban      TEXT,                                 -- jawaban pertanyaan tambahan (JSON)
  cv_path      VARCHAR(200) NOT NULL,
  cv_nama      VARCHAR(200) NOT NULL DEFAULT '',
  cv_mime      VARCHAR(100) NOT NULL DEFAULT '',
  cv_teks      MEDIUMTEXT,                           -- teks hasil ekstraksi CV
  ai_status    ENUM('antri','proses','selesai','gagal','manual') NOT NULL DEFAULT 'antri',
  ai_percobaan TINYINT NOT NULL DEFAULT 0,
  ai_galat     VARCHAR(255) NOT NULL DEFAULT '',
  profil       TEXT,                                 -- profil terstruktur hasil AI (JSON)
  analisis     TEXT,                                 -- penilaian AI: skor rinci, kekuatan, kekurangan, dll. (JSON)
  skor         TINYINT UNSIGNED NULL,                -- 0..100 kecocokan dengan lowongan
  kecocokan    VARCHAR(20) NOT NULL DEFAULT '',
  tahap        ENUM('baru','disaring','tes','wawancara_hc','wawancara_user','penawaran','diterima','ditolak') NOT NULL DEFAULT 'baru',
  rating_hc    TINYINT NULL,                         -- penilaian HC 1..5
  user_id      INT NULL,                             -- akun karyawan bila sudah dijadikan karyawan
  ip           VARCHAR(45) NOT NULL DEFAULT '',
  diproses_at  DATETIME NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_lamaran_kode (kode),
  INDEX (lowongan_id, tahap), INDEX (ai_status), INDEX (email), INDEX (created_at),
  CONSTRAINT fk_lamaran_lowongan FOREIGN KEY (lowongan_id) REFERENCES lowongan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lamaran_riwayat (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  lamaran_id  INT NOT NULL,
  jenis       ENUM('tahap','catatan','sistem') NOT NULL DEFAULT 'catatan',
  dari        VARCHAR(20) NOT NULL DEFAULT '',
  ke          VARCHAR(20) NOT NULL DEFAULT '',
  catatan     VARCHAR(1000) NOT NULL DEFAULT '',
  oleh        INT NULL,
  oleh_nama   VARCHAR(150) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (lamaran_id),
  CONSTRAINT fk_riwayat_lamaran FOREIGN KEY (lamaran_id) REFERENCES lamaran(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Bank soal tes rekrutmen (pilihan ganda) dikelola HC / Supervisor; lamaran_tes = satu tes per lamaran.
-- Soal disalin ke lamaran_tes.soal saat tes dimulai, jadi hasil lama tidak berubah bila soal diubah / dihapus.
CREATE TABLE IF NOT EXISTS tes_paket (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  judul        VARCHAR(150) NOT NULL,
  divisi       VARCHAR(100) NOT NULL DEFAULT '',
  petunjuk     TEXT,
  durasi_menit SMALLINT NOT NULL DEFAULT 0,           -- 0 = tanpa batas waktu
  nilai_lulus  TINYINT UNSIGNED NOT NULL DEFAULT 0,   -- nilai minimal lulus 0..100 (0 = tidak ditentukan)
  acak         TINYINT(1) NOT NULL DEFAULT 1,         -- urutan soal diacak per pelamar
  tujuan       TEXT,                                  -- deskripsi tujuan soal (dipakai ulang saat membuat soal dengan AI)
  dibuat_oleh  INT NULL,
  dibuat_nama  VARCHAR(150) NOT NULL DEFAULT '',
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tes_soal (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  paket_id    INT NOT NULL,
  pertanyaan  TEXT NOT NULL,
  opsi        TEXT NOT NULL,                          -- pilihan jawaban (JSON array, 2..5)
  kunci       TINYINT NOT NULL DEFAULT 0,             -- indeks pilihan yang benar (0 = A)
  poin        SMALLINT NOT NULL DEFAULT 1,            -- bobot soal
  pembahasan  VARCHAR(1000) NOT NULL DEFAULT '',
  sumber      ENUM('manual','ai','impor','salin') NOT NULL DEFAULT 'manual',
  urut        INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (paket_id, urut),
  CONSTRAINT fk_soal_paket FOREIGN KEY (paket_id) REFERENCES tes_paket(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lamaran_tes (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  lamaran_id   INT NOT NULL,
  paket_id     INT NULL,
  judul        VARCHAR(150) NOT NULL DEFAULT '',
  token        VARCHAR(40) NOT NULL,                  -- tautan tes untuk pelamar (tanpa login)
  status       ENUM('belum','mulai','selesai') NOT NULL DEFAULT 'belum',
  durasi_menit SMALLINT NOT NULL DEFAULT 0,
  nilai_lulus  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  soal         MEDIUMTEXT,                            -- salinan soal + kunci saat tes dimulai (JSON)
  jawaban      TEXT,                                  -- {soalId: indeks pilihan} (JSON)
  benar        SMALLINT NULL,
  jumlah       SMALLINT NULL,
  poin         INT NULL,
  maks         INT NULL,
  nilai        TINYINT UNSIGNED NULL,                 -- 0..100 = poin / maks
  lewat_waktu  TINYINT(1) NOT NULL DEFAULT 0,
  mulai_at     DATETIME NULL,
  selesai_at   DATETIME NULL,
  ip           VARCHAR(45) NOT NULL DEFAULT '',
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tes_token (token),
  UNIQUE KEY uq_tes_lamaran (lamaran_id),
  CONSTRAINT fk_tes_lamaran FOREIGN KEY (lamaran_id) REFERENCES lamaran(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- AI Asisten: riwayat percakapan (seperti aplikasi chat AI). Super Admin bisa memantau percakapan semua pengguna.
CREATE TABLE IF NOT EXISTS ai_percakapan (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT NOT NULL,
  judul        VARCHAR(150) NOT NULL DEFAULT '',
  jumlah_pesan INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (user_id, updated_at), INDEX (updated_at),
  CONSTRAINT fk_ai_percakapan_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_pesan (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  percakapan_id INT NOT NULL,
  role          ENUM('user','assistant') NOT NULL,
  isi           MEDIUMTEXT NOT NULL,
  jejak         TEXT,                                 -- data / alat yang dipakai AI (JSON)
  galat         TINYINT(1) NOT NULL DEFAULT 0,        -- jawaban berupa pesan galat (tidak dikirim ulang ke AI)
  ai            VARCHAR(20) NOT NULL DEFAULT '',      -- claude / groq
  model         VARCHAR(60) NOT NULL DEFAULT '',
  token_masuk   INT NULL,
  token_keluar  INT NULL,
  durasi_ms     INT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (percakapan_id, id),
  CONSTRAINT fk_ai_pesan_percakapan FOREIGN KEY (percakapan_id) REFERENCES ai_percakapan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pengajuan Dana (pengganti Google Form "DAFTAR FORM PENGAJUAN DANA D. POSI").
-- Diisi karyawan & disetujui atasan di HRIS, lalu dikirim ke FINS (sistem keuangan) untuk verifikasi, pencairan, dan LPJ.
-- Status setelah dikirim adalah cerminan status di FINS (diperbarui lewat integrasi, urut berdasarkan fins_versi).
CREATE TABLE IF NOT EXISTS dana_pengajuan (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  divisi          VARCHAR(120) NOT NULL DEFAULT '',
  nama_kebutuhan  VARCHAR(200) NOT NULL DEFAULT '',
  keterangan      TEXT,
  rincian         TEXT,                                -- JSON [{item, qty, satuan, harga}]
  total           DECIMAL(18,2) NOT NULL DEFAULT 0,
  total_disetujui DECIMAL(18,2) NULL,                  -- total saat disetujui atasan (revisi melebihi ini perlu persetujuan ulang)
  link_rincian    VARCHAR(500) NOT NULL DEFAULT '',
  bank_nama       VARCHAR(60)  NOT NULL DEFAULT '',
  bank_rekening   VARCHAR(40)  NOT NULL DEFAULT '',
  bank_atas_nama  VARCHAR(120) NOT NULL DEFAULT '',
  status          ENUM('draf','menunggu_atasan','ditolak_atasan','dikirim','verifikasi','revisi','direktur','pencairan','lpj','lpj_review','selesai','ditolak','batal') NOT NULL DEFAULT 'draf',
  penyetuju_id    INT NULL,                            -- atasan langsung saat diajukan (NULL = HC / Super Admin)
  atasan_nama     VARCHAR(160) NOT NULL DEFAULT '',
  atasan_at       DATETIME NULL,
  atasan_catatan  VARCHAR(500) NOT NULL DEFAULT '',
  fins_nomor      VARCHAR(30)  NOT NULL DEFAULT '',
  fins_versi      INT NOT NULL DEFAULT 0,
  fins_catatan    VARCHAR(1000) NOT NULL DEFAULT '',
  perlu_lpj       TINYINT(1) NOT NULL DEFAULT 1,
  cair_nominal    DECIMAL(18,2) NULL,
  cair_tanggal    DATE NULL,
  lpj             TEXT,                                -- JSON {item:[{item, nominal}], catatan}
  lpj_total       DECIMAL(18,2) NULL,
  diajukan_at     DATETIME NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (user_id, status), INDEX (penyetuju_id, status), INDEX (status),
  CONSTRAINT fk_dana_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dana_lampiran (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  pengajuan_id  INT NOT NULL,
  jenis         ENUM('bukti','nota','transfer') NOT NULL DEFAULT 'bukti',
  nama          VARCHAR(200) NOT NULL,
  path          VARCHAR(255) NOT NULL,
  mime          VARCHAR(100) NOT NULL DEFAULT '',
  ukuran        INT NOT NULL DEFAULT 0,
  sidik         CHAR(40) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (pengajuan_id, jenis),
  CONSTRAINT fk_dana_lampiran FOREIGN KEY (pengajuan_id) REFERENCES dana_pengajuan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dana_riwayat (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  pengajuan_id  INT NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT '',
  catatan       VARCHAR(1000) NOT NULL DEFAULT '',
  oleh_nama     VARCHAR(160) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (pengajuan_id),
  CONSTRAINT fk_dana_riwayat FOREIGN KEY (pengajuan_id) REFERENCES dana_pengajuan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pengajuan Refund & Cashback (konsep sama dengan Pengajuan Dana: diajukan karyawan di HRIS, diproses Finance di FINS)
CREATE TABLE IF NOT EXISTS klaim_pengajuan (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  jenis           ENUM('refund','cashback') NOT NULL,
  user_id         INT NOT NULL,                        -- pengaju (admin refund / penanggung jawab cashback)
  divisi          VARCHAR(120) NOT NULL DEFAULT '',
  penerima_nama   VARCHAR(160) NOT NULL DEFAULT '',    -- refund: pemohon refund · cashback: nama pengajuan (guru / PIC sekolah)
  penerima_hp     VARCHAR(30)  NOT NULL DEFAULT '',
  kompetisi       VARCHAR(160) NOT NULL DEFAULT '',
  alasan          TEXT,                                -- refund: alasan · cashback: keterangan
  sekolah         VARCHAR(200) NOT NULL DEFAULT '',    -- cashback
  provinsi        VARCHAR(80)  NOT NULL DEFAULT '',
  kota            VARCHAR(120) NOT NULL DEFAULT '',
  jumlah_peserta  INT NULL,
  potongan        DECIMAL(18,2) NULL,                  -- cashback per peserta
  metode          ENUM('transfer','tunai') NOT NULL DEFAULT 'transfer',
  nominal         DECIMAL(18,2) NOT NULL DEFAULT 0,
  bank_nama       VARCHAR(60)  NOT NULL DEFAULT '',
  bank_rekening   VARCHAR(40)  NOT NULL DEFAULT '',
  bank_atas_nama  VARCHAR(160) NOT NULL DEFAULT '',
  status          ENUM('draf','dikirim','verifikasi','revisi','direktur','pencairan','selesai','ditolak','batal') NOT NULL DEFAULT 'draf',
  fins_nomor      VARCHAR(30)  NOT NULL DEFAULT '',
  fins_versi      INT NOT NULL DEFAULT 0,
  fins_catatan    VARCHAR(1000) NOT NULL DEFAULT '',
  cair_nominal    DECIMAL(18,2) NULL,
  cair_tanggal    DATE NULL,
  diajukan_at     DATETIME NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (jenis, user_id, status), INDEX (jenis, status),
  CONSTRAINT fk_klaim_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS klaim_lampiran (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  klaim_id      INT NOT NULL,
  jenis         ENUM('acc','bukti','transfer') NOT NULL DEFAULT 'bukti',   -- acc = surat ACC SPV/Manager (refund)
  nama          VARCHAR(200) NOT NULL,
  path          VARCHAR(255) NOT NULL,
  mime          VARCHAR(100) NOT NULL DEFAULT '',
  ukuran        INT NOT NULL DEFAULT 0,
  sidik         CHAR(40) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (klaim_id, jenis),
  CONSTRAINT fk_klaim_lampiran FOREIGN KEY (klaim_id) REFERENCES klaim_pengajuan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS klaim_riwayat (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  klaim_id      INT NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT '',
  catatan       VARCHAR(1000) NOT NULL DEFAULT '',
  oleh_nama     VARCHAR(160) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (klaim_id),
  CONSTRAINT fk_klaim_riwayat FOREIGN KEY (klaim_id) REFERENCES klaim_pengajuan(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- kotak keluar integrasi HRIS -> FINS (dikirim ulang sampai berhasil)
CREATE TABLE IF NOT EXISTS integrasi_outbox (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  jenis         VARCHAR(40)  NOT NULL,
  kunci         VARCHAR(120) NOT NULL,
  payload       MEDIUMTEXT NOT NULL,
  status        ENUM('antri','terkirim','gagal') NOT NULL DEFAULT 'antri',
  percobaan     INT NOT NULL DEFAULT 0,
  galat         VARCHAR(500) NOT NULL DEFAULT '',
  kirim_berikut DATETIME NULL,
  terkirim_at   DATETIME NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_outbox_kunci (kunci),
  INDEX (status, kirim_berikut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- KPI: template per jabatan → laporan bulanan per karyawan (lapor sendiri, diverifikasi atasan / HC)
-- Target & bobot disalin ke laporan saat dibuat, sehingga perubahan template tidak mengubah bulan yang sudah final.
-- =====================================================================
CREATE TABLE IF NOT EXISTS kpi_template (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  nama        VARCHAR(120) NOT NULL,
  jabatan     TEXT,                                  -- daftar jabatan yang otomatis memakai template ini (JSON array)
  keterangan  VARCHAR(500) NOT NULL DEFAULT '',
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kpi_indikator (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  template_id INT NOT NULL,
  jenis       ENUM('kpi','kbi') NOT NULL DEFAULT 'kpi',   -- kbi = indikator perilaku (skor 1–5, dinilai atasan, tanpa bobot)
  kelompok    VARCHAR(150) NOT NULL DEFAULT '',      -- KPI: Objectives · KBI: Aspek perilaku
  nama        VARCHAR(150) NOT NULL,
  deskripsi   VARCHAR(500) NOT NULL DEFAULT '',
  satuan      VARCHAR(30)  NOT NULL DEFAULT '',
  target      DECIMAL(14,2) NOT NULL DEFAULT 0,
  bobot       DECIMAL(5,2)  NOT NULL DEFAULT 0,      -- persen; total indikator KPI per template = 100 (KBI: 0)
  arah        ENUM('naik','turun','ya_tidak') NOT NULL DEFAULT 'naik',
  sumber      ENUM('manual','kehadiran','tepat_waktu','utilisasi','log_selesai','log_persen_selesai','log_kelengkapan') NOT NULL DEFAULT 'manual',
  urut        INT NOT NULL DEFAULT 0,
  INDEX (template_id),
  CONSTRAINT fk_kpi_ind_template FOREIGN KEY (template_id) REFERENCES kpi_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- template khusus untuk karyawan tertentu (mengalahkan pencocokan jabatan)
CREATE TABLE IF NOT EXISTS kpi_penugasan (
  user_id     INT PRIMARY KEY,
  template_id INT NOT NULL,
  CONSTRAINT fk_kpi_tugas_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_kpi_tugas_template FOREIGN KEY (template_id) REFERENCES kpi_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kpi_lapor (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  periode       CHAR(7) NOT NULL,                    -- YYYY-MM
  template_id   INT NULL,
  template_nama VARCHAR(120) NOT NULL DEFAULT '',
  status        ENUM('draf','diajukan','disetujui','dikembalikan') NOT NULL DEFAULT 'draf',
  skor          DECIMAL(6,2) NULL,
  predikat      VARCHAR(30) NOT NULL DEFAULT '',
  skor_kbi      DECIMAL(6,2) NULL,                   -- total skor KBI realisasi ÷ total target (persen)
  insentif      INT NULL,                            -- insentif KPI bulan itu (rupiah), dari ambang skor KPI
  skor_tetap    TINYINT(1) NOT NULL DEFAULT 0,       -- 1 = skor diambil dari Recap (migrasi), tidak dihitung ulang
  sumber_data   VARCHAR(30) NOT NULL DEFAULT '',
  catatan       VARCHAR(1000) NOT NULL DEFAULT '',   -- catatan karyawan saat mengajukan
  catatan_verifikator VARCHAR(1000) NOT NULL DEFAULT '',
  diajukan_at   DATETIME NULL,
  diverifikasi_oleh VARCHAR(150) NOT NULL DEFAULT '',
  diverifikasi_at   DATETIME NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_kpi_lapor (user_id, periode),
  INDEX (periode, status),
  CONSTRAINT fk_kpi_lapor_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kpi_nilai (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  lapor_id    INT NOT NULL,
  indikator_id INT NULL,
  jenis       ENUM('kpi','kbi') NOT NULL DEFAULT 'kpi',
  kelompok    VARCHAR(150) NOT NULL DEFAULT '',
  nama        VARCHAR(150) NOT NULL,
  deskripsi   VARCHAR(500) NOT NULL DEFAULT '',
  satuan      VARCHAR(30)  NOT NULL DEFAULT '',
  target      DECIMAL(14,2) NOT NULL DEFAULT 0,
  bobot       DECIMAL(5,2)  NOT NULL DEFAULT 0,
  arah        ENUM('naik','turun','ya_tidak') NOT NULL DEFAULT 'naik',
  sumber      ENUM('manual','kehadiran','tepat_waktu','utilisasi','log_selesai','log_persen_selesai','log_kelengkapan') NOT NULL DEFAULT 'manual',
  urut        INT NOT NULL DEFAULT 0,
  realisasi   DECIMAL(14,2) NULL,
  bukti       VARCHAR(1000) NOT NULL DEFAULT '',     -- tautan bukti (Drive, foto, laporan)
  keterangan  VARCHAR(500) NOT NULL DEFAULT '',
  pencapaian  DECIMAL(6,2) NULL,                     -- persen; KPI dibatasi 0..100, KBI = realisasi ÷ target
  INDEX (lapor_id),
  CONSTRAINT fk_kpi_nilai_lapor FOREIGN KEY (lapor_id) REFERENCES kpi_lapor(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- LOG KERJA & BEBAN KERJA: to-do / catatan pekerjaan harian karyawan
-- Utilisasi = total durasi ÷ kapasitas (hari kerja dari jadwal, dikurangi libur, cuti, izin)
-- =====================================================================
CREATE TABLE IF NOT EXISTS log_kategori (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  nama        VARCHAR(80) NOT NULL,
  divisi      VARCHAR(100) NOT NULL DEFAULT '',      -- kosong = berlaku untuk semua divisi
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  urut        INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS log_kerja (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  tanggal       DATE NOT NULL,
  kategori_id   INT NULL,
  kategori_nama VARCHAR(80) NOT NULL DEFAULT '',     -- salinan nama kategori saat dicatat
  uraian        VARCHAR(500) NOT NULL,
  jam_mulai     TIME NULL,
  jam_selesai   TIME NULL,
  durasi_menit  INT NOT NULL DEFAULT 0,
  status        ENUM('rencana','proses','selesai','tertunda') NOT NULL DEFAULT 'selesai',
  keterangan    VARCHAR(500) NOT NULL DEFAULT '',
  tautan        VARCHAR(1000) NOT NULL DEFAULT '',
  proyek_id     INT NULL,                             -- proyek dari atasan; NULL = "Kerjaan Harian"
  prioritas     ENUM('','rendah','sedang','tinggi') NOT NULL DEFAULT '',
  tenggat       DATE NULL,                            -- batas waktu (diisi atasan saat memberi tugas, opsional)
  dibuat_oleh   INT NULL,                             -- atasan yang memberi tugas (NULL = dicatat sendiri)
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (user_id, tanggal), INDEX (tanggal), INDEX (proyek_id),
  CONSTRAINT fk_logkerja_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- proyek (dibuat Supervisor / HC / Super Admin); to-do bawahannya diarahkan ke proyek ini.
-- Bawahan hanya bisa memilih proyek milik atasannya (berjenjang) atau proyek "untuk semua" (dibuat HC / Super Admin).
CREATE TABLE IF NOT EXISTS proyek (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  nama         VARCHAR(150) NOT NULL,
  ikon         VARCHAR(16)  NOT NULL DEFAULT '',      -- emoji
  status       ENUM('backlog','rencana','berjalan','ditunda','selesai','batal') NOT NULL DEFAULT 'berjalan',
  prioritas    ENUM('','rendah','sedang','tinggi') NOT NULL DEFAULT '',
  pemilik_id   INT NOT NULL,
  untuk_semua  TINYINT(1) NOT NULL DEFAULT 0,
  tgl_mulai    DATE NULL,
  tgl_selesai  DATE NULL,
  ringkasan    VARCHAR(1000) NOT NULL DEFAULT '',
  induk_id     INT NULL,                              -- sub proyek: proyek induknya (bertingkat seperti folder)
  progres      TINYINT NULL,                          -- progres manual 0–100 oleh pemimpin; NULL = bar disembunyikan
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (pemilik_id), INDEX (status), INDEX (induk_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- komentar atasan / HC pada satu catatan pekerjaan
CREATE TABLE IF NOT EXISTS log_komentar (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  log_id      INT NOT NULL,
  oleh        INT NULL,
  oleh_nama   VARCHAR(150) NOT NULL DEFAULT '',
  isi         VARCHAR(1000) NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (log_id),
  CONSTRAINT fk_logkom_log FOREIGN KEY (log_id) REFERENCES log_kerja(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =====================================================================
-- Aset: kendaraan operasional (motor / mobil) dan jatuh tempo pajaknya
-- =====================================================================
CREATE TABLE IF NOT EXISTS aset_kendaraan (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  jenis       ENUM('motor','mobil') NOT NULL,
  brand       VARCHAR(60)  NOT NULL,                 -- mis. Toyota, Honda
  merk        VARCHAR(80)  NOT NULL DEFAULT '',      -- tipe / model, mis. Avanza, Vario 125
  tahun       SMALLINT NULL,
  plat        VARCHAR(20)  NOT NULL,
  tgl_pajak   DATE NULL,                             -- jatuh tempo pajak tahunan berikutnya
  tgl_stnk    DATE NULL,                             -- masa berlaku STNK (perpanjangan 5 tahunan / ganti plat)
  keterangan  VARCHAR(500) NOT NULL DEFAULT '',
  pemegang_id INT NULL,                              -- karyawan yang memegang / memakai kendaraan (opsional)
  foto        VARCHAR(40)  NOT NULL DEFAULT '',      -- nama berkas foto di uploads/aset (publik, nama acak)
  kode        VARCHAR(16)  NULL,                     -- kode acak tautan publik / QR (/a/<kode>)
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  dibuat_oleh VARCHAR(150) NOT NULL DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_aset_plat (plat),
  INDEX (tgl_pajak)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Aset barang yang dipegang karyawan (laptop, HP, monitor, dll.). Karyawan menginput sendiri; HC memantau & memverifikasi di menu Aset.
-- Barang yang dikembalikan tetap tersimpan sebagai riwayat (status 'dikembalikan').
CREATE TABLE IF NOT EXISTS aset_barang (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NULL,                             -- pemegang
  jenis         VARCHAR(60)  NOT NULL,                -- mis. Laptop, HP / Tablet, Monitor
  tipe          VARCHAR(150) NOT NULL,                -- merk / tipe, mis. Lenovo ThinkPad E14
  nomor_seri    VARCHAR(100) NOT NULL DEFAULT '',     -- nomor seri / kode inventaris (opsional)
  sejak         DATE NULL,                            -- dipegang sejak
  kondisi       ENUM('baik','perlu_perbaikan','rusak') NOT NULL DEFAULT 'baik',
  keterangan    VARCHAR(500) NOT NULL DEFAULT '',
  foto          VARCHAR(40)  NOT NULL DEFAULT '',     -- nama berkas foto di uploads/aset (publik, nama acak)
  kode          VARCHAR(16)  NULL,                    -- kode acak tautan publik / QR (/a/<kode>)
  status        ENUM('dipegang','dikembalikan') NOT NULL DEFAULT 'dipegang',
  tgl_kembali   DATE NULL,
  diverifikasi  TINYINT(1) NOT NULL DEFAULT 0,        -- sudah dicek HC
  verifikasi_oleh VARCHAR(150) NOT NULL DEFAULT '',
  verifikasi_at DATETIME NULL,
  dibuat_oleh   INT NULL,
  dibuat_nama   VARCHAR(150) NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (user_id, status), INDEX (jenis),
  CONSTRAINT fk_aset_barang_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- daftar pilihan "jenis aset" untuk aset karyawan; dikelola GA / HC di menu Aset (diisi otomatis saat pertama dipakai)
CREATE TABLE IF NOT EXISTS aset_jenis (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  nama       VARCHAR(60) NOT NULL,
  urut       INT NOT NULL DEFAULT 0,                  -- 99 = selalu di akhir (mis. "Lainnya")
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_aset_jenis_nama (nama)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(50) PRIMARY KEY,
  v TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS log_aktivitas (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NULL,
  aksi       VARCHAR(50) NOT NULL,
  keterangan VARCHAR(1000) NOT NULL DEFAULT '',
  ip         VARCHAR(45)  NOT NULL DEFAULT '',
  ua         VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id), INDEX (created_at),
  CONSTRAINT fk_log_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO settings (k,v) VALUES
  ('perusahaan','Pusat Olimpiade Sains Indonesia'), ('slogan',''),
  ('tema_default','posi'), ('warna_brand',''), ('logo_file',''), ('favicon_file',''), ('jam_masuk','08:00'), ('jam_pulang','17:00'),
  ('toleransi','10'), ('jatah_default','12'), ('min_jarak_default','2.5'),
  ('wajib_foto','1'), ('geofence_on','1'), ('titik_awal_oleh_admin','1'),
  ('office_lat',''), ('office_lng',''), ('radius','200'),
  ('target_menit_default','480'), ('lembur_min_menit','30'), ('rekomendasi_atasan','0'),
  ('batas_jam_terbuka','18'), ('libur_minggu_nonshift','1'), ('libur_nasional_aktif','1'),
  ('hari_kerja_seminggu','5'),   -- data lama; kini diturunkan dari jadwal_kerja
  -- jam kerja per hari (ISO 1=Senin … 7=Minggu); null = libur
  ('jadwal_kerja','{"1":["08:30","17:00"],"2":["08:30","17:00"],"3":["08:30","17:00"],"4":["08:30","17:00"],"5":["08:00","17:00"],"6":["08:00","12:00"],"7":null}'),
  -- payroll (lihat RUJUKAN-REGULASI.md) — dapat diubah di Pengaturan
  ('bpjs_kes_p','4'), ('bpjs_kes_k','1'), ('bpjs_kes_batas','12000000'),
  ('jht_p','3.7'), ('jht_k','2'), ('jkk','0.24'), ('jkm','0.3'),
  ('jp_p','2'), ('jp_k','1'), ('jp_batas','11086300'),
  ('lembur_pembagi','173'), ('potong_mangkir','0'), ('hari_kerja_sebulan','22'),
  ('slip_catatan','Slip ini dibuat oleh sistem dan sah tanpa tanda tangan.'),
  -- reimburse & kasbon
  ('reimburse_kategori','Transportasi|Akomodasi|Konsumsi|Perlengkapan Kegiatan|Komunikasi|Kesehatan|Lainnya'),
  ('reimburse_maks_hari','60'),
  ('kasbon_maks_kali_gaji','1'), ('kasbon_tenor_maks','12'), ('kasbon_satu_aktif','1');

INSERT INTO cabang (id, nama, tipe, radius)
SELECT 1, 'Kantor Pusat Yayasan', 'pusat', 200
WHERE NOT EXISTS (SELECT 1 FROM cabang);

INSERT INTO shift (nama, jam_masuk, jam_pulang, toleransi, lintas_hari)
SELECT * FROM (SELECT 'Shift Pagi' n, '07:00:00' a, '15:00:00' b, 10 c, 0 d) x
WHERE NOT EXISTS (SELECT 1 FROM shift);
INSERT INTO shift (nama, jam_masuk, jam_pulang, toleransi, lintas_hari)
SELECT * FROM (SELECT 'Shift Siang' n, '15:00:00' a, '23:00:00' b, 10 c, 0 d) x
WHERE NOT EXISTS (SELECT 1 FROM shift WHERE nama='Shift Siang');
INSERT INTO shift (nama, jam_masuk, jam_pulang, toleransi, lintas_hari)
SELECT * FROM (SELECT 'Shift Malam' n, '23:00:00' a, '07:00:00' b, 10 c, 1 d) x
WHERE NOT EXISTS (SELECT 1 FROM shift WHERE nama='Shift Malam');

-- komponen gaji bawaan (bisa diubah / ditambah di menu Payroll)
INSERT IGNORE INTO komponen_gaji (kode,nama,jenis,hitung,kena_pajak,masuk_bpjs,urut) VALUES
  ('TKEH','Tunjangan Kehadiran','tunjangan','bulanan',1,0,5),
  ('TJAB','Tunjangan Jabatan','tunjangan','bulanan',1,1,10),
  ('TLAIN','Tunjangan Lainnya','tunjangan','bulanan',1,0,15),
  ('TKOM','Tunjangan Komunikasi','tunjangan','bulanan',1,0,20),
  ('TMKN','Uang Makan','tunjangan','per_hadir',1,0,30),
  ('TTRP','Uang Transport','tunjangan','per_hadir',1,0,40),
  ('PKOP','Iuran Koperasi','potongan','bulanan',0,0,90);

-- libur nasional & cuti bersama 2026 (SKB 3 Menteri) — tambahkan tahun berikutnya di menu Kalender
-- Hanya diisi bila tahun 2026 belum punya data libur sama sekali (instalasi baru). Dengan begitu libur yang dihapus HC
-- di menu Kalender tidak muncul lagi setiap kali migrasi dijalankan saat deploy (laporan HRD 9 Des 2026).
INSERT IGNORE INTO hari_libur (tanggal,nama,jenis)
SELECT * FROM (
  SELECT '2026-01-01' tanggal, 'Tahun Baru 2026 Masehi' nama, 'nasional' jenis
  UNION ALL SELECT '2026-01-16','Isra Mikraj Nabi Muhammad SAW','nasional'
  UNION ALL SELECT '2026-02-16','Cuti Bersama Tahun Baru Imlek','cuti_bersama'
  UNION ALL SELECT '2026-02-17','Tahun Baru Imlek 2577 Kongzili','nasional'
  UNION ALL SELECT '2026-03-18','Cuti Bersama Hari Suci Nyepi','cuti_bersama'
  UNION ALL SELECT '2026-03-19','Hari Suci Nyepi (Tahun Baru Saka 1948)','nasional'
  UNION ALL SELECT '2026-03-20','Cuti Bersama Idulfitri 1447 H','cuti_bersama'
  UNION ALL SELECT '2026-03-21','Idulfitri 1447 Hijriah','nasional'
  UNION ALL SELECT '2026-03-22','Idulfitri 1447 Hijriah','nasional'
  UNION ALL SELECT '2026-03-23','Cuti Bersama Idulfitri 1447 H','cuti_bersama'
  UNION ALL SELECT '2026-03-24','Cuti Bersama Idulfitri 1447 H','cuti_bersama'
  UNION ALL SELECT '2026-04-03','Wafat Yesus Kristus','nasional'
  UNION ALL SELECT '2026-04-05','Kebangkitan Yesus Kristus (Paskah)','nasional'
  UNION ALL SELECT '2026-05-01','Hari Buruh Internasional','nasional'
  UNION ALL SELECT '2026-05-14','Kenaikan Yesus Kristus','nasional'
  UNION ALL SELECT '2026-05-15','Cuti Bersama Kenaikan Yesus Kristus','cuti_bersama'
  UNION ALL SELECT '2026-05-27','Iduladha 1447 Hijriah','nasional'
  UNION ALL SELECT '2026-05-28','Cuti Bersama Iduladha 1447 H','cuti_bersama'
  UNION ALL SELECT '2026-05-31','Hari Raya Waisak 2570 BE','nasional'
  UNION ALL SELECT '2026-06-01','Hari Lahir Pancasila','nasional'
  UNION ALL SELECT '2026-06-16','1 Muharam Tahun Baru Islam 1448 H','nasional'
  UNION ALL SELECT '2026-08-17','Proklamasi Kemerdekaan RI','nasional'
  UNION ALL SELECT '2026-08-25','Maulid Nabi Muhammad SAW','nasional'
  UNION ALL SELECT '2026-12-24','Cuti Bersama Natal','cuti_bersama'
  UNION ALL SELECT '2026-12-25','Kelahiran Yesus Kristus (Natal)','nasional'
) bawaan WHERE NOT EXISTS (SELECT 1 FROM hari_libur WHERE tanggal BETWEEN '2026-01-01' AND '2026-12-31');

-- Kantor AI: tampilan karakter 3D per karyawan (kulit, rambut, baju, aksesori), diubah pemiliknya atau HC
CREATE TABLE IF NOT EXISTS avatar_karyawan (
  user_id    INT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_avatar_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Rekap makan siang: koreksi manual Super Admin di atas aturan otomatis (masuk kantor ≤ 10:00, tanpa pengajuan pulang lebih awal)
CREATE TABLE IF NOT EXISTS makan_siang_koreksi (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  tanggal    DATE NOT NULL,
  user_id    INT  NOT NULL,
  aksi       VARCHAR(10) NOT NULL,               -- 'tambah' / 'hapus'
  alasan     VARCHAR(255) NOT NULL DEFAULT '',
  oleh       INT NULL,
  oleh_nama  VARCHAR(150) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_makan_tgl_user (tanggal, user_id),
  CONSTRAINT fk_makan_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

/* Excel rincian iuran BPJS (format sama dengan file rincian HRD): Ketenagakerjaan = KPJ, NIK, Nama, Tanggal Lahir, Upah, JKK, JKM, JHT
   (perusahaan + karyawan), [JP], Total; Kesehatan = No Kartu, NIK, Nama, Tanggal Lahir, Upah, Perusahaan, Karyawan, Total. Angka = rumus Excel. */
type Data = Record<string, any>;
const pr = (n: number) => String(n).replace('.', ',') + '%';

export async function unduhRincianBpjs(d: Data, judulPeriode: string) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(), tk = d.jenis === 'tk', s = d.setelan;
  const ws = wb.addWorksheet(tk ? 'BPJS Ketenagakerjaan' : 'BPJS Kesehatan', { views: [{ state: 'frozen', ySplit: 4 }] });
  const peserta = (d.baris as Data[]).filter((x) => x.ikut);
  const adaJp = tk && peserta.some((x) => x.ikutJp);
  const kolom: [string, number, (x: Data, r: number) => unknown][] = tk ? [
    ['No.', 5, (_x, r) => r - 4], ['KPJ', 15, (x) => x.kartu || ''], ['NIK', 19, (x) => x.ktp || ''], ['Nama', 32, (x) => String(x.nama).toUpperCase()],
    ['Tanggal Lahir', 13, (x) => (x.lahir ? new Date(x.lahir + 'T00:00:00') : '')], ['Upah', 13, (x) => x.upah],
    [`JKK ${pr(s.jkk)}`, 12, (x, r) => ({ formula: `ROUND(F${r}*${s.jkk}%,0)`, result: x.iuran.jkk })], [`JKM ${pr(s.jkm)}`, 12, (x, r) => ({ formula: `ROUND(F${r}*${s.jkm}%,0)`, result: x.iuran.jkm })],
    [`JHT ${pr(s.jht_p + s.jht_k)}`, 12, (x, r) => ({ formula: `J${r}+K${r}`, result: x.iuran.jhtP + x.iuran.jhtK })], [`Perusahaan ${pr(s.jht_p)}`, 13, (x, r) => ({ formula: `ROUND(F${r}*${s.jht_p}%,0)`, result: x.iuran.jhtP })],
    [`Karyawan ${pr(s.jht_k)}`, 12, (x, r) => ({ formula: `ROUND(F${r}*${s.jht_k}%,0)`, result: x.iuran.jhtK })],
    ...(adaJp ? [[`JP Perusahaan ${pr(s.jp_p)}`, 13, (x: Data, r: number) => (x.ikutJp ? { formula: `ROUND(MIN(F${r},${s.jp_batas})*${s.jp_p}%,0)`, result: x.iuran.jpP } : 0)],
      [`JP Karyawan ${pr(s.jp_k)}`, 12, (x: Data, r: number) => (x.ikutJp ? { formula: `ROUND(MIN(F${r},${s.jp_batas})*${s.jp_k}%,0)`, result: x.iuran.jpK } : 0)]] as [string, number, (x: Data, r: number) => unknown][] : []),
    ['Total', 13, (x, r) => ({ formula: adaJp ? `G${r}+H${r}+I${r}+L${r}+M${r}` : `G${r}+H${r}+I${r}`, result: x.total })],
  ] : [
    ['No.', 5, (_x, r) => r - 4], ['No. Kartu', 16, (x) => x.kartu || ''], ['NIK', 19, (x) => x.ktp || ''], ['Nama', 32, (x) => String(x.nama).toUpperCase()],
    ['Tanggal Lahir', 13, (x) => (x.lahir ? new Date(x.lahir + 'T00:00:00') : '')], ['Upah', 13, (x) => x.upah],
    [`Perusahaan ${pr(s.bpjs_kes_p)}`, 13, (x, r) => ({ formula: `ROUND(MIN(F${r},${s.bpjs_kes_batas})*${s.bpjs_kes_p}%,0)`, result: x.iuran.kesP })],
    [`Karyawan ${pr(s.bpjs_kes_k)}`, 12, (x, r) => ({ formula: `ROUND(MIN(F${r},${s.bpjs_kes_batas})*${s.bpjs_kes_k}%,0)`, result: x.iuran.kesK })],
    ['Total', 13, (x, r) => ({ formula: `G${r}+H${r}`, result: x.total })],
  ];
  kolom.forEach(([, w], i) => { ws.getColumn(i + 1).width = w; });
  const n = kolom.length, huruf = (c: number) => String.fromCharCode(64 + c);
  ws.mergeCells(1, 1, 1, n);
  ws.getCell(1, 1).value = (tk ? 'BPJS KETENAGAKERJAAN - RINCIAN' : 'BPJS KESEHATAN - RINCIAN') + (judulPeriode ? ' ' + judulPeriode.toUpperCase() : '');
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(2, 1).value = tk ? 'NPP' : 'Kode BU'; ws.getCell(2, 2).value = (tk ? d.npp : d.kodeBu) || '-'; ws.getCell(2, 4).value = String(d.perusahaan || '').toUpperCase();
  ws.getRow(2).font = { bold: true };
  const kepala = ws.getRow(4);
  kolom.forEach(([t], i) => {
    const c = kepala.getCell(i + 1); c.value = t;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  kepala.height = 30;
  const tipis = { style: 'thin', color: { argb: 'FFBFBFBF' } } as const;
  let r = 5;
  for (const x of peserta) {
    const row = ws.getRow(r);
    kolom.forEach(([, , f], i) => { const c = row.getCell(i + 1); c.value = f(x, r) as any; c.border = { top: tipis, left: tipis, bottom: tipis, right: tipis }; });
    row.getCell(2).numFmt = '@'; row.getCell(3).numFmt = '@'; row.getCell(5).numFmt = 'dd/mm/yyyy';
    for (let c = 6; c <= n; c++) row.getCell(c).numFmt = '#,##0';
    r++;
  }
  const t = ws.getRow(r);
  ws.mergeCells(r, 1, r, 5); t.getCell(1).value = 'TOTAL'; t.getCell(1).alignment = { horizontal: 'center' };
  // nilai total tiap kolom (hasil rumus) dihitung dari baris yang sudah ditulis
  for (let c = 6; c <= n; c++) {
    let jml = 0; for (let rr = 5; rr < r; rr++) { const v: any = ws.getCell(rr, c).value; jml += typeof v === 'number' ? v : Number(v?.result ?? 0); }
    const cell = t.getCell(c); cell.value = peserta.length ? { formula: `SUM(${huruf(c)}5:${huruf(c)}${r - 1})`, result: jml } : 0; cell.numFmt = '#,##0';
  }
  t.font = { bold: true }; for (let c = 1; c <= n; c++) t.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  ws.getCell(r + 2, 1).value = `${peserta.length} peserta. Dibuat dari HRIS; upah & tarif mengikuti menu BPJS dan Aturan & Kebijakan.`;
  ws.getCell(r + 2, 1).font = { italic: true, size: 9, color: { argb: 'FF595959' } };
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `rincian-${tk ? 'bpjs-tk' : 'bpjs-kesehatan'}${judulPeriode ? '-' + judulPeriode.replace(/\s+/g, '-').toLowerCase() : ''}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

import type { FinanceDataset } from '../types/finance';

export type TemplateMode = 'starter' | 'sample';

type CellValue = string | number | boolean | null | undefined;

interface SheetDefinition {
  name: string;
  headers: string[];
  rows: CellValue[][];
  colWidths?: number[];
  freezeHeader?: boolean;
}

const textEncoder = new TextEncoder();

// Standard IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(raw: string): string {
  // Strip control characters disallowed in XML 1.0
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetters(zeroBasedIndex: number): string {
  let col = zeroBasedIndex + 1;
  let letters = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    col = Math.floor((col - 1) / 26);
  }
  return letters;
}

function buildWorksheetXml(sheet: SheetDefinition): string {
  const allRows: CellValue[][] = [sheet.headers, ...sheet.rows];
  const colCount = sheet.headers.length;

  // Compute sensible column widths if not explicitly specified
  const widths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    if (sheet.colWidths && sheet.colWidths[c]) {
      widths.push(sheet.colWidths[c]);
      continue;
    }
    let maxLen = String(sheet.headers[c] ?? '').length;
    for (const r of sheet.rows.slice(0, 80)) {
      const len = String(r[c] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    widths.push(Math.min(48, Math.max(12, maxLen + 4)));
  }

  const colsXml =
    '<cols>' +
    widths
      .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
      .join('') +
    '</cols>';

  const freezePaneXml =
    sheet.freezeHeader === false
      ? '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
      : '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';

  const rowsXml = allRows
    .map((row, rowIdx) => {
      const excelRowNum = rowIdx + 1;
      const isHeader = rowIdx === 0;
      const cellsXml = row
        .map((val, colIdx) => {
          const ref = `${columnIndexToLetters(colIdx)}${excelRowNum}`;
          if (isHeader) {
            return `<c r="${ref}" t="inlineStr" s="1"><is><t>${escapeXml(String(val ?? ''))}</t></is></c>`;
          }
          if (val === null || val === undefined || val === '') {
            return `<c r="${ref}" s="0"/>`;
          }
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" t="n" s="2"><v>${val}</v></c>`;
          }
          if (typeof val === 'boolean') {
            return `<c r="${ref}" t="b" s="0"><v>${val ? 1 : 0}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="0"><is><t>${escapeXml(String(val))}</t></is></c>`;
        })
        .join('');
      const rowHeightAttr = isHeader ? ' ht="24" customHeight="1"' : '';
      return `<row r="${excelRowNum}"${rowHeightAttr}>${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    freezePaneXml +
    '<sheetFormatPr defaultRowHeight="19"/>' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

function buildStylesXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1E2430"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '</styleSheet>'
  );
}

function createZipArchive(entries: Array<{ name: string; content: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const data = entry.content;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // method: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5821, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // method: STORE
    cv.setUint16(12, 0, true); // mod time
    cv.setUint16(14, 0x5821, true); // mod date
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralParts.reduce((sum, p) => sum + p.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);
  return output;
}

export function createStarterTemplateDataset(): FinanceDataset {
  const today = new Date().toISOString().slice(0, 10);
  return {
    accounts: [
      {
        accountId: 'acc-cash',
        accountName: 'Kas Tunai',
        accountCode: '1010',
        description: 'Uang tunai harian di dompet / kas kecil',
        accountType: 'Cash',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-bank-utama',
        accountName: 'Bank Utama',
        accountCode: '1110',
        description: 'Rekening bank utama untuk pemasukan dan pembayaran rutin',
        accountType: 'Bank',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-ewallet',
        accountName: 'E-Wallet',
        accountCode: '1120',
        description: 'Dompet digital (GoPay / DANA / OVO / ShopeePay)',
        accountType: 'Bank',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-tabungan',
        accountName: 'Tabungan',
        accountCode: '1200',
        description: 'Simpanan jangka menengah & dana darurat',
        accountType: 'Other Current Asset',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-piutang',
        accountName: 'Piutang',
        accountCode: '1300',
        description: 'Tagihan klien atau pinjaman kepada pihak lain',
        accountType: 'Other Current Asset',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-utang',
        accountName: 'Utang',
        accountCode: '2100',
        description: 'Kewajiban / pinjaman jangka pendek',
        accountType: 'Other Current Liability',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-modal',
        accountName: 'Modal Pemilik',
        accountCode: '3100',
        description: 'Modal awal & ekuitas pemilik',
        accountType: 'Equity',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-gaji',
        accountName: 'Gaji & Penghasilan',
        accountCode: '4100',
        description: 'Pemasukan rutin bulanan',
        accountType: 'Income',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-penjualan',
        accountName: 'Pendapatan Usaha / Jasa',
        accountCode: '4200',
        description: 'Pendapatan proyek, jasa, atau penjualan produk',
        accountType: 'Income',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-hpp',
        accountName: 'Harga Pokok Penjualan',
        accountCode: '5000',
        description: 'Biaya langsung produksi / pembelian barang dagang',
        accountType: 'Cost Of Goods Sold',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-pokok',
        accountName: 'Pengeluaran Pokok',
        accountCode: '6100',
        description: 'Akun induk kebutuhan rutin bulanan',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-konsumsi',
        accountName: 'Konsumsi',
        accountCode: '6101',
        description: 'Makan harian, belanja dapur, dan minuman',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: 'Pengeluaran Pokok',
      },
      {
        accountId: 'acc-tagihan',
        accountName: 'Tagihan & Utilitas',
        accountCode: '6102',
        description: 'Listrik, internet, pulsa, dan langganan',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: 'Pengeluaran Pokok',
      },
      {
        accountId: 'acc-transportasi',
        accountName: 'Transportasi',
        accountCode: '6103',
        description: 'BBM, parkir, transportasi online, dan servis',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: 'Pengeluaran Pokok',
      },
      {
        accountId: 'acc-tempat-tinggal',
        accountName: 'Tempat Tinggal',
        accountCode: '6104',
        description: 'Sewa kos/kontrakan dan perawatan rumah',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: 'Pengeluaran Pokok',
      },
      {
        accountId: 'acc-gaya-hidup',
        accountName: 'Gaya Hidup & Hiburan',
        accountCode: '6200',
        description: 'Hobi, rekreasi, dan hiburan',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-sedekah',
        accountName: 'Sedekah & Sosial',
        accountCode: '6300',
        description: 'Infaq, zakat, dan donasi sosial',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
      {
        accountId: 'acc-admin-bank',
        accountName: 'Biaya Administrasi Bank',
        accountCode: '6400',
        description: 'Biaya admin bulanan bank dan biaya transfer',
        accountType: 'Expense',
        accountStatus: 'Active',
        currency: 'IDR',
        parentAccount: '',
      },
    ],
    bankDetails: [
      {
        accountId: 'acc-bank-utama',
        accountName: 'Bank Utama',
        accountType: 'Bank',
        bankName: 'Nama Bank Anda',
        accountNumber: '',
        bankIdentifierCode: '',
        openingBalance: 0,
        openingBalanceDate: today,
        isPrimary: true,
        status: 'Active',
        description: 'Rekening bank operasional utama',
      },
      {
        accountId: 'acc-ewallet',
        accountName: 'E-Wallet',
        accountType: 'Bank',
        bankName: 'Dompet Digital',
        accountNumber: '',
        bankIdentifierCode: '',
        openingBalance: 0,
        openingBalanceDate: today,
        isPrimary: false,
        status: 'Active',
        description: 'Dompet digital untuk transaksi harian',
      },
      {
        accountId: 'acc-cash',
        accountName: 'Kas Tunai',
        accountType: 'Cash',
        bankName: 'Kas Tunai',
        accountNumber: '',
        bankIdentifierCode: '',
        openingBalance: 0,
        openingBalanceDate: today,
        isPrimary: false,
        status: 'Active',
        description: 'Uang tunai di dompet / kas kecil',
      },
    ],
    deposits: [],
    expenses: [],
    transfers: [],
    journals: [],
    reconciliations: [],
  };
}

function createGenericSampleDataset(): FinanceDataset {
  const base = createStarterTemplateDataset();
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const d01 = `${monthPrefix}-01`;
  const d03 = `${monthPrefix}-03`;
  const d05 = `${monthPrefix}-05`;
  const d08 = `${monthPrefix}-08`;

  return {
    ...base,
    bankDetails: base.bankDetails.map((b) =>
      b.accountName === 'Bank Utama'
        ? { ...b, openingBalance: 5000000, openingBalanceDate: d01 }
        : b.accountName === 'E-Wallet'
        ? { ...b, openingBalance: 500000, openingBalanceDate: d01 }
        : { ...b, openingBalance: 300000, openingBalanceDate: d01 }
    ),
    deposits: [
      {
        rowIndex: 2,
        transactionDate: d01,
        transactionType: 'Deposit',
        fromAccount: 'Gaji & Penghasilan',
        toAccount: 'Bank Utama',
        reference: 'DEP-001',
        description: 'Pemasukan gaji bulanan (contoh)',
        paymentMode: 'Transfer Bank',
        total: 8500000,
      },
      {
        rowIndex: 3,
        transactionDate: d05,
        transactionType: 'Deposit',
        fromAccount: 'Pendapatan Usaha / Jasa',
        toAccount: 'Bank Utama',
        reference: 'DEP-002',
        description: 'Pembayaran proyek klien (contoh)',
        paymentMode: 'Transfer Bank',
        total: 2500000,
      },
    ],
    expenses: [
      {
        rowIndex: 2,
        expenseDate: d03,
        expenseDescription: 'Belanja kebutuhan dapur & makan (contoh)',
        expenseAccount: 'Konsumsi',
        paidThrough: 'Bank Utama',
        vendor: 'Supermarket',
        entryNumber: 1,
        expenseAmount: 650000,
        total: 650000,
        reference: 'EXP-001',
      },
      {
        rowIndex: 3,
        expenseDate: d05,
        expenseDescription: 'Tagihan listrik & internet bulanan (contoh)',
        expenseAccount: 'Tagihan & Utilitas',
        paidThrough: 'Bank Utama',
        vendor: 'PLN & ISP',
        entryNumber: 2,
        expenseAmount: 450000,
        total: 450000,
        reference: 'EXP-002',
      },
      {
        rowIndex: 4,
        expenseDate: d08,
        expenseDescription: 'BBM dan transportasi harian (contoh)',
        expenseAccount: 'Transportasi',
        paidThrough: 'E-Wallet',
        vendor: 'SPBU',
        entryNumber: 3,
        expenseAmount: 180000,
        total: 180000,
        reference: 'EXP-003',
      },
    ],
    transfers: [
      {
        rowIndex: 2,
        transactionDate: d03,
        transactionType: 'Transfer',
        fromAccount: 'Bank Utama',
        toAccount: 'E-Wallet',
        reference: 'TRF-001',
        description: 'Top up dompet digital (contoh)',
        total: 500000,
      },
    ],
    journals: [],
    reconciliations: [],
  };
}

export function buildTemplateSheets(mode: TemplateMode): SheetDefinition[] {
  const dataset = mode === 'sample' ? createGenericSampleDataset() : createStarterTemplateDataset();

  const guideSheet: SheetDefinition = {
    name: 'Panduan_Setup',
    headers: ['Langkah', 'Instruksi Integrasi Financial Manager Tools', 'Catatan Penting'],
    colWidths: [14, 58, 44],
    rows: [
      [
        '1. Unggah',
        'Unggah file Template_Financial_Manager_Tools.xlsx ini ke Google Drive Anda.',
        'Buka file lalu pilih File -> Simpan sebagai Google Spreadsheet.',
      ],
      [
        '2. Jangan Ubah Header',
        'Pertahankan nama 7 tab data (Bagan_Akun, Detail_Rekening, Setoran, Pengeluaran, Transfer_Dana, Jurnal_Manual, Rekonsiliasi_Bank) dan baris header kolomnya.',
        'Aplikasi membaca dan menulis data berdasarkan nama tab & header kolom tersebut.',
      ],
      [
        '3. Pasang Apps Script',
        'Di Google Sheets, buka menu Ekstensi -> Apps Script, hapus isi default, lalu tempel kode Code.gs dari halaman Pengaturan Financial Manager Tools.',
        'Ganti nilai API_TOKEN di baris paling atas Code.gs dengan token rahasia pilihan Anda.',
      ],
      [
        '4. Deploy Web App',
        'Klik Terapkan (Deploy) -> Deployment baru -> Jenis: Aplikasi Web. Jalankan sebagai: Saya (Me), Akses: Siapa saja (Anyone).',
        'Salin URL Web App yang berakhiran /exec.',
      ],
      [
        '5. Tautkan di Akun',
        'Buka Pengaturan -> Integrasi Google Sheets di Financial Manager Tools, masukkan URL Web App dan Token API Anda, lalu klik Simpan & Sinkronkan.',
        'Setiap akun di Financial Manager Tools menyimpan tautan spreadsheet pribadinya masing-masing. Kolom proofUrl menyimpan link bukti pembayaran (http/https).',
      ],
    ],
  };

  const accountsSheet: SheetDefinition = {
    name: 'Bagan_Akun',
    headers: [
      'accountId',
      'accountName',
      'accountCode',
      'description',
      'accountType',
      'accountStatus',
      'currency',
      'parentAccount',
    ],
    rows: dataset.accounts.map((a) => [
      a.accountId,
      a.accountName,
      a.accountCode,
      a.description,
      a.accountType,
      a.accountStatus,
      a.currency,
      a.parentAccount,
    ]),
  };

  const bankDetailsSheet: SheetDefinition = {
    name: 'Detail_Rekening',
    headers: [
      'accountId',
      'accountName',
      'accountType',
      'bankName',
      'accountNumber',
      'bankIdentifierCode',
      'openingBalance',
      'openingBalanceDate',
      'isPrimary',
      'status',
      'description',
    ],
    rows: dataset.bankDetails.map((b) => [
      b.accountId,
      b.accountName,
      b.accountType,
      b.bankName,
      b.accountNumber,
      b.bankIdentifierCode,
      b.openingBalance,
      b.openingBalanceDate,
      b.isPrimary,
      b.status,
      b.description,
    ]),
  };

  const depositsSheet: SheetDefinition = {
    name: 'Setoran',
    headers: [
      'transactionDate',
      'transactionType',
      'fromAccount',
      'toAccount',
      'reference',
      'description',
      'paymentMode',
      'total',
      'proofUrl',
    ],
    rows: dataset.deposits.map((d) => [
      d.transactionDate,
      d.transactionType,
      d.fromAccount,
      d.toAccount,
      d.reference,
      d.description,
      d.paymentMode,
      d.total,
      d.proofUrl ?? '',
    ]),
  };

  const expensesSheet: SheetDefinition = {
    name: 'Pengeluaran',
    headers: [
      'expenseDate',
      'expenseDescription',
      'expenseAccount',
      'paidThrough',
      'vendor',
      'entryNumber',
      'expenseAmount',
      'total',
      'reference',
      'proofUrl',
    ],
    rows: dataset.expenses.map((e) => [
      e.expenseDate,
      e.expenseDescription,
      e.expenseAccount,
      e.paidThrough,
      e.vendor,
      e.entryNumber,
      e.expenseAmount,
      e.total,
      e.reference,
      e.proofUrl ?? '',
    ]),
  };

  const transfersSheet: SheetDefinition = {
    name: 'Transfer_Dana',
    headers: [
      'transactionDate',
      'transactionType',
      'fromAccount',
      'toAccount',
      'reference',
      'description',
      'total',
      'proofUrl',
    ],
    rows: dataset.transfers.map((t) => [
      t.transactionDate,
      t.transactionType,
      t.fromAccount,
      t.toAccount,
      t.reference,
      t.description,
      t.total,
      t.proofUrl ?? '',
    ]),
  };

  const journalsSheet: SheetDefinition = {
    name: 'Jurnal_Manual',
    headers: [
      'journalId',
      'journalNumber',
      'journalDate',
      'reversingDate',
      'referenceNumber',
      'notes',
      'reportingMethod',
      'currency',
      'status',
      'accountName',
      'lineDescription',
      'debit',
      'credit',
      'proofUrl',
    ],
    rows: dataset.journals.map((j) => [
      j.journalId,
      j.journalNumber,
      j.journalDate,
      j.reversingDate,
      j.referenceNumber,
      j.notes,
      j.reportingMethod,
      j.currency,
      j.status,
      j.accountName,
      j.lineDescription,
      j.debit,
      j.credit,
      j.proofUrl ?? '',
    ]),
  };

  const reconciliationsSheet: SheetDefinition = {
    name: 'Rekonsiliasi_Bank',
    headers: [
      'reconciliationId',
      'accountName',
      'statementDate',
      'closingBalanceBank',
      'bookBalance',
      'difference',
      'status',
      'notes',
    ],
    rows: dataset.reconciliations.map((r) => [
      r.reconciliationId,
      r.accountName,
      r.statementDate,
      r.closingBalanceBank,
      r.bookBalance,
      r.difference,
      r.status,
      r.notes,
    ]),
  };

  return [
    guideSheet,
    accountsSheet,
    bankDetailsSheet,
    depositsSheet,
    expensesSheet,
    transfersSheet,
    journalsSheet,
    reconciliationsSheet,
  ];
}

/**
 * Generate a standards-compliant OOXML (.xlsx) workbook buffer containing all required sheets
 * for Financial Manager Tools. Imports cleanly into Google Sheets, Microsoft Excel, and LibreOffice.
 */
export function generateSpreadsheetTemplateXlsx(mode: TemplateMode = 'starter'): Uint8Array {
  const sheets = buildTemplateSheets(mode);

  const sheetOverrides = sheets
    .map(
      (_s, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheetOverrides +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookSheetsXml = sheets
    .map(
      (s, idx) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${workbookSheetsXml}</sheets>` +
    '</workbook>';

  const workbookRelsEntries = sheets
    .map(
      (_s, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');

  const stylesRelId = `rId${sheets.length + 1}`;
  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    workbookRelsEntries +
    `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const entries: Array<{ name: string; content: Uint8Array }> = [
    { name: '[Content_Types].xml', content: textEncoder.encode(contentTypesXml) },
    { name: '_rels/.rels', content: textEncoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', content: textEncoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', content: textEncoder.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', content: textEncoder.encode(buildStylesXml()) },
  ];

  sheets.forEach((sheet, idx) => {
    entries.push({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      content: textEncoder.encode(buildWorksheetXml(sheet)),
    });
  });

  return createZipArchive(entries);
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSpreadsheetTemplateXlsx(mode: TemplateMode = 'starter'): void {
  const bytes = generateSpreadsheetTemplateXlsx(mode);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename =
    mode === 'sample'
      ? 'Template_Financial_Manager_Tools_Contoh.xlsx'
      : 'Template_Financial_Manager_Tools_Siap_Pakai.xlsx';
  triggerFileDownload(blob, filename);
}

export function downloadAppsScriptCodeFile(scriptContent: string): void {
  const blob = new Blob([scriptContent], { type: 'text/plain;charset=utf-8' });
  triggerFileDownload(blob, 'Code_Financial_Manager_Tools.gs');
}

import * as ExcelJS from 'exceljs';
import { AppError } from './db';
import { createBrand, listBrands, resolveBrandIdByName } from './brand-service';
import { createProduct, listProducts } from './pos-service';
import { getPrisma, withPrismaTransaction } from './prisma';
import { createUnit, listUnits, resolveUnitIdByAbbreviation } from './unit-service';

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Upload cap for import workbooks. */
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

/** Guard rail so a runaway sheet cannot hold a transaction open indefinitely. */
const MAX_IMPORT_ROWS = 5000;

/** Cap on reported per-row issues, so a badly broken file cannot return megabytes of JSON. */
const MAX_REPORTED_ISSUES = 100;

const HEADER_SCAN_ROWS = 10;

type XlsxInput = Parameters<ExcelJS.Xlsx['load']>[0];

interface ColumnSpec {
  key: string;
  header: string;
  width: number;
  required?: boolean;
  /** Alternative header spellings accepted on import. */
  aliases?: string[];
  /** Rendered as a decimal BDT amount in the workbook, stored as integer poisha. */
  money?: boolean;
  /** Informational columns are exported but never written back on import. */
  readOnly?: boolean;
}

const BRAND_COLUMNS: ColumnSpec[] = [
  {
    key: 'name',
    header: 'Brand Name',
    width: 26,
    required: true,
    aliases: ['brand', 'name', 'title', 'manufacturer'],
  },
  {
    key: 'description',
    header: 'Description',
    width: 46,
    aliases: ['notes', 'note', 'details', 'detail'],
  },
  { key: 'color', header: 'Color', width: 12, aliases: ['colour', 'hex', 'hexcolor'] },
  { key: 'sortOrder', header: 'Sort Order', width: 11, aliases: ['order', 'sort', 'position'] },
  { key: 'active', header: 'Active', width: 9, aliases: ['status', 'enabled', 'isactive'] },
  {
    key: 'productCount',
    header: 'Products',
    width: 10,
    readOnly: true,
    aliases: ['productcount', 'productscount'],
  },
  {
    key: 'stockCostValue',
    header: 'Stock Value (BDT)',
    width: 18,
    readOnly: true,
    money: true,
    aliases: ['stockvalue', 'stockvaluebdt', 'inventoryvalue'],
  },
];

const UNIT_COLUMNS: ColumnSpec[] = [
  {
    key: 'name',
    header: 'Unit Name',
    width: 26,
    required: true,
    aliases: ['unit', 'name', 'unitname', 'unitofmeasure'],
  },
  {
    key: 'abbreviation',
    header: 'Abbreviation',
    width: 14,
    required: true,
    aliases: ['abbr', 'short', 'shortform', 'code', 'symbol'],
  },
  {
    key: 'description',
    header: 'Description',
    width: 46,
    aliases: ['notes', 'note', 'details', 'detail'],
  },
  { key: 'color', header: 'Color', width: 12, aliases: ['colour', 'hex', 'hexcolor'] },
  { key: 'sortOrder', header: 'Sort Order', width: 11, aliases: ['order', 'sort', 'position'] },
  { key: 'active', header: 'Active', width: 9, aliases: ['status', 'enabled', 'isactive'] },
  {
    key: 'productCount',
    header: 'Products',
    width: 10,
    readOnly: true,
    aliases: ['productcount', 'productscount'],
  },
  {
    key: 'stockCostValue',
    header: 'Stock Value (BDT)',
    width: 18,
    readOnly: true,
    money: true,
    aliases: ['stockvalue', 'stockvaluebdt', 'inventoryvalue'],
  },
];

const PRODUCT_COLUMNS: ColumnSpec[] = [
  {
    key: 'sku',
    header: 'SKU',
    width: 16,
    required: true,
    aliases: ['code', 'productcode', 'itemcode'],
  },
  { key: 'barcode', header: 'Barcode', width: 16, aliases: ['ean', 'upc'] },
  {
    key: 'name',
    header: 'Product Name',
    width: 42,
    required: true,
    aliases: ['name', 'title', 'item', 'product'],
  },
  { key: 'brand', header: 'Brand', width: 18, aliases: ['brandname', 'manufacturer'] },
  { key: 'category', header: 'Category', width: 18, aliases: ['productcategory'] },
  { key: 'subcategory', header: 'Sub-Category', width: 20, aliases: ['subcat', 'subcategoryname'] },
  { key: 'unit', header: 'Unit', width: 9, aliases: ['uom', 'unitofmeasure'] },
  {
    key: 'costPrice',
    header: 'Cost Price (BDT)',
    width: 16,
    money: true,
    aliases: ['costprice', 'cost', 'buyprice', 'purchaseprice', 'costpricebdt'],
  },
  {
    key: 'salePrice',
    header: 'Sale Price (BDT)',
    width: 16,
    money: true,
    aliases: ['saleprice', 'price', 'sellingprice', 'retailprice', 'mrp', 'salepricebdt'],
  },
  { key: 'taxRate', header: 'VAT %', width: 9, aliases: ['vat', 'tax', 'taxrate', 'vatpercent'] },
  {
    key: 'stockQty',
    header: 'Stock Qty',
    width: 11,
    aliases: ['stock', 'quantity', 'qty', 'openingstock', 'openingstockqty'],
  },
  {
    key: 'lowStockThreshold',
    header: 'Low Stock Threshold',
    width: 20,
    aliases: ['lowstock', 'reorderlevel', 'minstock', 'alertqty'],
  },
  { key: 'active', header: 'Active', width: 9, aliases: ['status', 'enabled', 'isactive'] },
  { key: 'imageUrl', header: 'Image URL', width: 34, aliases: ['image', 'photo', 'photourl'] },
];

// ── Cell coercion ───────────────────────────────────────────────────────────

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();

  const v = value as {
    richText?: Array<{ text?: string }>;
    text?: string;
    result?: unknown;
    error?: unknown;
  };
  if (Array.isArray(v.richText)) {
    return v.richText.map((part) => part.text ?? '').join('').trim();
  }
  if (typeof v.text === 'string') return v.text.trim();
  if (v.error !== undefined) return '';
  if (v.result !== undefined && v.result !== null) {
    if (typeof v.result === 'object') return cellText(v.result as ExcelJS.CellValue);
    return String(v.result).trim();
  }
  return '';
}

/** Reads a numeric cell, tolerating "৳1,250.00"-style strings from hand-edited sheets. */
function cellNumber(value: ExcelJS.CellValue): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = cellText(value).replace(/[,\s৳$]/g, '');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function cellBool(value: ExcelJS.CellValue, fallback: boolean): boolean {
  const text = cellText(value).toLowerCase();
  if (!text) return fallback;
  if (['true', 'yes', 'y', '1', 'active', 'enabled'].includes(text)) return true;
  if (['false', 'no', 'n', '0', 'inactive', 'disabled'].includes(text)) return false;
  return fallback;
}

function normalizeHeader(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toMinor(bdt: number): number {
  return Math.round(bdt * 100);
}

function toBdt(minor: number): number {
  return Math.round(minor) / 100;
}

// ── Workbook helpers ────────────────────────────────────────────────────────

async function workbookToBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const written = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(written) ? written : Buffer.from(written as ArrayBuffer);
}

function styleHeaderRow(sheet: ExcelJS.Worksheet, columnCount: number): void {
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: 'middle' };
  for (let c = 1; c <= columnCount; c++) {
    const cell = header.getCell(c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE8F0EA' },
    };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFBBBBBB' } } };
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function addInstructionsSheet(
  workbook: ExcelJS.Workbook,
  title: string,
  lines: string[],
): void {
  const sheet = workbook.addWorksheet('Read Me');
  sheet.getColumn(1).width = 110;
  const heading = sheet.addRow([title]);
  heading.font = { bold: true, size: 13 };
  sheet.addRow([]);
  for (const line of lines) {
    const row = sheet.addRow([line]);
    row.alignment = { wrapText: true, vertical: 'top' };
  }
}

// ── Export ──────────────────────────────────────────────────────────────────

export async function exportBrandsWorkbook(): Promise<Buffer> {
  const brands = await listBrands();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pinnacle POS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Brands');
  sheet.columns = BRAND_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  for (const brand of brands) {
    sheet.addRow({
      name: brand.name,
      description: brand.description ?? '',
      color: brand.color,
      sortOrder: brand.sortOrder,
      active: brand.active ? 'TRUE' : 'FALSE',
      productCount: brand.productCount,
      stockCostValue: toBdt(brand.stockCostValueMinor),
    });
  }

  styleHeaderRow(sheet, BRAND_COLUMNS.length);
  const valueColumn = sheet.getColumn('stockCostValue');
  valueColumn.numFmt = '#,##0.00';

  addInstructionsSheet(workbook, 'Brands — export & import', [
    'HOW TO IMPORT',
    '1. Fill in this sheet (or the exported copy) keeping the header row in row 1.',
    '2. On the Brands page choose Import and select the .xlsx file.',
    '3. Brands whose name already exists are SKIPPED and never overwritten. Only new brands are created.',
    '',
    'COLUMNS',
    'Brand Name — required, must be unique (case-insensitive).',
    'Description — optional free text.',
    'Color — optional 6-digit hex like #1d4ed8; defaults to #0b6b3e.',
    'Sort Order — optional integer controlling display order; defaults to 0.',
    'Active — TRUE or FALSE; blank means TRUE.',
    'Products / Stock Value (BDT) — read-only report columns, ignored on import.',
    '',
    'A brand that still has products assigned cannot be deleted until those products are reassigned.',
  ]);

  return workbookToBuffer(workbook);
}

export async function exportUnitsWorkbook(): Promise<Buffer> {
  const units = await listUnits();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pinnacle POS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Units');
  sheet.columns = UNIT_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  for (const unit of units) {
    sheet.addRow({
      name: unit.name,
      abbreviation: unit.abbreviation,
      description: unit.description ?? '',
      color: unit.color,
      sortOrder: unit.sortOrder,
      active: unit.active ? 'TRUE' : 'FALSE',
      productCount: unit.productCount,
      stockCostValue: toBdt(unit.stockCostValueMinor),
    });
  }

  styleHeaderRow(sheet, UNIT_COLUMNS.length);
  sheet.getColumn('stockCostValue').numFmt = '#,##0.00';

  addInstructionsSheet(workbook, 'Units — export & import', [
    'HOW TO IMPORT',
    '1. Fill in this sheet (or the exported copy) keeping the header row in row 1.',
    '2. On the Units page choose Import and select the .xlsx file.',
    '3. Units whose name or abbreviation already exists are SKIPPED and never overwritten. Only new units are created.',
    '',
    'COLUMNS',
    'Unit Name — required, must be unique (case-insensitive). e.g. Pieces.',
    'Abbreviation — required, must be unique (case-insensitive). This is the short form shown on products, e.g. pcs.',
    'Description — optional free text.',
    'Color — optional 6-digit hex like #1d4ed8; defaults to #0b6b3e.',
    'Sort Order — optional integer controlling display order; defaults to 0.',
    'Active — TRUE or FALSE; blank means TRUE.',
    'Products / Stock Value (BDT) — read-only report columns, ignored on import.',
    '',
    'A unit that still has products assigned cannot be deleted until those products are reassigned.',
  ]);

  return workbookToBuffer(workbook);
}

export async function exportProductsWorkbook(): Promise<Buffer> {
  const products = await listProducts();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pinnacle POS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Products');
  sheet.columns = PRODUCT_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  for (const p of products) {
    sheet.addRow({
      sku: p.sku,
      barcode: p.barcode ?? '',
      name: p.name,
      brand: p.brandName ?? '',
      category: p.category,
      subcategory: p.subcategory ?? '',
      unit: p.unit,
      costPrice: toBdt(p.costPriceMinor),
      salePrice: toBdt(p.salePriceMinor),
      taxRate: p.taxRate,
      stockQty: p.stockQty,
      lowStockThreshold: p.lowStockThreshold,
      active: p.active ? 'TRUE' : 'FALSE',
      imageUrl: p.imageUrl ?? '',
    });
  }

  styleHeaderRow(sheet, PRODUCT_COLUMNS.length);
  sheet.getColumn('costPrice').numFmt = '#,##0.00';
  sheet.getColumn('salePrice').numFmt = '#,##0.00';

  addInstructionsSheet(workbook, 'Products — export & import', [
    'HOW TO IMPORT',
    '1. Fill in this sheet (or the exported copy) keeping the header row in row 1. Extra sheets are ignored.',
    '2. On the Products page choose Import and select the .xlsx file.',
    '3. Rows whose SKU already exists are SKIPPED — existing products are never modified by an import.',
    '4. A brand named on a row is created automatically if it does not exist yet.',
    '',
    'COLUMNS',
    'SKU — required and unique. Matched case-insensitively.',
    'Product Name — required.',
    'Brand — optional brand name; matched case-insensitively and created when new.',
    'Category / Sub-Category — optional free text; "General" is used when Category is blank.',
    'Unit — optional, defaults to pcs.',
    'Cost Price (BDT) / Sale Price (BDT) — decimal amounts in taka, NOT in poisha. Required for new rows.',
    'VAT % — 0 to 100, defaults to 0.',
    'Stock Qty — opening quantity for a brand-new product.',
    'Low Stock Threshold — defaults to 5.',
    'Active — TRUE or FALSE; blank means TRUE.',
    'Image URL — optional absolute URL or uploaded image path.',
    '',
    'ACCOUNTING NOTE',
    'A new product imported with Stock Qty greater than zero and a non-zero cost posts an OPENING',
    'BALANCE journal entry (debit 1200 Merchandise Inventory, credit 3000 Owner Equity), exactly as',
    'creating the product by hand does. Rows are processed one at a time and a failing row is reported',
    'without rolling back the rows that already succeeded.',
  ]);

  return workbookToBuffer(workbook);
}

// ── Import parsing ──────────────────────────────────────────────────────────

interface ParsedSheet {
  sheet: ExcelJS.Worksheet;
  headerRowNumber: number;
  /** spec key → 1-based column number */
  columns: Map<string, number>;
}

function buildAliasMap(specs: ColumnSpec[]): Map<string, string> {
  const aliasToKey = new Map<string, string>();
  for (const spec of specs) {
    // First spec to claim an alias wins, so canonical headers beat later aliases.
    const candidates = [spec.header, ...(spec.aliases ?? [])];
    for (const candidate of candidates) {
      const normalized = normalizeHeader(candidate);
      if (normalized && !aliasToKey.has(normalized)) aliasToKey.set(normalized, spec.key);
    }
  }
  return aliasToKey;
}

/** Scans the first rows for the header line, so title/blank rows above it are tolerated. */
function parseSheet(
  workbook: ExcelJS.Workbook,
  preferredSheetName: string,
  specs: ColumnSpec[],
): ParsedSheet {
  const sheet = workbook.getWorksheet(preferredSheetName) ?? workbook.worksheets[0];
  if (!sheet) throw new AppError('The workbook contains no worksheets.', 400);

  const aliasToKey = buildAliasMap(specs);
  let best: { headerRowNumber: number; columns: Map<string, number> } | null = null;

  const lastScanRow = Math.min(sheet.rowCount, HEADER_SCAN_ROWS);
  for (let r = 1; r <= lastScanRow; r++) {
    const row = sheet.getRow(r);
    const columns = new Map<string, number>();
    for (let c = 1; c <= sheet.columnCount; c++) {
      const key = aliasToKey.get(normalizeHeader(cellText(row.getCell(c).value)));
      if (key && !columns.has(key)) columns.set(key, c);
    }
    if (columns.size === 0) continue;
    if (!best || columns.size > best.columns.size) best = { headerRowNumber: r, columns };
  }

  if (!best) {
    throw new AppError(
      `No header row found in sheet "${sheet.name}". Expected columns such as: ${specs
        .slice(0, 5)
        .map((s) => s.header)
        .join(', ')}.`,
      400,
    );
  }

  const missing = specs
    .filter((spec) => spec.required && !spec.readOnly && !best!.columns.has(spec.key))
    .map((spec) => spec.header);
  if (missing.length > 0) {
    throw new AppError(
      `Sheet "${sheet.name}" is missing required column(s): ${missing.join(', ')}. Download the export file and use it as the template.`,
      400,
    );
  }

  return { sheet, headerRowNumber: best.headerRowNumber, columns: best.columns };
}

function readRow(
  parsed: ParsedSheet,
  rowNumber: number,
): { values: Record<string, ExcelJS.CellValue>; isEmpty: boolean } {
  const row = parsed.sheet.getRow(rowNumber);
  const values: Record<string, ExcelJS.CellValue> = {};
  let isEmpty = true;
  for (const [key, columnNumber] of parsed.columns) {
    const value = row.getCell(columnNumber).value;
    values[key] = value;
    if (cellText(value) !== '') isEmpty = false;
  }
  return { values, isEmpty };
}

async function loadWorkbook(fileBuffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(fileBuffer as unknown as XlsxInput);
  } catch {
    throw new AppError(
      'That file could not be read as an .xlsx workbook. Save it as Excel Workbook (.xlsx) and try again.',
      400,
    );
  }
  return workbook;
}

/** Shape of the multer file object handed to controllers (memory storage). */
export interface UploadedWorkbookFile {
  buffer: Buffer;
  originalname?: string;
  size: number;
}

/**
 * Validates an uploaded workbook and returns its bytes. Shared by the brand and
 * product import endpoints so both reject the same inputs with the same wording.
 */
export function readUploadedWorkbook(file: UploadedWorkbookFile | undefined): Buffer {
  if (!file || !file.buffer || file.size === 0) {
    throw new AppError('Choose a non-empty .xlsx file to import.', 400);
  }
  if (!/\.xlsx$/i.test(file.originalname ?? '')) {
    throw new AppError(
      'Import accepts .xlsx workbooks only. Download this page\'s export file and use it as the template (legacy .xls and .csv files are not supported).',
      400,
    );
  }
  return file.buffer;
}

/** Builds the Content-Disposition value for a dated export download. */
export function exportDisposition(prefix: string): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `attachment; filename="${prefix}-${stamp}.xlsx"`;
}

export interface ImportIssue {
  row: number;
  message: string;
}

export interface ImportReport {
  totalRows: number;
  created: number;
  skipped: number;
  failed: number;
  /** Brands auto-created by a product import. */
  brandsCreated: number;
  /** Units auto-created by a product import. */
  unitsCreated: number;
  errors: ImportIssue[];
  skippedRows: ImportIssue[];
  /** True when issue lists were trimmed to the reporting cap. */
  issuesTruncated: boolean;
}

function emptyReport(): ImportReport {
  return {
    totalRows: 0,
    created: 0,
    skipped: 0,
    failed: 0,
    brandsCreated: 0,
    unitsCreated: 0,
    errors: [],
    skippedRows: [],
    issuesTruncated: false,
  };
}

function pushIssue(list: ImportIssue[], issue: ImportIssue, report: ImportReport): void {
  if (list.length >= MAX_REPORTED_ISSUES) {
    report.issuesTruncated = true;
    return;
  }
  list.push(issue);
}

function dataRowNumbers(parsed: ParsedSheet): number[] {
  const rowNumbers: number[] = [];
  const lastRow = parsed.sheet.rowCount;
  for (let r = parsed.headerRowNumber + 1; r <= lastRow; r++) {
    rowNumbers.push(r);
  }
  return rowNumbers;
}

// ── Brand import ────────────────────────────────────────────────────────────

export async function importBrandsWorkbook(fileBuffer: Buffer): Promise<ImportReport> {
  const workbook = await loadWorkbook(fileBuffer);
  const parsed = parseSheet(workbook, 'Brands', BRAND_COLUMNS);
  const report = emptyReport();

  const existing = await listBrands();
  const knownNames = new Set(existing.map((b) => b.name.trim().toLowerCase()));
  const seenInFile = new Set<string>();

  const rows = dataRowNumbers(parsed);
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new AppError(
      `This file has ${rows.length} rows; the import limit is ${MAX_IMPORT_ROWS} rows per file. Split it and import in batches.`,
      400,
    );
  }

  for (const rowNumber of rows) {
    const { values, isEmpty } = readRow(parsed, rowNumber);
    if (isEmpty) continue;
    report.totalRows += 1;

    const name = cellText(values.name);
    if (!name) {
      report.failed += 1;
      pushIssue(report.errors, { row: rowNumber, message: 'Brand Name is required.' }, report);
      continue;
    }

    const key = name.toLowerCase();
    // Checked before the existing set, which also absorbs brands created earlier in this run.
    if (seenInFile.has(key)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `Brand "${name}" is repeated in this file — skipped.` },
        report,
      );
      continue;
    }
    if (knownNames.has(key)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `Brand "${name}" already exists — skipped.` },
        report,
      );
      continue;
    }

    const sortOrder = cellNumber(values.sortOrder);
    try {
      await createBrand({
        name,
        description: cellText(values.description) || null,
        color: cellText(values.color) || undefined,
        sortOrder: sortOrder === null ? 0 : Math.max(0, Math.round(sortOrder)),
        active: cellBool(values.active, true),
      });
      knownNames.add(key);
      seenInFile.add(key);
      report.created += 1;
    } catch (err) {
      report.failed += 1;
      pushIssue(
        report.errors,
        { row: rowNumber, message: err instanceof Error ? err.message : 'Could not create brand.' },
        report,
      );
    }
  }

  return report;
}

// ── Unit import ─────────────────────────────────────────────────────────────

export async function importUnitsWorkbook(fileBuffer: Buffer): Promise<ImportReport> {
  const workbook = await loadWorkbook(fileBuffer);
  const parsed = parseSheet(workbook, 'Units', UNIT_COLUMNS);
  const report = emptyReport();

  const existing = await listUnits();
  const knownNames = new Set(existing.map((u) => u.name.trim().toLowerCase()));
  const knownAbbreviations = new Set(existing.map((u) => u.abbreviation.trim().toLowerCase()));
  const seenInFile = new Set<string>();

  const rows = dataRowNumbers(parsed);
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new AppError(
      `This file has ${rows.length} rows; the import limit is ${MAX_IMPORT_ROWS} rows per file. Split it and import in batches.`,
      400,
    );
  }

  for (const rowNumber of rows) {
    const { values, isEmpty } = readRow(parsed, rowNumber);
    if (isEmpty) continue;
    report.totalRows += 1;

    const name = cellText(values.name);
    const abbreviation = cellText(values.abbreviation);
    if (!name || !abbreviation) {
      report.failed += 1;
      pushIssue(
        report.errors,
        {
          row: rowNumber,
          message: `Unit Name and Abbreviation are both required (name: "${name || '—'}", abbreviation: "${abbreviation || '—'}").`,
        },
        report,
      );
      continue;
    }

    const nameKey = name.toLowerCase();
    const abbrKey = abbreviation.toLowerCase();
    // Checked before the existing sets, which also absorb units created earlier in this run.
    if (seenInFile.has(nameKey)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `Unit "${name}" is repeated in this file — skipped.` },
        report,
      );
      continue;
    }
    if (knownNames.has(nameKey)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `Unit "${name}" already exists — skipped.` },
        report,
      );
      continue;
    }
    if (knownAbbreviations.has(abbrKey)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        {
          row: rowNumber,
          message: `Unit abbreviation "${abbreviation}" already exists — skipped.`,
        },
        report,
      );
      continue;
    }

    const sortOrder = cellNumber(values.sortOrder);
    try {
      await createUnit({
        name,
        abbreviation,
        description: cellText(values.description) || null,
        color: cellText(values.color) || undefined,
        sortOrder: sortOrder === null ? 0 : Math.max(0, Math.round(sortOrder)),
        active: cellBool(values.active, true),
      });
      knownNames.add(nameKey);
      knownAbbreviations.add(abbrKey);
      seenInFile.add(nameKey);
      report.created += 1;
    } catch (err) {
      report.failed += 1;
      pushIssue(
        report.errors,
        { row: rowNumber, message: err instanceof Error ? err.message : 'Could not create unit.' },
        report,
      );
    }
  }

  return report;
}

// ── Product import ──────────────────────────────────────────────────────────

export async function importProductsWorkbook(fileBuffer: Buffer): Promise<ImportReport> {
  const workbook = await loadWorkbook(fileBuffer);
  const parsed = parseSheet(workbook, 'Products', PRODUCT_COLUMNS);
  const report = emptyReport();

  const db = await getPrisma();
  const existingSkus = new Set(
    (await db.product.findMany({ select: { sku: true } })).map((p) => p.sku.trim().toUpperCase()),
  );
  const seenInFile = new Set<string>();

  // Brand names resolved during this import, so repeats do not re-query.
  const brandCache = new Map<string, string | null>();
  // Unit abbreviations resolved during this import, for the same reason.
  const unitCache = new Map<string, string | null>();

  const rows = dataRowNumbers(parsed);
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new AppError(
      `This file has ${rows.length} rows; the import limit is ${MAX_IMPORT_ROWS} rows per file. Split it and import in batches.`,
      400,
    );
  }

  for (const rowNumber of rows) {
    const { values, isEmpty } = readRow(parsed, rowNumber);
    if (isEmpty) continue;
    report.totalRows += 1;

    const sku = cellText(values.sku).toUpperCase();
    const name = cellText(values.name);
    if (!sku || !name) {
      report.failed += 1;
      pushIssue(
        report.errors,
        {
          row: rowNumber,
          message: `SKU and Product Name are both required (SKU: "${sku || '—'}", name: "${name || '—'}").`,
        },
        report,
      );
      continue;
    }

    // Checked before the existing set, which also absorbs SKUs created earlier in this run.
    if (seenInFile.has(sku)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `SKU ${sku} is repeated in this file — skipped.` },
        report,
      );
      continue;
    }
    if (existingSkus.has(sku)) {
      report.skipped += 1;
      pushIssue(
        report.skippedRows,
        { row: rowNumber, message: `SKU ${sku} already exists — skipped.` },
        report,
      );
      continue;
    }

    const costBdt = cellNumber(values.costPrice);
    const saleBdt = cellNumber(values.salePrice);
    if (costBdt === null || costBdt < 0 || saleBdt === null || saleBdt < 0) {
      report.failed += 1;
      pushIssue(
        report.errors,
        {
          row: rowNumber,
          message: 'Cost Price (BDT) and Sale Price (BDT) must both be non-negative amounts.',
        },
        report,
      );
      continue;
    }

    const stockRaw = cellNumber(values.stockQty);
    const stockQty = stockRaw === null ? 0 : Math.max(0, Math.round(stockRaw));
    if (stockRaw !== null && stockRaw < 0) {
      report.failed += 1;
      pushIssue(
        report.errors,
        { row: rowNumber, message: 'Stock Qty cannot be negative.' },
        report,
      );
      continue;
    }

    const taxRaw = cellNumber(values.taxRate);
    const lowStockRaw = cellNumber(values.lowStockThreshold);

    // Resolve the brand first, so a bad brand name fails the row before any product is written.
    const brandName = cellText(values.brand);
    let brandId: string | null = null;
    if (brandName) {
      const cacheKey = brandName.toLowerCase();
      if (brandCache.has(cacheKey)) {
        brandId = brandCache.get(cacheKey) ?? null;
      } else {
        try {
          const resolved = await withPrismaTransaction((tx) =>
            resolveBrandIdByName(tx, brandName),
          );
          brandId = resolved.brandId;
          if (resolved.created) report.brandsCreated += 1;
          brandCache.set(cacheKey, brandId);
        } catch (err) {
          report.failed += 1;
          pushIssue(
            report.errors,
            {
              row: rowNumber,
              message: `Could not resolve brand "${brandName}": ${
                err instanceof Error ? err.message : 'unknown error'
              }`,
            },
            report,
          );
          continue;
        }
      }
    }

    // Resolve the unit next, so a bad abbreviation fails the row before any product is written.
    const unitAbbreviation = cellText(values.unit);
    let unitId: string | null = null;
    if (unitAbbreviation) {
      const cacheKey = unitAbbreviation.toLowerCase();
      if (unitCache.has(cacheKey)) {
        unitId = unitCache.get(cacheKey) ?? null;
      } else {
        try {
          const resolved = await withPrismaTransaction((tx) =>
            resolveUnitIdByAbbreviation(tx, unitAbbreviation),
          );
          unitId = resolved.unitId;
          if (resolved.created) report.unitsCreated += 1;
          unitCache.set(cacheKey, unitId);
        } catch (err) {
          report.failed += 1;
          pushIssue(
            report.errors,
            {
              row: rowNumber,
              message: `Could not resolve unit "${unitAbbreviation}": ${
                err instanceof Error ? err.message : 'unknown error'
              }`,
            },
            report,
          );
          continue;
        }
      }
    }

    try {
      await createProduct({
        sku,
        barcode: cellText(values.barcode) || null,
        name,
        brandId,
        category: cellText(values.category) || undefined,
        subcategory: cellText(values.subcategory) || null,
        imageUrl: cellText(values.imageUrl) || null,
        unit: cellText(values.unit) || undefined,
        unitId,
        costPriceMinor: toMinor(costBdt),
        salePriceMinor: toMinor(saleBdt),
        taxRate: taxRaw === null ? 0 : Math.max(0, Math.min(100, Math.round(taxRaw))),
        stockQty,
        lowStockThreshold: lowStockRaw === null ? 5 : Math.max(0, Math.round(lowStockRaw)),
        active: cellBool(values.active, true),
      });
      existingSkus.add(sku);
      seenInFile.add(sku);
      report.created += 1;
    } catch (err) {
      report.failed += 1;
      pushIssue(
        report.errors,
        {
          row: rowNumber,
          message: err instanceof Error ? err.message : 'Could not create product.',
        },
        report,
      );
    }
  }

  return report;
}

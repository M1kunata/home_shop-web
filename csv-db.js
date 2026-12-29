'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, 'data');
const UTF8_BOM = '\uFEFF';

/**
 * Parse an RFC 4180 CSV string into an array of row objects using the first row as headers.
 */
function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        field = '';
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        field = '';
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c !== '')) rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  const objects = [];

  for (let i = 1; i < rows.length; i++) {
    const values = rows[i];
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = values[j] !== undefined ? values[j] : '';
    }
    objects.push(obj);
  }

  return objects;
}

/**
 * Escape a single CSV cell value according to RFC 4180.
 */
function escapeCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * Serialize an array of objects to a CSV string with UTF-8 BOM (Excel friendly for Thai).
 */
function stringifyCSV(headers, rows) {
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h])).join(','));
  }
  return UTF8_BOM + lines.join('\r\n') + '\r\n';
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getFilePath(name) {
  return path.join(DATA_DIR, `${name}.csv`);
}

function readTable(name, headers) {
  ensureDir();
  const filePath = getFilePath(name);
  if (!fs.existsSync(filePath)) {
    writeTable(name, headers, []);
    return [];
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return parseCSV(content);
}

function writeTable(name, headers, rows) {
  ensureDir();
  const filePath = getFilePath(name);
  const tmpPath = `${filePath}.tmp`;
  const csv = stringifyCSV(headers, rows);
  fs.writeFileSync(tmpPath, csv, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readRawCSV(name) {
  ensureDir();
  const filePath = getFilePath(name);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8');
}

const PRODUCT_HEADERS = ['id', 'sku', 'name', 'category', 'cost', 'price', 'stock', 'unit', 'updated_at'];
const TRANSACTION_HEADERS = [
  'id',
  'receipt_no',
  'created_at',
  'subtotal',
  'discount_type',
  'discount_value',
  'discount_amount',
  'total',
  'payment_method',
  'cash_received',
  'change_amount',
  'item_count',
  'note',
  'status',
];
const TRANSACTION_ITEM_HEADERS = [
  'id',
  'transaction_id',
  'receipt_no',
  'product_id',
  'sku',
  'name',
  'price',
  'qty',
  'line_total',
];

function seedIfEmpty() {
  ensureDir();
  readTable('products', PRODUCT_HEADERS);
  readTable('transactions', TRANSACTION_HEADERS);
  readTable('transaction_items', TRANSACTION_ITEM_HEADERS);
}

function getProducts() {
  return readTable('products', PRODUCT_HEADERS).map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category || 'ทั่วไป',
    cost: Number(p.cost) || 0,
    price: Number(p.price) || 0,
    stock: Number(p.stock) || 0,
    unit: p.unit || 'ชิ้น',
    updated_at: p.updated_at || '',
  }));
}

function saveProducts(products) {
  const rows = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category || 'ทั่วไป',
    cost: Number(p.cost) || 0,
    price: Number(p.price) || 0,
    stock: Number(p.stock) || 0,
    unit: p.unit || 'ชิ้น',
    updated_at: p.updated_at || new Date().toISOString(),
  }));
  writeTable('products', PRODUCT_HEADERS, rows);
}

function getTransactions() {
  return readTable('transactions', TRANSACTION_HEADERS).map((t) => ({
    id: t.id,
    receipt_no: t.receipt_no,
    created_at: t.created_at,
    subtotal: Number(t.subtotal) || 0,
    discount_type: t.discount_type || 'amount',
    discount_value: Number(t.discount_value) || 0,
    discount_amount: Number(t.discount_amount) || 0,
    total: Number(t.total) || 0,
    payment_method: t.payment_method || 'cash',
    cash_received: Number(t.cash_received) || 0,
    change_amount: Number(t.change_amount) || 0,
    item_count: Number(t.item_count) || 0,
    note: t.note || '',
    status: t.status || 'completed',
  }));
}

function saveTransactions(transactions) {
  writeTable('transactions', TRANSACTION_HEADERS, transactions);
}

function getTransactionItems() {
  return readTable('transaction_items', TRANSACTION_ITEM_HEADERS).map((i) => ({
    id: i.id,
    transaction_id: i.transaction_id,
    receipt_no: i.receipt_no,
    product_id: i.product_id,
    sku: i.sku,
    name: i.name,
    price: Number(i.price) || 0,
    qty: Number(i.qty) || 0,
    line_total: Number(i.line_total) || 0,
  }));
}

function saveTransactionItems(items) {
  writeTable('transaction_items', TRANSACTION_ITEM_HEADERS, items);
}

module.exports = {
  DATA_DIR,
  PRODUCT_HEADERS,
  TRANSACTION_HEADERS,
  TRANSACTION_ITEM_HEADERS,
  parseCSV,
  stringifyCSV,
  seedIfEmpty,
  readRawCSV,
  getProducts,
  saveProducts,
  getTransactions,
  saveTransactions,
  getTransactionItems,
  saveTransactionItems,
};

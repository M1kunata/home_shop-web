'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./csv-db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

db.seedIfEmpty();

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

async function readJSON(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  return JSON.parse(raw);
}

function nextProductId(products) {
  let max = 0;
  for (const p of products) {
    const match = /^P(\d+)$/.exec(p.id || '');
    if (match) max = Math.max(max, Number(match[1]));
  }
  return 'P' + String(max + 1).padStart(3, '0');
}

function generateReceiptNo(transactions) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prefix = `INV${y}${m}${d}-`;
  let maxSeq = 0;
  for (const t of transactions) {
    if (t.receipt_no && t.receipt_no.startsWith(prefix)) {
      const seq = Number(t.receipt_no.slice(prefix.length));
      if (!Number.isNaN(seq)) maxSeq = Math.max(maxSeq, seq);
    }
  }
  return prefix + String(maxSeq + 1).padStart(4, '0');
}

function roundMoney(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  relPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, relPath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method;

  try {
    // --- Products API ---
    if (pathname === '/api/products' && method === 'GET') {
      return sendJSON(res, 200, { products: db.getProducts() });
    }

    if (pathname === '/api/products' && method === 'POST') {
      const body = await readJSON(req);
      const name = String(body.name || '').trim();
      const price = Number(body.price);
      if (!name) return sendJSON(res, 400, { error: 'กรุณาระบุชื่อสินค้า' });
      if (Number.isNaN(price) || price < 0) return sendJSON(res, 400, { error: 'ราคาขายไม่ถูกต้อง' });

      const products = db.getProducts();
      const sku = String(body.sku || '').trim() || `SKU${Date.now().toString().slice(-6)}`;
      if (products.some((p) => p.sku && p.sku === sku)) {
        return sendJSON(res, 409, { error: `รหัสสินค้า "${sku}" มีอยู่แล้วในระบบ` });
      }

      const product = {
        id: nextProductId(products),
        sku,
        name,
        category: String(body.category || 'ทั่วไป').trim() || 'ทั่วไป',
        cost: roundMoney(Math.max(0, Number(body.cost) || 0)),
        price: roundMoney(price),
        stock: Math.max(0, Math.floor(Number(body.stock) || 0)),
        unit: String(body.unit || 'ชิ้น').trim() || 'ชิ้น',
        updated_at: new Date().toISOString(),
      };
      products.push(product);
      db.saveProducts(products);
      return sendJSON(res, 201, { product });
    }

    const productMatch = /^\/api\/products\/([^/]+)$/.exec(pathname);
    if (productMatch && method === 'PUT') {
      const id = decodeURIComponent(productMatch[1]);
      const body = await readJSON(req);
      const products = db.getProducts();
      const idx = products.findIndex((p) => p.id === id);
      if (idx === -1) return sendJSON(res, 404, { error: 'ไม่พบสินค้าที่ต้องการแก้ไข' });

      const existing = products[idx];
      const name = body.name !== undefined ? String(body.name).trim() : existing.name;
      const sku = body.sku !== undefined ? String(body.sku).trim() : existing.sku;
      const price = body.price !== undefined ? Number(body.price) : existing.price;

      if (!name) return sendJSON(res, 400, { error: 'กรุณาระบุชื่อสินค้า' });
      if (Number.isNaN(price) || price < 0) return sendJSON(res, 400, { error: 'ราคาขายไม่ถูกต้อง' });
      if (sku && products.some((p, i) => i !== idx && p.sku === sku)) {
        return sendJSON(res, 409, { error: `รหัสสินค้า "${sku}" ซ้ำกับสินค้าอื่น` });
      }

      const updated = {
        ...existing,
        sku: sku || existing.sku,
        name,
        category: body.category !== undefined ? (String(body.category).trim() || 'ทั่วไป') : existing.category,
        cost: body.cost !== undefined ? roundMoney(Math.max(0, Number(body.cost) || 0)) : existing.cost,
        price: roundMoney(price),
        stock: body.stock !== undefined ? Math.max(0, Math.floor(Number(body.stock) || 0)) : existing.stock,
        unit: body.unit !== undefined ? (String(body.unit).trim() || 'ชิ้น') : existing.unit,
        updated_at: new Date().toISOString(),
      };
      products[idx] = updated;
      db.saveProducts(products);
      return sendJSON(res, 200, { product: updated });
    }

    if (productMatch && method === 'DELETE') {
      const id = decodeURIComponent(productMatch[1]);
      const products = db.getProducts();
      const idx = products.findIndex((p) => p.id === id);
      if (idx === -1) return sendJSON(res, 404, { error: 'ไม่พบสินค้าที่ต้องการลบ' });
      const [removed] = products.splice(idx, 1);
      db.saveProducts(products);
      return sendJSON(res, 200, { deleted: removed });
    }

    // --- Import Products CSV ---
    if (pathname === '/api/products/import-csv' && method === 'POST') {
      const body = await readJSON(req);
      const csvText = String(body.csv || '');
      if (!csvText.trim()) return sendJSON(res, 400, { error: 'ไฟล์ CSV ว่างเปล่า' });

      const parsed = db.parseCSV(csvText);
      if (parsed.length === 0) {
        return sendJSON(res, 400, { error: 'ไม่พบข้อมูลสินค้าในไฟล์ CSV (ต้องมีหัวตารางอย่างน้อย name, price)' });
      }

      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const existing = mode === 'replace' ? [] : db.getProducts();
      const now = new Date().toISOString();
      let added = 0;
      let updated = 0;

      for (const row of parsed) {
        const name = String(row.name || '').trim();
        if (!name) continue;
        const price = roundMoney(Math.max(0, Number(row.price) || 0));
        const cost = roundMoney(Math.max(0, Number(row.cost) || 0));
        const stock = Math.max(0, Math.floor(Number(row.stock) || 0));
        const sku = String(row.sku || '').trim();
        const category = String(row.category || 'ทั่วไป').trim() || 'ทั่วไป';
        const unit = String(row.unit || 'ชิ้น').trim() || 'ชิ้น';

        const matchIdx = existing.findIndex(
          (p) => (row.id && p.id === row.id) || (sku && p.sku === sku)
        );
        if (matchIdx !== -1) {
          existing[matchIdx] = {
            ...existing[matchIdx],
            sku: sku || existing[matchIdx].sku,
            name,
            category,
            cost,
            price,
            stock,
            unit,
            updated_at: now,
          };
          updated++;
        } else {
          existing.push({
            id: row.id && !existing.some((p) => p.id === row.id) ? row.id : nextProductId(existing),
            sku: sku || `SKU${Date.now().toString().slice(-5)}${added}`,
            name,
            category,
            cost,
            price,
            stock,
            unit,
            updated_at: now,
          });
          added++;
        }
      }

      db.saveProducts(existing);
      return sendJSON(res, 200, { added, updated, total: existing.length, products: existing });
    }

    // --- Transactions / Checkout API ---
    if (pathname === '/api/transactions' && method === 'GET') {
      const transactions = db.getTransactions();
      const items = db.getTransactionItems();
      const byTx = new Map();
      for (const item of items) {
        if (!byTx.has(item.transaction_id)) byTx.set(item.transaction_id, []);
        byTx.get(item.transaction_id).push(item);
      }
      const enriched = transactions
        .map((t) => ({ ...t, items: byTx.get(t.id) || [] }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      return sendJSON(res, 200, { transactions: enriched });
    }

    if (pathname === '/api/checkout' && method === 'POST') {
      const body = await readJSON(req);
      const cartItems = Array.isArray(body.items) ? body.items : [];
      if (cartItems.length === 0) {
        return sendJSON(res, 400, { error: 'ไม่มีสินค้าในตะกร้า' });
      }

      const products = db.getProducts();
      const productMap = new Map(products.map((p) => [p.id, p]));

      const normalizedItems = [];
      let subtotal = 0;
      let totalQty = 0;

      for (const entry of cartItems) {
        const qty = Math.floor(Number(entry.qty));
        if (Number.isNaN(qty) || qty <= 0) {
          return sendJSON(res, 400, { error: 'จำนวนสินค้าต้องมากกว่า 0' });
        }
        const product = productMap.get(entry.product_id);
        if (!product) {
          return sendJSON(res, 404, { error: `ไม่พบสินค้ารหัส ${entry.product_id}` });
        }
        if (product.stock < qty) {
          return sendJSON(res, 400, {
            error: `สินค้า "${product.name}" มีสต็อกไม่เพียงพอ (คงเหลือ ${product.stock} ${product.unit})`,
          });
        }
        const lineTotal = roundMoney(product.price * qty);
        subtotal = roundMoney(subtotal + lineTotal);
        totalQty += qty;
        normalizedItems.push({ product, qty, lineTotal });
      }

      const discountType = body.discount_type === 'percent' ? 'percent' : 'amount';
      const discountValue = Math.max(0, Number(body.discount_value) || 0);
      let discountAmount = 0;
      if (discountType === 'percent') {
        discountAmount = roundMoney((subtotal * Math.min(100, discountValue)) / 100);
      } else {
        discountAmount = roundMoney(Math.min(subtotal, discountValue));
      }
      const total = roundMoney(Math.max(0, subtotal - discountAmount));

      const allowedMethods = ['cash', 'transfer', 'qr'];
      const paymentMethod = allowedMethods.includes(body.payment_method) ? body.payment_method : 'cash';
      let cashReceived = total;
      let changeAmount = 0;

      if (paymentMethod === 'cash') {
        cashReceived = roundMoney(Number(body.cash_received));
        if (Number.isNaN(cashReceived) || cashReceived < total) {
          return sendJSON(res, 400, { error: 'จำนวนเงินที่รับน้อยกว่ายอดสุทธิ' });
        }
        changeAmount = roundMoney(cashReceived - total);
      }

      const now = new Date().toISOString();
      const transactions = db.getTransactions();
      const txId = 'TX-' + crypto.randomUUID().slice(0, 8).toUpperCase();
      const receiptNo = generateReceiptNo(transactions);

      const tx = {
        id: txId,
        receipt_no: receiptNo,
        created_at: now,
        subtotal,
        discount_type: discountType,
        discount_value: discountValue,
        discount_amount: discountAmount,
        total,
        payment_method: paymentMethod,
        cash_received: cashReceived,
        change_amount: changeAmount,
        item_count: totalQty,
        note: String(body.note || '').trim(),
        status: 'completed',
      };

      const txItems = db.getTransactionItems();
      const newItems = normalizedItems.map(({ product, qty, lineTotal }, idx) => ({
        id: `${txId}-${idx + 1}`,
        transaction_id: txId,
        receipt_no: receiptNo,
        product_id: product.id,
        sku: product.sku,
        name: product.name,
        price: product.price,
        qty,
        line_total: lineTotal,
      }));

      // Deduct stock
      for (const { product, qty } of normalizedItems) {
        product.stock = Math.max(0, product.stock - qty);
        product.updated_at = now;
      }

      db.saveProducts(products);
      transactions.push(tx);
      db.saveTransactions(transactions);
      txItems.push(...newItems);
      db.saveTransactionItems(txItems);

      return sendJSON(res, 201, {
        transaction: { ...tx, items: newItems },
        products,
      });
    }

    const voidMatch = /^\/api\/transactions\/([^/]+)\/void$/.exec(pathname);
    if (voidMatch && method === 'POST') {
      const txId = decodeURIComponent(voidMatch[1]);
      const transactions = db.getTransactions();
      const tx = transactions.find((t) => t.id === txId);
      if (!tx) return sendJSON(res, 404, { error: 'ไม่พบบิลนี้' });
      if (tx.status === 'voided') return sendJSON(res, 400, { error: 'บิลนี้ถูกยกเลิกไปแล้ว' });

      tx.status = 'voided';
      db.saveTransactions(transactions);

      // Restore stock
      const items = db.getTransactionItems().filter((i) => i.transaction_id === txId);
      const products = db.getProducts();
      const now = new Date().toISOString();
      for (const item of items) {
        const product = products.find((p) => p.id === item.product_id);
        if (product) {
          product.stock += item.qty;
          product.updated_at = now;
        }
      }
      db.saveProducts(products);

      return sendJSON(res, 200, { transaction: { ...tx, items }, products });
    }

    // --- Export CSV Endpoints ---
    const exportMatch = /^\/api\/export\/(products|transactions|transaction_items)\.csv$/.exec(pathname);
    if (exportMatch && method === 'GET') {
      const table = exportMatch[1];
      const raw = db.readRawCSV(table);
      if (raw === null) return sendJSON(res, 404, { error: 'ไม่พบไฟล์ CSV' });
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${table}.csv"`,
        'Cache-Control': 'no-store',
      });
      res.end(raw);
      return;
    }

    if (pathname.startsWith('/api/')) {
      return sendJSON(res, 404, { error: 'API endpoint not found' });
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    console.error(err);
    return sendJSON(res, 500, { error: err.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' });
  }
});

const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  console.log(`Home Shop POS server running at http://localhost:${PORT} (listening on ${HOST})`);
  console.log(`CSV database directory: ${db.DATA_DIR}`);
});

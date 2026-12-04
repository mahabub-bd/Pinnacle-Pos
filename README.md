# Pinnacle POS

Standalone Retail Point of Sale (POS) application built with **Next.js (App Router)** and **PostgreSQL**, using the same double-entry **Chart of Accounts** engine as Pinnacle Mart (integer BDT poisha minor units, debit/credit normal balances, balanced journal enforcement).

## Setup

1. Create a PostgreSQL database (e.g. `pinnacle_pos`):
   ```sql
   CREATE DATABASE pinnacle_pos;
   ```
2. Copy `.env.example` to `.env` and fill in your PostgreSQL connection (`POS_DATABASE_URL` / `DATABASE_URL` or `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_SSL`).
3. Install dependencies and start the dev server on port `3002`:
   ```bash
   pnpm install
   pnpm dev
   ```

The database schema and default system Chart of Accounts + demo products are bootstrapped automatically on first request inside a PostgreSQL advisory-locked transaction.

## Features

- **POS Checkout Terminal (`/pos`)**: Barcode/SKU search, cart, line & order discounts, VAT, split tender (Cash / Card / Mobile Wallet / Bank), credit/due sales, change calculation, and 80mm thermal receipt printing.
- **Register Shifts & Z-Report (`/shifts`)**: Open/close counter shifts with opening float, tender breakdown, physical count variance posted to `5130 Cash Over / Short`, and printable Z-Report.
- **Sales & Returns (`/sales`)**: Receipt history, customer due collection (`1100 Accounts Receivable`), and full/partial item returns with automatic stock restock and COGS/contra-revenue reversal (`4080 Sales Returns`).
- **Inventory & Purchasing (`/products`, `/purchases`, `/customers`)**: Perpetual inventory (`1200 Merchandise Inventory` ↔ `5100 COGS`), stock adjustments (`5120`), supplier purchases & payables (`2000 Accounts Payable`), and customer AR directory.
- **Chart of Accounts & Financial Reports (`/accounts`, `/expenses`, `/reports`)**: Full COA management, per-account running journal ledgers, Funds Transfers, Opening Balances, Manual Journals, Trial Balance, Profit & Loss, Balance Sheet, and General Journal Audit Log.

## Docker

### Option A: App + Bundled PostgreSQL 16
```bash
docker compose up -d --build
```
The app will be available at `http://localhost:3002` (healthcheck at `/api/health`). Persistent volumes `pinnacle_pgdata` and `pinnacle_uploads` preserve database state and uploaded fallback images across rebuilds.

### Option B: App Only with External PostgreSQL (`.env.local`)
```bash
docker compose -f docker-compose.external-db.yml up -d --build
```
Reads `DATABASE_*` and optional `AWS_S3_*` settings directly from `.env.local`.

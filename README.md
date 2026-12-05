# Pinnacle POS

Standalone Retail Point of Sale (POS) application with a decoupled **Next.js (App Router)** frontend and **NestJS** REST API backend connected to a **remote PostgreSQL** database, using a double-entry **Chart of Accounts** engine (integer BDT poisha minor units, debit/credit normal balances, balanced journal enforcement).

## Project Structure

- `backend/` — Standalone **NestJS 11** API (`PORT=4000`, `/api/*`), Prisma 7, PostgreSQL (`pg`), RBAC cookie sessions, CORS, S3/local uploads, and its own `backend/Dockerfile`.
- `frontend/` — Standalone **Next.js 16** UI (`PORT=3002`), calling the backend directly via `NEXT_PUBLIC_API_URL`, and its own `frontend/Dockerfile`.
- `docker-compose.yml` — Runs `backend` and `frontend` against your **remote PostgreSQL** database (no local Postgres container).

## Local Development

1. Configure environment files:
   - Copy `backend/.env.example` to `backend/.env.local` and set your remote PostgreSQL credentials (`DATABASE_URL` or `DATABASE_HOST`/`PORT`/`NAME`/`USER`/`PASSWORD`/`SSL`) and `CORS_ORIGIN=http://localhost:3002`.
   - Copy `frontend/.env.example` to `frontend/.env.local` and set `NEXT_PUBLIC_API_URL=http://localhost:4000`.
2. Install dependencies for both services:
   ```bash
   pnpm run install:all
   ```
3. Run backend and frontend in separate terminals:
   ```bash
   pnpm run dev:backend   # http://localhost:4000/api
   pnpm run dev:frontend  # http://localhost:3002
   ```

The database schema and default Chart of Accounts, roles, admin user, and demo products bootstrap automatically on first backend request inside a PostgreSQL advisory-locked transaction.

## Docker (Remote PostgreSQL)

### Run both services with Docker Compose
1. Copy `.env.example` to `.env` and fill in your remote PostgreSQL settings, `NEXT_PUBLIC_API_URL`, `BACKEND_PUBLIC_URL`, and `CORS_ORIGIN`.
2. Build and start:
   ```bash
   docker compose up -d --build
   ```
- Frontend: `http://localhost:3002`
- Backend API: `http://localhost:4000/api` (healthcheck at `/api/health`)

### Build/Deploy Frontend & Backend Independently

- **Backend image** (`backend/Dockerfile`):
  ```bash
  docker build -t pinnacle-pos-backend ./backend
  docker run -p 4000:4000 --env-file ./backend/.env.local pinnacle-pos-backend
  ```
- **Frontend image** (`frontend/Dockerfile`):
  ```bash
  docker build \
    --build-arg NEXT_PUBLIC_API_URL=https://api.your-domain.com \
    -t pinnacle-pos-frontend ./frontend
  docker run -p 3002:3002 pinnacle-pos-frontend
  ```

> **Cross-domain HTTPS note:** When deploying frontend and backend on different domains (e.g. `pos.example.com` and `api.example.com`), set `CORS_ORIGIN=https://pos.example.com`, `COOKIE_SAME_SITE=none`, and `COOKIE_SECURE=true` on the backend.

## Features

- **POS Checkout Terminal (`/pos`)**: Barcode/SKU search, cart, line & order discounts, VAT, split tender (Cash / Card / Mobile Wallet / Bank), credit/due sales, change calculation, and 80mm thermal receipt printing.
- **Register Shifts & Z-Report (`/shifts`)**: Open/close counter shifts with opening float, tender breakdown, physical count variance posted to `5130 Cash Over / Short`, and printable Z-Report.
- **Sales & Returns (`/sales`)**: Receipt history, customer due collection (`1100 Accounts Receivable`), and full/partial item returns with automatic stock restock and COGS/contra-revenue reversal (`4080 Sales Returns`).
- **Inventory & Purchasing (`/products`, `/purchases`, `/customers`)**: Perpetual inventory (`1200 Merchandise Inventory` ↔ `5100 COGS`), stock adjustments (`5120`), supplier purchases & payables (`2000 Accounts Payable`), and customer AR directory.
- **Brands & Excel Bulk Import/Export (`/brands`, `/products`)**: Brand directory linked to the catalog, plus `.xlsx` export and import for both brands and products. Exported workbooks double as import templates (each carries a "Read Me" sheet); imports report per-row created/skipped/failed results, skip rows whose name or SKU already exists rather than overwriting, and auto-create brands named in a product workbook.
- **Chart of Accounts & Financial Reports (`/accounts`, `/expenses`, `/reports`)**: Full COA management, per-account running journal ledgers, Funds Transfers, Opening Balances, Manual Journals, Trial Balance, Profit & Loss, Balance Sheet, and General Journal Audit Log.

# NovaBank Full-Stack

[![Live Demo](https://img.shields.io/badge/Live%20Demo-NovaBank-2563eb?style=for-the-badge)](https://novabank-fullstack.amplify.app)

> **Live Application:** https://novabank-fullstack.amplify.app

# NovaBank — Full-Stack Cloud Banking Platform

A production-style full-stack banking application built with **FastAPI**, **PostgreSQL (AWS RDS)**, **React (Vite)**, **AWS EC2**, and **AWS Amplify**.

## Key Features

- **Role-Based Auth & Security**: Separate Customer and Admin portals powered by JWT authentication, hashed passwords (`app.security`), and OTP-verified email updates.
- **Deadlock-Safe Transfers & Statements**: Send transfers, deposit, withdraw, and export filtered CSV statements.
- **Saved Beneficiaries (Phase 4)**: Full CRUD for frequent recipients with one-click transfer auto-fill.
- **Self-Service Account Controls (Phase 5)**: Instant account **Freeze/Unfreeze** toggle and configurable **Daily Transfer Limits** ($100–$50,000) enforced at the API level.
- **Security Audit Logs (Phase 6 & 8)**: Tamper-evident `audit_logs` table tracking both customer and admin actions (status changes, limit updates, password changes, new account openings) inside the Management Portal.
- **Password Management (Phase 7)**: Self-service password change in Profile with current-password verification and audit logging.
- **Ledger Search & Filtering**: Real-time search by reference ID or note, transaction type filters, and instant CSV export.

## Architecture

- **Frontend**: React + Vite deployed via **AWS Amplify** (CI/CD auto-deploy from `main`).
- **Backend**: FastAPI running on **AWS EC2 (Ubuntu)** managed by `systemd`.
- **Database**: **PostgreSQL** on **AWS RDS** with custom migrations (`beneficiaries`, `audit_logs`, `daily_limit`).

## API Highlights

| Area | Endpoints |
|---|---|
| **Accounts** | `GET /me/accounts`, `PATCH /accounts/{id}/status`, `PATCH /accounts/{id}/limit` |
| **Transfers** | `POST /transfers`, `POST /accounts/{id}/deposit`, `POST /accounts/{id}/withdraw` |
| **Beneficiaries** | `GET /me/beneficiaries`, `POST /me/beneficiaries`, `DELETE /me/beneficiaries/{id}` |
| **Profile & Auth** | `GET/PUT /me/profile`, `POST /me/change-password`, `POST /me/email/request-otp` |
| **Admin** | `GET /admin/overview`, `GET /admin/customers`, `GET /admin/accounts`, `POST /admin/accounts`, `PATCH /admin/accounts/{id}/status`, `GET /admin/audit-logs` |

## Data Warehouse & Automated ETL Pipeline

NovaBank includes a zero-extra-cost analytical **Star Schema** (`dw` schema) inside the same PostgreSQL RDS instance (`banking_oltp`), populated by an idempotent Python ETL pipeline.

- **Schema (`backend/dw_schema.sql`):**
  - Dimensions: `dw.dim_date`, `dw.dim_branch`, `dw.dim_customer`, `dw.dim_account`
  - Fact Table: `dw.fact_transactions` (with calculated `signed_amount` for inflow/outflow analysis)
- **Pipeline (`backend/etl_pipeline.py`):**
  - Extracts from `public` OLTP tables (`branches`, `customers`, `accounts`, `transactions`)
  - Transforms/standardizes casing, handles nulls, maps surrogate keys, and generates date attributes
  - Loads idempotently using `ON CONFLICT ... DO UPDATE` upserts
- **Scheduling:**
  - Automated via EC2 `cron` to run daily at **12:00 AM IST (18:30 UTC)**
  - Logs to `~/novabank-etl.log`

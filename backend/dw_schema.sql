-- ==========================================
-- NovaBank Data Warehouse (Star Schema)
-- ==========================================

CREATE SCHEMA IF NOT EXISTS dw;

-- 1. Date Dimension
CREATE TABLE IF NOT EXISTS dw.dim_date (
    date_key     INTEGER PRIMARY KEY,       -- YYYYMMDD
    full_date    DATE NOT NULL UNIQUE,
    day_of_week  INTEGER NOT NULL,
    day_name     VARCHAR(15) NOT NULL,
    month_num    INTEGER NOT NULL,
    month_name   VARCHAR(15) NOT NULL,
    quarter_num  INTEGER NOT NULL,
    year_num     INTEGER NOT NULL,
    is_weekend   BOOLEAN NOT NULL
);

-- 2. Branch Dimension
CREATE TABLE IF NOT EXISTS dw.dim_branch (
    branch_key   SERIAL PRIMARY KEY,
    branch_id    INTEGER NOT NULL UNIQUE,
    branch_code  VARCHAR(20) NOT NULL,
    branch_name  VARCHAR(100) NOT NULL,
    city         VARCHAR(100),
    loaded_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Customer Dimension
CREATE TABLE IF NOT EXISTS dw.dim_customer (
    customer_key SERIAL PRIMARY KEY,
    customer_id  INTEGER NOT NULL UNIQUE,
    full_name    VARCHAR(120) NOT NULL,
    email        VARCHAR(150) NOT NULL,
    phone        VARCHAR(30),
    branch_name  VARCHAR(100),
    kyc_status   VARCHAR(20),
    created_at   TIMESTAMP,
    loaded_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Account Dimension
CREATE TABLE IF NOT EXISTS dw.dim_account (
    account_key    SERIAL PRIMARY KEY,
    account_id     INTEGER NOT NULL UNIQUE,
    account_number VARCHAR(32) NOT NULL,
    account_type   VARCHAR(30) NOT NULL,
    status         VARCHAR(20) NOT NULL,
    customer_key   INTEGER REFERENCES dw.dim_customer(customer_key),
    branch_key     INTEGER REFERENCES dw.dim_branch(branch_key),
    loaded_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Transactions Fact Table
CREATE TABLE IF NOT EXISTS dw.fact_transactions (
    txn_key        SERIAL PRIMARY KEY,
    transaction_id INTEGER NOT NULL UNIQUE,
    date_key       INTEGER REFERENCES dw.dim_date(date_key),
    account_key    INTEGER REFERENCES dw.dim_account(account_key),
    customer_key   INTEGER REFERENCES dw.dim_customer(customer_key),
    branch_key     INTEGER REFERENCES dw.dim_branch(branch_key),
    txn_type       VARCHAR(30) NOT NULL,
    amount         NUMERIC(14, 2) NOT NULL,
    signed_amount  NUMERIC(14, 2) NOT NULL, -- negative for debit/transfer_out
    txn_timestamp  TIMESTAMP NOT NULL,
    loaded_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

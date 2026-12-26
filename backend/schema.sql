-- ==========================================
-- NovaBank OLTP Database Schema (PostgreSQL)
-- ==========================================

-- 1. Branches
CREATE TABLE IF NOT EXISTS branches (
    branch_id   SERIAL PRIMARY KEY,
    branch_code VARCHAR(20) NOT NULL UNIQUE,
    branch_name VARCHAR(100) NOT NULL,
    city        VARCHAR(100),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Admin Users
CREATE TABLE IF NOT EXISTS admin_users (
    admin_id      SERIAL PRIMARY KEY,
    full_name     VARCHAR(120) NOT NULL,
    email         VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          VARCHAR(30) DEFAULT 'admin',
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Customers
CREATE TABLE IF NOT EXISTS customers (
    customer_id   SERIAL PRIMARY KEY,
    full_name     VARCHAR(120) NOT NULL,
    email         VARCHAR(150) NOT NULL UNIQUE,
    phone         VARCHAR(30),
    password_hash TEXT NOT NULL,
    role          VARCHAR(20) DEFAULT 'customer',
    branch_id     INTEGER REFERENCES branches(branch_id),
    address       TEXT,
    branch        VARCHAR(100) DEFAULT 'Guntur Main Branch',
    avatar_url    TEXT,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    kyc_status    VARCHAR(20) DEFAULT 'verified'
);

-- 4. Accounts
CREATE TABLE IF NOT EXISTS accounts (
    account_id     SERIAL PRIMARY KEY,
    customer_id    INTEGER NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    account_number VARCHAR(32) NOT NULL UNIQUE,
    account_type   VARCHAR(30) DEFAULT 'savings',
    balance        NUMERIC(14, 2) DEFAULT 0.00,
    status         VARCHAR(20) DEFAULT 'active',
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    branch_id      INTEGER REFERENCES branches(branch_id)
);

-- 5. Transactions
CREATE TABLE IF NOT EXISTS transactions (
    transaction_id SERIAL PRIMARY KEY,
    account_id     INTEGER NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    txn_type       VARCHAR(30) NOT NULL,
    amount         NUMERIC(14, 2) NOT NULL,
    reference_code VARCHAR(64),
    description    TEXT,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    reference_id   VARCHAR(64),
    txn_timestamp  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Customer Email History
CREATE TABLE IF NOT EXISTS customer_email_history (
    history_id   SERIAL PRIMARY KEY,
    customer_id  INTEGER NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    old_email    VARCHAR(150) NOT NULL,
    new_email    VARCHAR(150) NOT NULL,
    changed_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    phone VARCHAR(20) NOT NULL UNIQUE,
    upi_id VARCHAR(120) NOT NULL UNIQUE,
    bank_label VARCHAR(80) NOT NULL DEFAULT 'HDFC •••• 4821',
    avatar_color VARCHAR(16) NOT NULL DEFAULT '#1A73E8',
    pin_hash VARCHAR(120) NOT NULL,
    pin_failed_attempts INT NOT NULL DEFAULT 0,
    pin_locked_until TIMESTAMP WITH TIME ZONE,
    balance NUMERIC(14, 2) NOT NULL DEFAULT 10000.00,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_users_balance_non_negative CHECK (balance >= 0)
);

CREATE TABLE ledger_entries (
    id VARCHAR(36) PRIMARY KEY,
    tx_group_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id),
    entry_type VARCHAR(16) NOT NULL,
    category VARCHAR(32) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL,
    balance_after NUMERIC(14, 2) NOT NULL,
    counterparty_id VARCHAR(36),
    counterparty_name VARCHAR(120),
    note VARCHAR(255),
    reference_id VARCHAR(36),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_ledger_entry_type CHECK (entry_type IN ('DEBIT', 'CREDIT')),
    CONSTRAINT chk_ledger_category CHECK (category IN ('WALLET_INIT', 'P2P', 'SPLIT_PAY', 'SPLIT_REFUND', 'SPLIT_DELETE_REFUND')),
    CONSTRAINT chk_ledger_amount_positive CHECK (amount > 0),
    CONSTRAINT chk_ledger_balance_after_non_negative CHECK (balance_after >= 0)
);

CREATE INDEX idx_ledger_user_created ON ledger_entries(user_id, created_at DESC);
CREATE INDEX idx_ledger_tx_group ON ledger_entries(tx_group_id);
CREATE INDEX idx_ledger_reference ON ledger_entries(reference_id);

CREATE TABLE splits (
    id VARCHAR(36) PRIMARY KEY,
    creator_id VARCHAR(36) NOT NULL REFERENCES users(id),
    title VARCHAR(160) NOT NULL,
    note VARCHAR(255),
    split_type VARCHAR(16) NOT NULL DEFAULT 'EQUAL',
    include_creator BOOLEAN NOT NULL DEFAULT TRUE,
    total_amount NUMERIC(14, 2) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_split_type CHECK (split_type IN ('EQUAL', 'CUSTOM')),
    CONSTRAINT chk_split_status CHECK (status IN ('ACTIVE', 'SETTLED', 'DELETED')),
    CONSTRAINT chk_split_total_positive CHECK (total_amount > 0),
    CONSTRAINT chk_split_version_positive CHECK (version >= 1)
);

CREATE INDEX idx_splits_creator_created ON splits(creator_id, created_at DESC);

CREATE TABLE split_participants (
    id VARCHAR(36) PRIMARY KEY,
    split_id VARCHAR(36) NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id),
    is_creator BOOLEAN NOT NULL DEFAULT FALSE,
    share_amount NUMERIC(14, 2) NOT NULL,
    amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_split_participant UNIQUE (split_id, user_id),
    CONSTRAINT chk_participant_status CHECK (status IN ('PENDING', 'PARTIAL_PENDING', 'PAID', 'REFUNDED', 'CANCELLED')),
    CONSTRAINT chk_participant_share_non_negative CHECK (share_amount >= 0),
    CONSTRAINT chk_participant_paid_non_negative CHECK (amount_paid >= 0)
);

CREATE INDEX idx_split_participants_user_status ON split_participants(user_id, status);

CREATE TABLE split_revisions (
    id VARCHAR(36) PRIMARY KEY,
    split_id VARCHAR(36) NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
    version INT NOT NULL,
    previous_total NUMERIC(14, 2) NOT NULL,
    new_total NUMERIC(14, 2) NOT NULL,
    action VARCHAR(16) NOT NULL,
    summary VARCHAR(300),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_split_revision_version UNIQUE (split_id, version),
    CONSTRAINT chk_revision_action CHECK (action IN ('CREATE', 'INCREASE', 'REDUCE', 'DELETE'))
);

CREATE TABLE notifications (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    split_id VARCHAR(36) REFERENCES splits(id) ON DELETE CASCADE,
    type VARCHAR(32) NOT NULL DEFAULT 'INFO',
    title VARCHAR(160) NOT NULL,
    message VARCHAR(400) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_notifications_user_read_created ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE idempotency_keys (
    id VARCHAR(36) PRIMARY KEY,
    idempotency_key VARCHAR(120) NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint VARCHAR(160) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
    status_code INT,
    response_body TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_idempotency_user_endpoint_key UNIQUE (user_id, endpoint, idempotency_key),
    CONSTRAINT chk_idempotency_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED'))
);

CREATE INDEX idx_idempotency_expires ON idempotency_keys(expires_at);

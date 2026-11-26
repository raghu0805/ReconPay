CREATE TABLE transfer_trust (
    id VARCHAR(36) PRIMARY KEY,
    sender_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING_VERIFICATION',
    trial_tx_group_id VARCHAR(36),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_transfer_trust_pair UNIQUE (sender_id, recipient_id),
    CONSTRAINT chk_transfer_trust_status CHECK (status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED')),
    CONSTRAINT chk_transfer_trust_distinct CHECK (sender_id <> recipient_id)
);

CREATE INDEX idx_transfer_trust_recipient_status ON transfer_trust(recipient_id, status);

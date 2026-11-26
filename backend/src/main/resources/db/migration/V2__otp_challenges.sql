CREATE TABLE otp_challenges (
    id VARCHAR(36) PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    purpose VARCHAR(24) NOT NULL,
    otp_hash VARCHAR(120) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_otp_purpose CHECK (purpose IN ('LOGIN', 'REGISTER'))
);

CREATE INDEX idx_otp_phone_purpose_created ON otp_challenges(phone, purpose, created_at DESC);

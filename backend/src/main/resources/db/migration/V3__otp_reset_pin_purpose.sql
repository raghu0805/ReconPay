ALTER TABLE otp_challenges DROP CONSTRAINT chk_otp_purpose;
ALTER TABLE otp_challenges ADD CONSTRAINT chk_otp_purpose CHECK (purpose IN ('LOGIN', 'REGISTER', 'RESET_PIN'));

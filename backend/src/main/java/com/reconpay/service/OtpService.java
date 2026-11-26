package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.entity.OtpChallengeEntity;
import com.reconpay.domain.enums.OtpPurpose;
import com.reconpay.dto.ReconPayDtos.OtpRequestResponse;
import com.reconpay.repository.OtpChallengeRepository;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class OtpService {

    private static final Logger log = LoggerFactory.getLogger(OtpService.class);
    private static final int MAX_OTP_ATTEMPTS = 5;
    private static final long OTP_TTL_SECONDS = 300;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final OtpChallengeRepository repository;
    private final OtpAttemptService otpAttemptService;
    private final OtpMessageSender otpMessageSender;
    private final TransactionTemplate transactionTemplate;
    private final PasswordEncoder passwordEncoder;
    private final boolean demoEcho;

    public OtpService(
        OtpChallengeRepository repository,
        OtpAttemptService otpAttemptService,
        OtpMessageSender otpMessageSender,
        TransactionTemplate transactionTemplate,
        PasswordEncoder passwordEncoder,
        @Value("${reconpay.otp.demo-echo:false}") boolean demoEcho
    ) {
        this.repository = repository;
        this.otpAttemptService = otpAttemptService;
        this.otpMessageSender = otpMessageSender;
        this.transactionTemplate = transactionTemplate;
        this.passwordEncoder = passwordEncoder;
        this.demoEcho = demoEcho;
    }

    public OtpRequestResponse createChallenge(String phone, OtpPurpose purpose) {
        String code = String.valueOf(100000 + RANDOM.nextInt(900000));
        OtpChallengeEntity saved = transactionTemplate.execute(status -> {
            repository.invalidateOpenChallenges(phone, purpose);
            OtpChallengeEntity entity = new OtpChallengeEntity();
            entity.setPhone(phone);
            entity.setPurpose(purpose);
            entity.setOtpHash(passwordEncoder.encode(code));
            entity.setExpiresAt(Instant.now().plus(OTP_TTL_SECONDS, ChronoUnit.SECONDS));
            return repository.save(entity);
        });
        if (saved == null) {
            throw new IllegalStateException("Failed to persist OTP challenge");
        }

        try {
            otpMessageSender.sendOtp(phone, purpose, code, OTP_TTL_SECONDS);
        } catch (RuntimeException ex) {
            transactionTemplate.executeWithoutResult(status ->
                repository.findById(saved.getId()).ifPresent(challenge -> {
                    challenge.setConsumed(true);
                    repository.save(challenge);
                })
            );
            throw ex;
        }

        log.info(
            "Issued {} OTP challenge {} via {} for phone ending {}",
            purpose,
            saved.getId(),
            otpMessageSender.providerName(),
            phone.length() >= 4 ? phone.substring(phone.length() - 4) : phone
        );

        return new OtpRequestResponse(
            saved.getId(),
            phone,
            purpose,
            OTP_TTL_SECONDS,
            otpMessageSender.providerName(),
            demoEcho ? code : null
        );
    }

    @Transactional
    public void verifyAndConsume(String phone, OtpPurpose purpose, String rawOtp) {
        OtpChallengeEntity challenge = repository
            .findFirstByPhoneAndPurposeAndConsumedFalseOrderByCreatedAtDesc(phone, purpose)
            .orElseThrow(() -> new ApiException(
                HttpStatus.UNAUTHORIZED,
                "OTP_REQUIRED",
                "Please request a fresh 6-digit OTP first"
            ));

        if (challenge.getExpiresAt().isBefore(Instant.now())) {
            challenge.setConsumed(true);
            repository.save(challenge);
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "OTP_EXPIRED",
                "OTP has expired. Request a new 6-digit OTP."
            );
        }

        if (challenge.getAttempts() >= MAX_OTP_ATTEMPTS) {
            throw new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "OTP_ATTEMPTS_EXCEEDED",
                "Too many invalid OTP attempts. Request a new OTP."
            );
        }

        if (!passwordEncoder.matches(rawOtp.trim(), challenge.getOtpHash())) {
            otpAttemptService.recordFailedAttempt(challenge.getId());
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "INVALID_OTP",
                "Incorrect 6-digit OTP"
            );
        }

        challenge.setConsumed(true);
        repository.save(challenge);
    }
}

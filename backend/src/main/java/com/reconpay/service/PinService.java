package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.repository.UserRepository;
import java.time.Instant;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class PinService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final PinAttemptService pinAttemptService;

    public PinService(
        UserRepository userRepository,
        PasswordEncoder passwordEncoder,
        PinAttemptService pinAttemptService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.pinAttemptService = pinAttemptService;
    }

    public String hashPin(String rawPin) {
        return passwordEncoder.encode(rawPin);
    }

    /**
     * Must be invoked outside any outer transaction holding row locks on `users`,
     * because PinAttemptService updates attempt counters in an independent REQUIRES_NEW tx.
     */
    public void verifyPinByUserId(String userId, String rawPin) {
        UserEntity user = userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));
        verifyPinOrThrow(user, rawPin);
    }

    public void verifyPinOrThrow(UserEntity user, String rawPin) {
        Instant now = Instant.now();
        if (user.getPinLockedUntil() != null && user.getPinLockedUntil().isAfter(now)) {
            throw new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "PIN_LOCKED",
                "Too many incorrect PIN attempts. Try again shortly.",
                Map.of("lockedUntil", user.getPinLockedUntil().toString())
            );
        }

        if (!passwordEncoder.matches(rawPin, user.getPinHash())) {
            pinAttemptService.recordFailure(user.getId());
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "INVALID_PIN",
                "Incorrect 4-digit UPI PIN"
            );
        }

        if (user.getPinFailedAttempts() > 0 || user.getPinLockedUntil() != null) {
            pinAttemptService.clearFailures(user.getId());
        }
    }
}

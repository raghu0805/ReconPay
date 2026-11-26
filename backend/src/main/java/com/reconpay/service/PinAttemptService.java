package com.reconpay.service;

import com.reconpay.domain.entity.UserEntity;
import com.reconpay.repository.UserRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PinAttemptService {

    public static final int MAX_ATTEMPTS = 5;
    private static final int LOCK_MINUTES = 2;

    private final UserRepository userRepository;

    public PinAttemptService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(String userId) {
        UserEntity user = userRepository.findByIdForUpdate(userId).orElse(null);
        if (user == null) return;
        int next = user.getPinFailedAttempts() + 1;
        user.setPinFailedAttempts(next);
        if (next >= MAX_ATTEMPTS) {
            user.setPinLockedUntil(Instant.now().plus(LOCK_MINUTES, ChronoUnit.MINUTES));
            user.setPinFailedAttempts(0);
        }
        userRepository.save(user);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void clearFailures(String userId) {
        UserEntity user = userRepository.findByIdForUpdate(userId).orElse(null);
        if (user == null) return;
        if (user.getPinFailedAttempts() != 0 || user.getPinLockedUntil() != null) {
            user.setPinFailedAttempts(0);
            user.setPinLockedUntil(null);
            userRepository.save(user);
        }
    }
}

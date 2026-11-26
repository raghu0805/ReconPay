package com.reconpay.service;

import com.reconpay.repository.OtpChallengeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OtpAttemptService {

    private final OtpChallengeRepository repository;

    public OtpAttemptService(OtpChallengeRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailedAttempt(String challengeId) {
        repository.findById(challengeId).ifPresent(challenge -> {
            challenge.setAttempts(challenge.getAttempts() + 1);
            repository.save(challenge);
        });
    }
}

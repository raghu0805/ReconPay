package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.entity.IdempotencyKeyEntity;
import com.reconpay.domain.enums.IdempotencyStatus;
import com.reconpay.repository.IdempotencyKeyRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Optional;
import java.util.function.Supplier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@Service
public class IdempotencyService {

    private static final long RETENTION_DAYS = 7;

    private final IdempotencyKeyRepository repository;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate requiresNewTx;

    public IdempotencyService(
        IdempotencyKeyRepository repository,
        ObjectMapper objectMapper,
        PlatformTransactionManager txManager
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.requiresNewTx = new TransactionTemplate(txManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public <T> T execute(
        String userId,
        String endpoint,
        String idempotencyKey,
        Object payloadForHash,
        Class<T> responseType,
        Supplier<T> action
    ) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return action.get();
        }
        String trimmedKey = idempotencyKey.trim();
        if (trimmedKey.length() > 120) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_IDEMPOTENCY_KEY",
                "Idempotency-Key must be 120 characters or fewer"
            );
        }

        String requestHash = hashPayload(payloadForHash);
        ClaimOutcome claim = claimKey(userId, endpoint, trimmedKey, requestHash);
        if (claim.replayedBody() != null) {
            try {
                return objectMapper.readValue(claim.replayedBody(), responseType);
            } catch (Exception ex) {
                throw new IllegalStateException("Failed to deserialize cached idempotent response", ex);
            }
        }

        try {
            T result = action.get();
            completeKey(claim.recordId(), 200, objectMapper.writeValueAsString(result));
            return result;
        } catch (RuntimeException ex) {
            releaseFailedClaim(claim.recordId());
            throw ex;
        } catch (Exception ex) {
            releaseFailedClaim(claim.recordId());
            throw new IllegalStateException("Unexpected error during idempotent execution", ex);
        }
    }

    private ClaimOutcome claimKey(
        String userId,
        String endpoint,
        String key,
        String requestHash
    ) {
        try {
            String id = requiresNewTx.execute(status -> {
                Optional<IdempotencyKeyEntity> existing = repository
                    .findByUserIdAndEndpointAndIdempotencyKey(userId, endpoint, key);
                if (existing.isPresent()) {
                    return null;
                }
                IdempotencyKeyEntity entity = new IdempotencyKeyEntity();
                entity.setUserId(userId);
                entity.setEndpoint(endpoint);
                entity.setIdempotencyKey(key);
                entity.setRequestHash(requestHash);
                entity.setStatus(IdempotencyStatus.IN_PROGRESS);
                entity.setExpiresAt(Instant.now().plus(RETENTION_DAYS, ChronoUnit.DAYS));
                repository.saveAndFlush(entity);
                return entity.getId();
            });
            if (id != null) {
                return new ClaimOutcome(id, null);
            }
        } catch (DataIntegrityViolationException ignored) {
            // Concurrent request inserted first; inspect existing row below
        }

        IdempotencyKeyEntity existing = repository
            .findByUserIdAndEndpointAndIdempotencyKey(userId, endpoint, key)
            .orElseThrow(() -> new ApiException(
                HttpStatus.CONFLICT,
                "IDEMPOTENCY_CONFLICT",
                "Concurrent request in progress for this idempotency key"
            ));

        if (!existing.getRequestHash().equals(requestHash)) {
            throw new ApiException(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "IDEMPOTENCY_KEY_REUSED",
                "Idempotency-Key reused with a different request payload"
            );
        }

        if (existing.getStatus() == IdempotencyStatus.IN_PROGRESS) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "IDEMPOTENCY_IN_PROGRESS",
                "A matching request is already in progress"
            );
        }

        return new ClaimOutcome(existing.getId(), existing.getResponseBody());
    }

    private void completeKey(String recordId, int statusCode, String serializedBody) {
        requiresNewTx.executeWithoutResult(status -> {
            repository.findById(recordId).ifPresent(entity -> {
                entity.setStatus(IdempotencyStatus.COMPLETED);
                entity.setStatusCode(statusCode);
                entity.setResponseBody(serializedBody);
                repository.save(entity);
            });
        });
    }

    private void releaseFailedClaim(String recordId) {
        if (recordId == null) return;
        requiresNewTx.executeWithoutResult(status ->
            repository.findById(recordId).ifPresent(entity -> {
                if (entity.getStatus() == IdempotencyStatus.IN_PROGRESS) {
                    repository.delete(entity);
                }
            })
        );
    }

    private String hashPayload(Object payload) {
        try {
            byte[] jsonBytes = objectMapper.writeValueAsBytes(payload);
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(jsonBytes));
        } catch (Exception ex) {
            return Integer.toHexString(String.valueOf(payload).hashCode());
        }
    }

    private record ClaimOutcome(String recordId, String replayedBody) {}
}

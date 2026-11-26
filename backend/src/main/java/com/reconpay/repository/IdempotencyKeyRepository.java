package com.reconpay.repository;

import com.reconpay.domain.entity.IdempotencyKeyEntity;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKeyEntity, String> {

    Optional<IdempotencyKeyEntity> findByUserIdAndEndpointAndIdempotencyKey(
        String userId,
        String endpoint,
        String idempotencyKey
    );
}

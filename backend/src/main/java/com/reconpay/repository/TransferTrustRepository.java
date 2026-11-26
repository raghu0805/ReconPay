package com.reconpay.repository;

import com.reconpay.domain.entity.TransferTrustEntity;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransferTrustRepository extends JpaRepository<TransferTrustEntity, String> {

    Optional<TransferTrustEntity> findBySenderIdAndRecipientId(String senderId, String recipientId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from TransferTrustEntity t where t.sender.id = :senderId and t.recipient.id = :recipientId")
    Optional<TransferTrustEntity> findByPairForUpdate(
        @Param("senderId") String senderId,
        @Param("recipientId") String recipientId
    );

    @Query("""
        select t from TransferTrustEntity t
        join fetch t.sender s
        join fetch t.recipient r
        where r.id = :recipientId
        order by t.updatedAt desc
        """)
    List<TransferTrustEntity> findAllForRecipientWithUsers(@Param("recipientId") String recipientId);
}

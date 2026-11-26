package com.reconpay.repository;

import com.reconpay.domain.entity.OtpChallengeEntity;
import com.reconpay.domain.enums.OtpPurpose;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OtpChallengeRepository extends JpaRepository<OtpChallengeEntity, String> {

    Optional<OtpChallengeEntity> findFirstByPhoneAndPurposeAndConsumedFalseOrderByCreatedAtDesc(
        String phone,
        OtpPurpose purpose
    );

    @Modifying
    @Query("update OtpChallengeEntity o set o.consumed = true where o.phone = :phone and o.purpose = :purpose and o.consumed = false")
    int invalidateOpenChallenges(
        @Param("phone") String phone,
        @Param("purpose") OtpPurpose purpose
    );
}

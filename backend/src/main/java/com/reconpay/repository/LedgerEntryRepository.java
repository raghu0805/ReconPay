package com.reconpay.repository;

import com.reconpay.domain.entity.LedgerEntryEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LedgerEntryRepository extends JpaRepository<LedgerEntryEntity, String> {

    List<LedgerEntryEntity> findByUserIdOrderByCreatedAtDesc(String userId);
}

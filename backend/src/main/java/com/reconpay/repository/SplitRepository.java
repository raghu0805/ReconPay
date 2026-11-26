package com.reconpay.repository;

import com.reconpay.domain.entity.SplitEntity;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SplitRepository extends JpaRepository<SplitEntity, String> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from SplitEntity s where s.id = :id")
    Optional<SplitEntity> findByIdForUpdate(@Param("id") String id);

    @Query("select s from SplitEntity s join fetch s.creator where s.id = :id")
    Optional<SplitEntity> findByIdWithCreator(@Param("id") String id);

    @Query("""
        select distinct s from SplitEntity s
        join fetch s.creator
        where s.creator.id = :userId
           or exists (
               select 1 from SplitParticipantEntity p
               where p.split = s and p.user.id = :userId
           )
        order by s.updatedAt desc
        """)
    List<SplitEntity> findAllForUserOrderByUpdatedAtDesc(@Param("userId") String userId);
}

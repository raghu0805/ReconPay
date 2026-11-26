package com.reconpay.repository;

import com.reconpay.domain.entity.SplitParticipantEntity;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SplitParticipantRepository extends JpaRepository<SplitParticipantEntity, String> {

    @Query("""
        select p from SplitParticipantEntity p
        join fetch p.user u
        where p.split.id = :splitId
        order by p.isCreator desc, u.name asc
        """)
    List<SplitParticipantEntity> findBySplitIdWithUser(@Param("splitId") String splitId);

    @Query("""
        select p from SplitParticipantEntity p
        join fetch p.user u
        where p.split.id in :splitIds
        order by p.isCreator desc, u.name asc
        """)
    List<SplitParticipantEntity> findBySplitIdInWithUser(@Param("splitIds") Collection<String> splitIds);
}

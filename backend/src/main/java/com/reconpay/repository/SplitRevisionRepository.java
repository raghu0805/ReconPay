package com.reconpay.repository;

import com.reconpay.domain.entity.SplitRevisionEntity;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SplitRevisionRepository extends JpaRepository<SplitRevisionEntity, String> {

    List<SplitRevisionEntity> findBySplitIdOrderByVersionDesc(String splitId);

    List<SplitRevisionEntity> findBySplitIdInOrderByVersionDesc(Collection<String> splitIds);
}

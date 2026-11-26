package com.reconpay.repository;

import com.reconpay.domain.entity.UserEntity;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<UserEntity, String> {

    Optional<UserEntity> findByPhone(String phone);

    Optional<UserEntity> findByUpiIdIgnoreCase(String upiId);

    boolean existsByPhone(String phone);

    boolean existsByUpiIdIgnoreCase(String upiId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from UserEntity u where u.id = :id")
    Optional<UserEntity> findByIdForUpdate(@Param("id") String id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from UserEntity u where u.id in :ids order by u.id asc")
    List<UserEntity> findAllByIdsForUpdate(@Param("ids") Collection<String> ids);

    @Query("""
        select u from UserEntity u
        where u.id <> :excludeUserId
          and (:q is null or :q = ''
               or lower(u.name) like lower(concat('%', :q, '%'))
               or u.phone like concat('%', :q, '%')
               or lower(u.upiId) like lower(concat('%', :q, '%')))
        order by u.name asc
        """)
    List<UserEntity> searchContacts(
        @Param("excludeUserId") String excludeUserId,
        @Param("q") String query
    );

    List<UserEntity> findAllByOrderByCreatedAtAsc();
}

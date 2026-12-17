package com.patchflow.repository;

import com.patchflow.entity.Notification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

public interface NotificationRepository extends JpaRepository<Notification, String> {
    List<Notification> findByUserIdAndDismissedAtIsNullOrderByCreatedAtDesc(String userId);
    boolean existsByUserIdAndTypeAndMessageContainingAndCreatedAtAfter(String userId, String type, String messageKeyword, Instant since);

    @Transactional
    @Modifying
    @Query(value = "UPDATE change_req_Notification SET dismissedAt = CURRENT_TIMESTAMP " +
            "WHERE userId = :userId AND dismissedAt IS NULL", nativeQuery = true)
    void dismissAllByUserId(@Param("userId") String userId);
}

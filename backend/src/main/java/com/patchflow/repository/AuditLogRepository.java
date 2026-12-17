package com.patchflow.repository;

import com.patchflow.entity.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;

public interface AuditLogRepository extends JpaRepository<AuditLog, String>, JpaSpecificationExecutor<AuditLog> {
    Optional<AuditLog> findTopByTargetUserIdAndFieldChangedOrderByChangedAtDesc(String targetUserId, String fieldChanged);
}

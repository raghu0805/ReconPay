package com.reconpay.controller;

import com.reconpay.common.ApiEnvelope;
import com.reconpay.dto.ReconPayDtos.NotificationResponse;
import com.reconpay.security.AuthenticatedUser;
import com.reconpay.service.NotificationService;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<ApiEnvelope<List<NotificationResponse>>> list(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Notifications fetched", notificationService.listForUser(user.id()))
        );
    }

    @PatchMapping("/{notificationId}/read")
    public ResponseEntity<ApiEnvelope<NotificationResponse>> markRead(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String notificationId
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Notification marked read", notificationService.markRead(user.id(), notificationId))
        );
    }

    @PostMapping("/read-all")
    public ResponseEntity<ApiEnvelope<Map<String, Integer>>> markAllRead(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        int updated = notificationService.markAllRead(user.id());
        return ResponseEntity.ok(
            ApiEnvelope.ok("Notifications marked read", Map.of("updated", updated))
        );
    }
}

package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.entity.NotificationEntity;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.dto.ReconPayDtos.NotificationResponse;
import com.reconpay.repository.NotificationRepository;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {

    private final NotificationRepository repository;
    private final RealtimeBroadcastService broadcastService;

    public NotificationService(
        NotificationRepository repository,
        RealtimeBroadcastService broadcastService
    ) {
        this.repository = repository;
        this.broadcastService = broadcastService;
    }

    @Transactional
    public NotificationResponse notifyAndBroadcast(
        UserEntity user,
        String splitId,
        String type,
        String title,
        String message
    ) {
        NotificationEntity n = new NotificationEntity();
        n.setUser(user);
        n.setSplitId(splitId);
        n.setType(type);
        n.setTitle(title);
        n.setMessage(message);
        NotificationResponse response = toResponse(repository.save(n));
        broadcastService.emitAfterCommit(user.getId(), "notification:created", response);
        return response;
    }

    @Transactional(readOnly = true)
    public List<NotificationResponse> listForUser(String userId) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId).stream()
            .map(this::toResponse)
            .toList();
    }

    @Transactional
    public NotificationResponse markRead(String userId, String notificationId) {
        NotificationEntity notif = repository.findById(notificationId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Notification not found"));
        if (!notif.getUser().getId().equals(userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Cannot modify another user's notification");
        }
        notif.setRead(true);
        return toResponse(repository.save(notif));
    }

    @Transactional
    public int markAllRead(String userId) {
        return repository.markAllReadByUserId(userId);
    }

    private NotificationResponse toResponse(NotificationEntity n) {
        return new NotificationResponse(
            n.getId(),
            n.getUser().getId(),
            n.getSplitId(),
            n.getType(),
            n.getTitle(),
            n.getMessage(),
            n.isRead(),
            n.getCreatedAt()
        );
    }
}

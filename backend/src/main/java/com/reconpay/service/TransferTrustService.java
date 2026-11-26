package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.entity.TransferTrustEntity;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.TransferTrustStatus;
import com.reconpay.dto.ReconPayDtos.TrustStatusResponse;
import com.reconpay.dto.ReconPayDtos.VerificationRequestResponse;
import com.reconpay.repository.TransferTrustRepository;
import com.reconpay.repository.UserRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TransferTrustService {

    private final TransferTrustRepository trustRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final RealtimeBroadcastService broadcastService;

    public TransferTrustService(
        TransferTrustRepository trustRepository,
        UserRepository userRepository,
        NotificationService notificationService,
        RealtimeBroadcastService broadcastService
    ) {
        this.trustRepository = trustRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.broadcastService = broadcastService;
    }

    public UserEntity resolveRecipient(String senderId, String recipientIdentifier) {
        String identifier = recipientIdentifier == null ? "" : recipientIdentifier.trim();
        if (identifier.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "RECIPIENT_REQUIRED", "Recipient phone or UPI ID is required");
        }
        UserEntity recipient = (identifier.contains("@")
            ? userRepository.findByUpiIdIgnoreCase(identifier)
            : userRepository.findByPhone(identifier))
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "RECIPIENT_NOT_FOUND",
                "No ReconPay user found for " + identifier
            ));

        if (recipient.getId().equals(senderId)) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "SELF_TRANSFER_NOT_ALLOWED",
                "Cannot send money to your own wallet"
            );
        }
        return recipient;
    }

    @Transactional(readOnly = true)
    public TrustStatusResponse getTrustStatus(String senderId, String recipientIdentifier) {
        UserEntity recipient = resolveRecipient(senderId, recipientIdentifier);
        TransferTrustEntity trust = trustRepository
            .findBySenderIdAndRecipientId(senderId, recipient.getId())
            .orElse(null);

        String statusLabel = trust == null ? "NONE" : trust.getStatus().name();
        BigDecimal maxManualAmount;
        if (trust == null) {
            maxManualAmount = new BigDecimal("1.00");
        } else if (trust.getStatus() == TransferTrustStatus.VERIFIED) {
            maxManualAmount = null;
        } else {
            maxManualAmount = new BigDecimal("0.00");
        }

        return new TrustStatusResponse(
            recipient.getId(),
            recipient.getName(),
            recipient.getUpiId(),
            recipient.getPhone(),
            statusLabel,
            maxManualAmount,
            true
        );
    }

    @Transactional(readOnly = true)
    public List<VerificationRequestResponse> listIncomingRequests(String recipientId) {
        return trustRepository.findAllForRecipientWithUsers(recipientId).stream()
            .map(this::toResponse)
            .toList();
    }

    @Transactional
    public VerificationRequestResponse verifySender(String recipientId, String senderId) {
        TransferTrustEntity trust = trustRepository.findByPairForUpdate(senderId, recipientId)
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "TRUST_REQUEST_NOT_FOUND",
                "No ₹1.00 trial payment found from this sender yet"
            ));

        trust.setStatus(TransferTrustStatus.VERIFIED);
        trust.setVerifiedAt(Instant.now());
        TransferTrustEntity saved = trustRepository.save(trust);

        UserEntity sender = saved.getSender();
        UserEntity recipient = saved.getRecipient();
        notificationService.notifyAndBroadcast(
            sender,
            null,
            "SENDER_VERIFIED",
            "Sender verified!",
            String.format(
                "%s verified you as authentic. You can now send full amounts to %s.",
                recipient.getName(),
                recipient.getName()
            )
        );
        emitTrustUpdate(sender.getId(), recipient.getId(), TransferTrustStatus.VERIFIED.name());
        return toResponse(saved);
    }

    @Transactional
    public VerificationRequestResponse rejectSender(String recipientId, String senderId) {
        TransferTrustEntity trust = trustRepository.findByPairForUpdate(senderId, recipientId)
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "TRUST_REQUEST_NOT_FOUND",
                "No ₹1.00 trial payment found from this sender yet"
            ));

        trust.setStatus(TransferTrustStatus.REJECTED);
        trust.setVerifiedAt(null);
        TransferTrustEntity saved = trustRepository.save(trust);

        UserEntity sender = saved.getSender();
        UserEntity recipient = saved.getRecipient();
        notificationService.notifyAndBroadcast(
            sender,
            null,
            "SENDER_REJECTED",
            "Verification declined",
            String.format(
                "%s declined higher manual transfers from you.",
                recipient.getName()
            )
        );
        emitTrustUpdate(sender.getId(), recipient.getId(), TransferTrustStatus.REJECTED.name());
        return toResponse(saved);
    }

    public void emitTrustUpdate(String senderId, String recipientId, String status) {
        Map<String, Object> payload = Map.of(
            "senderId", senderId,
            "recipientId", recipientId,
            "status", status
        );
        broadcastService.emitAfterCommit(senderId, "trust:updated", payload);
        broadcastService.emitAfterCommit(recipientId, "trust:updated", payload);
    }

    private VerificationRequestResponse toResponse(TransferTrustEntity t) {
        return new VerificationRequestResponse(
            t.getId(),
            t.getSender().getId(),
            t.getSender().getName(),
            t.getSender().getPhone(),
            t.getSender().getUpiId(),
            t.getSender().getAvatarColor(),
            t.getStatus(),
            t.getTrialTxGroupId(),
            t.getCreatedAt(),
            t.getVerifiedAt()
        );
    }
}

package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.common.MoneyUtils;
import com.reconpay.domain.entity.TransferTrustEntity;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.LedgerCategory;
import com.reconpay.domain.enums.PaymentMethod;
import com.reconpay.domain.enums.TransferTrustStatus;
import com.reconpay.dto.ReconPayDtos.P2pTransferRequest;
import com.reconpay.dto.ReconPayDtos.P2pTransferResponse;
import com.reconpay.repository.TransferTrustRepository;
import com.reconpay.repository.UserRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class P2pTransferService {

    private static final BigDecimal FIRST_TIME_TRIAL_MAX = new BigDecimal("1.00");

    private final UserRepository userRepository;
    private final PinService pinService;
    private final LedgerService ledgerService;
    private final NotificationService notificationService;
    private final TransferTrustRepository transferTrustRepository;
    private final TransferTrustService transferTrustService;
    private final IdempotencyService idempotencyService;
    private final TransactionTemplate transactionTemplate;

    public P2pTransferService(
        UserRepository userRepository,
        PinService pinService,
        LedgerService ledgerService,
        NotificationService notificationService,
        TransferTrustRepository transferTrustRepository,
        TransferTrustService transferTrustService,
        IdempotencyService idempotencyService,
        PlatformTransactionManager txManager
    ) {
        this.userRepository = userRepository;
        this.pinService = pinService;
        this.ledgerService = ledgerService;
        this.notificationService = notificationService;
        this.transferTrustRepository = transferTrustRepository;
        this.transferTrustService = transferTrustService;
        this.idempotencyService = idempotencyService;
        this.transactionTemplate = new TransactionTemplate(txManager);
    }

    public P2pTransferResponse sendMoney(
        String senderId,
        P2pTransferRequest req,
        String idempotencyKey
    ) {
        PaymentMethod method = req.effectivePaymentMethod();
        Map<String, Object> hashPayload = Map.of(
            "recipientIdentifier", req.recipientIdentifier().trim().toLowerCase(),
            "amount", MoneyUtils.scale(req.amount()),
            "note", req.note() == null ? "" : req.note().trim(),
            "paymentMethod", method.name()
        );

        return idempotencyService.execute(
            senderId,
            "POST:/api/v1/transfers/p2p",
            idempotencyKey,
            hashPayload,
            P2pTransferResponse.class,
            () -> {
                pinService.verifyPinByUserId(senderId, req.pin());
                return transactionTemplate.execute(status -> executeTransfer(senderId, req));
            }
        );
    }

    private P2pTransferResponse executeTransfer(String senderId, P2pTransferRequest req) {
        UserEntity recipientLookup = transferTrustService.resolveRecipient(senderId, req.recipientIdentifier());
        PaymentMethod method = req.effectivePaymentMethod();

        // Deterministic lock ordering by userId prevents deadlocks across concurrent P2P transfers
        List<UserEntity> locked = userRepository.findAllByIdsForUpdate(
            List.of(senderId, recipientLookup.getId())
        );
        UserEntity sender = locked.stream()
            .filter(u -> u.getId().equals(senderId))
            .findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "Sender not found"));
        UserEntity recipient = locked.stream()
            .filter(u -> u.getId().equals(recipientLookup.getId()))
            .findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "RECIPIENT_NOT_FOUND", "Recipient not found"));

        BigDecimal amount = MoneyUtils.scale(req.amount());
        TransferTrustEntity trust = transferTrustRepository
            .findByPairForUpdate(sender.getId(), recipient.getId())
            .orElse(null);

        boolean createdTrialTrust = false;
        if (method == PaymentMethod.MANUAL) {
            if (trust == null) {
                if (amount.compareTo(FIRST_TIME_TRIAL_MAX) > 0) {
                    throw new ApiException(
                        HttpStatus.CONFLICT,
                        "FIRST_TIME_TRUST_LIMIT",
                        String.format(
                            "First payment to %s is limited to ₹1.00. Send ₹1.00 first and wait for %s to verify you as authentic, or use Scan & Pay.",
                            recipient.getName(),
                            recipient.getName()
                        )
                    );
                }
                createdTrialTrust = true;
            } else if (trust.getStatus() == TransferTrustStatus.PENDING_VERIFICATION) {
                throw new ApiException(
                    HttpStatus.CONFLICT,
                    "RECEIVER_VERIFICATION_PENDING",
                    String.format(
                        "Your ₹1.00 trial transfer was sent. Wait for %s to verify you as authentic before sending again, or use Scan & Pay.",
                        recipient.getName()
                    )
                );
            } else if (trust.getStatus() == TransferTrustStatus.REJECTED) {
                throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "SENDER_NOT_VERIFIED",
                    String.format(
                        "%s declined verification for manual transfers. Use Scan & Pay instead.",
                        recipient.getName()
                    )
                );
            }
        }

        String txGroupId = UUID.randomUUID().toString();
        String note;
        if (req.note() != null && !req.note().isBlank()) {
            note = method == PaymentMethod.SCAN_PAY
                ? "QR • " + req.note().trim()
                : req.note().trim();
        } else if (createdTrialTrust) {
            note = "First-time ₹1 verification transfer";
        } else {
            note = method == PaymentMethod.SCAN_PAY ? "Scan & Pay QR transfer" : "P2P transfer";
        }

        ledgerService.applyDebit(
            sender,
            amount,
            LedgerCategory.P2P,
            txGroupId,
            recipient.getId(),
            recipient.getName(),
            note,
            null
        );
        ledgerService.applyCredit(
            recipient,
            amount,
            LedgerCategory.P2P,
            txGroupId,
            sender.getId(),
            sender.getName(),
            note,
            null
        );

        String resultingTrustStatus;
        if (createdTrialTrust) {
            TransferTrustEntity nextTrust = new TransferTrustEntity();
            nextTrust.setSender(sender);
            nextTrust.setRecipient(recipient);
            nextTrust.setStatus(TransferTrustStatus.PENDING_VERIFICATION);
            nextTrust.setTrialTxGroupId(txGroupId);
            transferTrustRepository.save(nextTrust);

            notificationService.notifyAndBroadcast(
                recipient,
                null,
                "FIRST_PAY_VERIFY_REQ",
                "Verify first-time sender",
                String.format(
                    "%s sent ₹1.00 for verification. Approve %s in ReconPay to allow larger amounts.",
                    sender.getName(),
                    sender.getName()
                )
            );
            transferTrustService.emitTrustUpdate(
                sender.getId(),
                recipient.getId(),
                TransferTrustStatus.PENDING_VERIFICATION.name()
            );
            resultingTrustStatus = TransferTrustStatus.PENDING_VERIFICATION.name();
        } else {
            String notifTitle = method == PaymentMethod.SCAN_PAY ? "QR payment received" : "Money received";
            String notifMessage = (req.note() != null && !req.note().isBlank())
                ? String.format("%s sent you ₹%s • %s", sender.getName(), amount.toPlainString(), req.note().trim())
                : String.format("%s sent you ₹%s", sender.getName(), amount.toPlainString());
            notificationService.notifyAndBroadcast(
                recipient,
                null,
                "P2P_RECEIVED",
                notifTitle,
                notifMessage
            );
            resultingTrustStatus = trust != null ? trust.getStatus().name() : "NONE";
        }

        return new P2pTransferResponse(
            txGroupId,
            MoneyUtils.scale(sender.getBalance()),
            recipient.getName(),
            amount,
            resultingTrustStatus,
            method
        );
    }
}

package com.reconpay.controller;

import com.reconpay.common.ApiEnvelope;
import com.reconpay.dto.ReconPayDtos.P2pTransferRequest;
import com.reconpay.dto.ReconPayDtos.P2pTransferResponse;
import com.reconpay.dto.ReconPayDtos.TrustStatusResponse;
import com.reconpay.dto.ReconPayDtos.VerificationRequestResponse;
import com.reconpay.security.AuthenticatedUser;
import com.reconpay.service.P2pTransferService;
import com.reconpay.service.TransferTrustService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/transfers")
public class TransferController {

    private final P2pTransferService p2pTransferService;
    private final TransferTrustService transferTrustService;

    public TransferController(
        P2pTransferService p2pTransferService,
        TransferTrustService transferTrustService
    ) {
        this.p2pTransferService = p2pTransferService;
        this.transferTrustService = transferTrustService;
    }

    @PostMapping("/p2p")
    public ResponseEntity<ApiEnvelope<P2pTransferResponse>> p2pTransfer(
        @AuthenticationPrincipal AuthenticatedUser user,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody P2pTransferRequest req
    ) {
        P2pTransferResponse data = p2pTransferService.sendMoney(user.id(), req, idempotencyKey);
        return ResponseEntity.ok(ApiEnvelope.ok("Transfer successful", data));
    }

    @GetMapping("/trust/status")
    public ResponseEntity<ApiEnvelope<TrustStatusResponse>> trustStatus(
        @AuthenticationPrincipal AuthenticatedUser user,
        @RequestParam String recipientIdentifier
    ) {
        TrustStatusResponse data = transferTrustService.getTrustStatus(user.id(), recipientIdentifier);
        return ResponseEntity.ok(ApiEnvelope.ok("Transfer trust status fetched", data));
    }

    @GetMapping("/trust/requests")
    public ResponseEntity<ApiEnvelope<List<VerificationRequestResponse>>> listVerificationRequests(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Verification requests fetched", transferTrustService.listIncomingRequests(user.id()))
        );
    }

    @PostMapping("/trust/{senderId}/verify")
    public ResponseEntity<ApiEnvelope<VerificationRequestResponse>> verifySender(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String senderId
    ) {
        VerificationRequestResponse data = transferTrustService.verifySender(user.id(), senderId);
        return ResponseEntity.ok(ApiEnvelope.ok("Sender verified as authentic", data));
    }

    @PostMapping("/trust/{senderId}/reject")
    public ResponseEntity<ApiEnvelope<VerificationRequestResponse>> rejectSender(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String senderId
    ) {
        VerificationRequestResponse data = transferTrustService.rejectSender(user.id(), senderId);
        return ResponseEntity.ok(ApiEnvelope.ok("Sender verification declined", data));
    }
}

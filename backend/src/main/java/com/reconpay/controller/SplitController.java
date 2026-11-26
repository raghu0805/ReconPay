package com.reconpay.controller;

import com.reconpay.common.ApiEnvelope;
import com.reconpay.dto.ReconPayDtos.CreateSplitRequest;
import com.reconpay.dto.ReconPayDtos.IncreaseSplitRequest;
import com.reconpay.dto.ReconPayDtos.PinRequest;
import com.reconpay.dto.ReconPayDtos.ReducePreviewRequest;
import com.reconpay.dto.ReconPayDtos.ReduceSplitRequest;
import com.reconpay.dto.ReconPayDtos.SolvencyPreviewResponse;
import com.reconpay.dto.ReconPayDtos.SplitDetailResponse;
import com.reconpay.security.AuthenticatedUser;
import com.reconpay.service.SplitReconciliationService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/splits")
public class SplitController {

    private final SplitReconciliationService splitService;

    public SplitController(SplitReconciliationService splitService) {
        this.splitService = splitService;
    }

    @GetMapping
    public ResponseEntity<ApiEnvelope<List<SplitDetailResponse>>> listSplits(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("Splits fetched", splitService.listForUser(user.id())));
    }

    @GetMapping("/{splitId}")
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> getSplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("Split fetched", splitService.getSplit(user.id(), splitId)));
    }

    @PostMapping
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> createSplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody CreateSplitRequest req
    ) {
        SplitDetailResponse created = splitService.createSplit(user.id(), req, idempotencyKey);
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .body(ApiEnvelope.ok("Split created", created));
    }

    @PostMapping("/{splitId}/pay")
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> paySplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody PinRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Split share paid", splitService.paySplit(user.id(), splitId, req, idempotencyKey))
        );
    }

    @PostMapping("/{splitId}/increase")
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> increaseSplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody IncreaseSplitRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Split increased (consent-first)", splitService.increaseSplit(user.id(), splitId, req, idempotencyKey))
        );
    }

    @PostMapping("/{splitId}/reduce/preview")
    public ResponseEntity<ApiEnvelope<SolvencyPreviewResponse>> previewReduce(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId,
        @Valid @RequestBody ReducePreviewRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Solvency preview calculated", splitService.previewReduceSplit(user.id(), splitId, req))
        );
    }

    @PostMapping("/{splitId}/reduce")
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> reduceSplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody ReduceSplitRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Split reduced & refunds processed", splitService.reduceSplit(user.id(), splitId, req, idempotencyKey))
        );
    }

    @GetMapping("/{splitId}/delete-preview")
    public ResponseEntity<ApiEnvelope<SolvencyPreviewResponse>> previewDelete(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Delete solvency preview calculated", splitService.previewDeleteSplit(user.id(), splitId))
        );
    }

    @PostMapping("/{splitId}/delete")
    public ResponseEntity<ApiEnvelope<SplitDetailResponse>> deleteSplit(
        @AuthenticationPrincipal AuthenticatedUser user,
        @PathVariable String splitId,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody PinRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Split deleted & paid shares refunded", splitService.deleteSplit(user.id(), splitId, req, idempotencyKey))
        );
    }
}

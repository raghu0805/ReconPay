package com.reconpay.controller;

import com.reconpay.common.ApiEnvelope;
import com.reconpay.dto.ReconPayDtos.BalanceResponse;
import com.reconpay.dto.ReconPayDtos.ContactResponse;
import com.reconpay.dto.ReconPayDtos.LedgerEntryResponse;
import com.reconpay.dto.ReconPayDtos.PinRequest;
import com.reconpay.dto.ReconPayDtos.UserProfileResponse;
import com.reconpay.security.AuthenticatedUser;
import com.reconpay.service.AuthService;
import com.reconpay.service.LedgerService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class WalletController {

    private final AuthService authService;
    private final LedgerService ledgerService;

    public WalletController(AuthService authService, LedgerService ledgerService) {
        this.authService = authService;
        this.ledgerService = ledgerService;
    }

    @GetMapping("/wallet/me")
    public ResponseEntity<ApiEnvelope<UserProfileResponse>> me(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("Profile fetched", authService.getProfile(user.id())));
    }

    @PostMapping("/wallet/balance-check")
    public ResponseEntity<ApiEnvelope<BalanceResponse>> checkBalance(
        @AuthenticationPrincipal AuthenticatedUser user,
        @Valid @RequestBody PinRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Balance verified", authService.checkBalance(user.id(), req.pin()))
        );
    }

    @GetMapping("/wallet/ledger")
    public ResponseEntity<ApiEnvelope<List<LedgerEntryResponse>>> ledger(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("Ledger fetched", ledgerService.listForUser(user.id())));
    }

    @GetMapping("/users/contacts")
    public ResponseEntity<ApiEnvelope<List<ContactResponse>>> contacts(
        @AuthenticationPrincipal AuthenticatedUser user,
        @RequestParam(value = "q", required = false) String query
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Contacts fetched", authService.searchContacts(user.id(), query))
        );
    }
}

package com.reconpay.controller;

import com.reconpay.common.ApiEnvelope;
import com.reconpay.dto.ReconPayDtos.AuthResponse;
import com.reconpay.dto.ReconPayDtos.DemoLoginRequest;
import com.reconpay.dto.ReconPayDtos.DemoUserResponse;
import com.reconpay.dto.ReconPayDtos.OtpLoginRequest;
import com.reconpay.dto.ReconPayDtos.OtpRequestPayload;
import com.reconpay.dto.ReconPayDtos.OtpRequestResponse;
import com.reconpay.dto.ReconPayDtos.OtpSetupTokenResponse;
import com.reconpay.dto.ReconPayDtos.RegisterRequest;
import com.reconpay.dto.ReconPayDtos.ResetPinRequest;
import com.reconpay.dto.ReconPayDtos.VerifyRegisterOtpRequest;
import com.reconpay.dto.ReconPayDtos.VerifyResetOtpRequest;
import com.reconpay.service.AuthService;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/demo-users")
    public ResponseEntity<ApiEnvelope<List<DemoUserResponse>>> demoUsers() {
        return ResponseEntity.ok(ApiEnvelope.ok("Demo users loaded", authService.listDemoUsers()));
    }

    @PostMapping("/otp/request")
    public ResponseEntity<ApiEnvelope<OtpRequestResponse>> requestOtp(
        @Valid @RequestBody OtpRequestPayload req
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("6-digit OTP sent", authService.requestOtp(req)));
    }

    @PostMapping("/register/verify-otp")
    public ResponseEntity<ApiEnvelope<OtpSetupTokenResponse>> verifyRegisterOtp(
        @Valid @RequestBody VerifyRegisterOtpRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("OTP verified. Create your 4-digit UPI PIN.", authService.verifyRegisterOtp(req))
        );
    }

    @PostMapping("/register")
    public ResponseEntity<ApiEnvelope<AuthResponse>> register(@Valid @RequestBody RegisterRequest req) {
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .body(ApiEnvelope.ok("Account created with ₹10,000.00 wallet balance", authService.register(req)));
    }

    @PostMapping("/forgot-pin/verify-otp")
    public ResponseEntity<ApiEnvelope<OtpSetupTokenResponse>> verifyResetPinOtp(
        @Valid @RequestBody VerifyResetOtpRequest req
    ) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("OTP verified. Set your new 4-digit UPI PIN.", authService.verifyResetPinOtp(req))
        );
    }

    @PostMapping("/forgot-pin/reset")
    public ResponseEntity<ApiEnvelope<AuthResponse>> resetPin(@Valid @RequestBody ResetPinRequest req) {
        return ResponseEntity.ok(
            ApiEnvelope.ok("UPI PIN updated successfully", authService.resetPin(req))
        );
    }

    @PostMapping("/otp/verify-login")
    public ResponseEntity<ApiEnvelope<AuthResponse>> verifyOtpLogin(
        @Valid @RequestBody OtpLoginRequest req
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("OTP verified and signed in", authService.verifyOtpAndLogin(req)));
    }

    @PostMapping("/demo-login")
    public ResponseEntity<ApiEnvelope<AuthResponse>> demoLogin(
        @Valid @RequestBody DemoLoginRequest req
    ) {
        return ResponseEntity.ok(ApiEnvelope.ok("Demo account signed in", authService.demoLogin(req)));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiEnvelope<Map<String, Object>>> logout() {
        return ResponseEntity.ok(
            ApiEnvelope.ok("Signed out successfully", Map.of("loggedOutAt", Instant.now()))
        );
    }
}

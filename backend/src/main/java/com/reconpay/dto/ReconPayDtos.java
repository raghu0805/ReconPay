package com.reconpay.dto;

import com.reconpay.domain.enums.LedgerCategory;
import com.reconpay.domain.enums.LedgerEntryType;
import com.reconpay.domain.enums.OtpPurpose;
import com.reconpay.domain.enums.ParticipantStatus;
import com.reconpay.domain.enums.PaymentMethod;
import com.reconpay.domain.enums.RevisionAction;
import com.reconpay.domain.enums.SplitStatus;
import com.reconpay.domain.enums.SplitType;
import com.reconpay.domain.enums.TransferTrustStatus;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class ReconPayDtos {

    private ReconPayDtos() {}

    // ---- Auth & Wallet Requests ----

    public record VerifyRegisterOtpRequest(
        @NotBlank(message = "Name is required")
        @Size(min = 2, max = 100, message = "Name must be between 2 and 100 characters")
        String name,

        @NotBlank(message = "Phone number is required")
        @Pattern(regexp = "^\\d{10}$", message = "Phone number must be 10 digits")
        String phone,

        @NotBlank(message = "6-digit OTP is required")
        @Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits")
        String otp
    ) {}

    public record VerifyResetOtpRequest(
        @NotBlank(message = "Phone number is required")
        @Pattern(regexp = "^\\d{10}$", message = "Phone number must be 10 digits")
        String phone,

        @NotBlank(message = "6-digit OTP is required")
        @Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits")
        String otp
    ) {}

    public record OtpSetupTokenResponse(
        String setupToken,
        String phone,
        String name,
        long expiresInSeconds
    ) {}

    public record RegisterRequest(
        @NotBlank(message = "Setup token is required")
        String setupToken,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin,

        @NotBlank(message = "Confirm 4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "Confirm PIN must be exactly 4 digits")
        String confirmPin,

        @Size(max = 80)
        String bankLabel
    ) {}

    public record ResetPinRequest(
        @NotBlank(message = "Setup token is required")
        String setupToken,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin,

        @NotBlank(message = "Confirm 4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "Confirm PIN must be exactly 4 digits")
        String confirmPin
    ) {}

    public record OtpRequestPayload(
        @NotBlank(message = "Phone number is required")
        @Pattern(regexp = "^\\d{10}$", message = "Phone number must be 10 digits")
        String phone,

        @NotNull(message = "OTP purpose is required")
        OtpPurpose purpose
    ) {}

    public record OtpRequestResponse(
        String challengeId,
        String phone,
        OtpPurpose purpose,
        long expiresInSeconds,
        String deliveryChannel,
        String demoOtp
    ) {}

    public record OtpLoginRequest(
        @NotBlank(message = "Phone number is required")
        @Pattern(regexp = "^\\d{10}$", message = "Phone number must be 10 digits")
        String phone,

        @NotBlank(message = "6-digit OTP is required")
        @Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits")
        String otp,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin
    ) {}

    public record DemoLoginRequest(
        @NotBlank(message = "Phone number is required")
        @Pattern(regexp = "^\\d{10}$", message = "Phone number must be 10 digits")
        String phone,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin
    ) {}

    public record PinRequest(
        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin
    ) {}

    public record P2pTransferRequest(
        @NotBlank(message = "Recipient phone or UPI ID is required")
        String recipientIdentifier,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "1.00", message = "Minimum transfer amount is ₹1.00")
        @Digits(integer = 12, fraction = 2, message = "Amount can have at most 2 decimal places")
        BigDecimal amount,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin,

        @Size(max = 200)
        String note,

        PaymentMethod paymentMethod
    ) {
        public PaymentMethod effectivePaymentMethod() {
            return paymentMethod == null ? PaymentMethod.MANUAL : paymentMethod;
        }
    }

    // ---- Split Requests ----

    public record CreateSplitRequest(
        @NotBlank(message = "Split title is required")
        @Size(min = 2, max = 160, message = "Title must be between 2 and 160 characters")
        String title,

        @Size(max = 240)
        String note,

        @NotNull(message = "Split type is required")
        SplitType splitType,

        boolean includeCreator,

        @NotNull(message = "Total amount is required")
        @DecimalMin(value = "1.00", message = "Minimum split total is ₹1.00")
        @Digits(integer = 12, fraction = 2)
        BigDecimal totalAmount,

        @NotEmpty(message = "Select at least one participant")
        List<String> participantIds,

        Map<String, BigDecimal> customShares
    ) {}

    public record IncreaseSplitRequest(
        @NotNull(message = "New total amount is required")
        @DecimalMin(value = "1.00")
        @Digits(integer = 12, fraction = 2)
        BigDecimal newTotalAmount,

        Map<String, BigDecimal> customShares,

        @Size(max = 240)
        String note
    ) {}

    public record ReducePreviewRequest(
        @NotNull(message = "New total amount is required")
        @DecimalMin(value = "1.00")
        @Digits(integer = 12, fraction = 2)
        BigDecimal newTotalAmount,

        Map<String, BigDecimal> customShares
    ) {}

    public record ReduceSplitRequest(
        @NotNull(message = "New total amount is required")
        @DecimalMin(value = "1.00")
        @Digits(integer = 12, fraction = 2)
        BigDecimal newTotalAmount,

        Map<String, BigDecimal> customShares,

        @NotBlank(message = "4-digit PIN is required")
        @Pattern(regexp = "^\\d{4}$", message = "PIN must be exactly 4 digits")
        String pin,

        @Size(max = 240)
        String note
    ) {}

    // ---- Responses ----

    public record DemoUserResponse(
        String id,
        String name,
        String phone,
        String upiId,
        String bankLabel,
        String avatarColor
    ) {}

    public record UserProfileResponse(
        String id,
        String name,
        String phone,
        String upiId,
        String bankLabel,
        String avatarColor,
        BigDecimal balance,
        Instant createdAt
    ) {}

    public record ContactResponse(
        String id,
        String name,
        String phone,
        String upiId,
        String avatarColor
    ) {}

    public record AuthResponse(
        String token,
        UserProfileResponse user
    ) {}

    public record BalanceResponse(
        BigDecimal balance,
        String bankLabel,
        String upiId,
        Instant checkedAt
    ) {}

    public record LedgerEntryResponse(
        String id,
        String txGroupId,
        String userId,
        LedgerEntryType entryType,
        LedgerCategory category,
        BigDecimal amount,
        BigDecimal balanceAfter,
        String counterpartyId,
        String counterpartyName,
        String note,
        String referenceId,
        Instant createdAt
    ) {}

    public record P2pTransferResponse(
        String txGroupId,
        BigDecimal balance,
        String recipientName,
        BigDecimal amount,
        String trustStatus,
        PaymentMethod paymentMethod
    ) {}

    public record TrustStatusResponse(
        String recipientId,
        String recipientName,
        String recipientUpiId,
        String recipientPhone,
        String trustStatus,
        BigDecimal maxManualAmount,
        boolean scanPayExempt
    ) {}

    public record VerificationRequestResponse(
        String id,
        String senderId,
        String senderName,
        String senderPhone,
        String senderUpiId,
        String senderAvatarColor,
        TransferTrustStatus status,
        String trialTxGroupId,
        Instant createdAt,
        Instant verifiedAt
    ) {}

    public record SplitParticipantResponse(
        String id,
        String userId,
        String name,
        String phone,
        String upiId,
        String avatarColor,
        boolean isCreator,
        BigDecimal shareAmount,
        BigDecimal amountPaid,
        BigDecimal amountDue,
        ParticipantStatus status,
        Instant updatedAt
    ) {}

    public record SplitRevisionResponse(
        String id,
        int version,
        BigDecimal previousTotal,
        BigDecimal newTotal,
        RevisionAction action,
        String summary,
        Instant createdAt
    ) {}

    public record SplitDetailResponse(
        String id,
        String creatorId,
        String creatorName,
        String creatorUpiId,
        String title,
        String note,
        SplitType splitType,
        boolean includeCreator,
        BigDecimal totalAmount,
        int version,
        SplitStatus status,
        Instant createdAt,
        Instant updatedAt,
        List<SplitParticipantResponse> participants,
        List<SplitRevisionResponse> revisions
    ) {}

    public record RefundItemResponse(
        String userId,
        String name,
        String upiId,
        BigDecimal amountPaid,
        BigDecimal newShare,
        BigDecimal refundAmount
    ) {}

    public record SolvencyPreviewResponse(
        String splitId,
        String action,
        BigDecimal currentTotal,
        BigDecimal proposedTotal,
        BigDecimal creatorBalance,
        BigDecimal totalRefundOwed,
        boolean isSolvent,
        BigDecimal shortfall,
        List<RefundItemResponse> refundItems
    ) {}

    public record NotificationResponse(
        String id,
        String userId,
        String splitId,
        String type,
        String title,
        String message,
        boolean isRead,
        Instant createdAt
    ) {}
}

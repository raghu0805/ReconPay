package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.common.MoneyUtils;
import com.reconpay.config.DemoSeedRunner;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.OtpPurpose;
import com.reconpay.dto.ReconPayDtos.AuthResponse;
import com.reconpay.dto.ReconPayDtos.BalanceResponse;
import com.reconpay.dto.ReconPayDtos.ContactResponse;
import com.reconpay.dto.ReconPayDtos.DemoLoginRequest;
import com.reconpay.dto.ReconPayDtos.DemoUserResponse;
import com.reconpay.dto.ReconPayDtos.OtpLoginRequest;
import com.reconpay.dto.ReconPayDtos.OtpRequestPayload;
import com.reconpay.dto.ReconPayDtos.OtpRequestResponse;
import com.reconpay.dto.ReconPayDtos.OtpSetupTokenResponse;
import com.reconpay.dto.ReconPayDtos.RegisterRequest;
import com.reconpay.dto.ReconPayDtos.ResetPinRequest;
import com.reconpay.dto.ReconPayDtos.UserProfileResponse;
import com.reconpay.dto.ReconPayDtos.VerifyRegisterOtpRequest;
import com.reconpay.dto.ReconPayDtos.VerifyResetOtpRequest;
import com.reconpay.repository.UserRepository;
import com.reconpay.security.AuthenticatedUser;
import com.reconpay.security.JwtService;
import com.reconpay.security.JwtService.ActionTokenClaims;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final BigDecimal DEFAULT_STARTING_BALANCE = new BigDecimal("10000.00");
    private static final long PIN_SETUP_TOKEN_TTL_SECONDS = 600;
    private static final String SCOPE_CREATE_PIN = "CREATE_PIN";
    private static final String SCOPE_RESET_PIN = "RESET_PIN";
    private static final String[] AVATAR_COLORS = {
        "#1A73E8", "#1E8E3E", "#E37400", "#9334E6", "#00897B", "#D93025"
    };

    private final UserRepository userRepository;
    private final PinService pinService;
    private final OtpService otpService;
    private final LedgerService ledgerService;
    private final JwtService jwtService;
    private final boolean demoSeedEnabled;

    public AuthService(
        UserRepository userRepository,
        PinService pinService,
        OtpService otpService,
        LedgerService ledgerService,
        JwtService jwtService,
        @Value("${reconpay.demo-seed.enabled:true}") boolean demoSeedEnabled
    ) {
        this.userRepository = userRepository;
        this.pinService = pinService;
        this.otpService = otpService;
        this.ledgerService = ledgerService;
        this.jwtService = jwtService;
        this.demoSeedEnabled = demoSeedEnabled;
    }

    @Transactional(readOnly = true)
    public List<DemoUserResponse> listDemoUsers() {
        if (!demoSeedEnabled) {
            return List.of();
        }
        return userRepository.findAllByOrderByCreatedAtAsc().stream()
            .filter(u -> DemoSeedRunner.ALLOWED_DEMO_PHONES.contains(u.getPhone()))
            .map(u -> new DemoUserResponse(
                u.getId(),
                u.getName(),
                u.getPhone(),
                u.getUpiId(),
                u.getBankLabel(),
                u.getAvatarColor()
            ))
            .toList();
    }

    public OtpRequestResponse requestOtp(OtpRequestPayload req) {
        String phone = req.phone().trim();
        if (req.purpose() == OtpPurpose.LOGIN || req.purpose() == OtpPurpose.RESET_PIN) {
            if (!userRepository.existsByPhone(phone)) {
                throw new ApiException(
                    HttpStatus.NOT_FOUND,
                    "ACCOUNT_NOT_FOUND",
                    "No ReconPay wallet found for this phone number. Switch to Register to create one."
                );
            }
        } else if (req.purpose() == OtpPurpose.REGISTER) {
            if (userRepository.existsByPhone(phone)) {
                throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PHONE_EXISTS",
                    "An account already exists with this phone number"
                );
            }
        }
        return otpService.createChallenge(phone, req.purpose());
    }

    public OtpSetupTokenResponse verifyRegisterOtp(VerifyRegisterOtpRequest req) {
        String phone = req.phone().trim();
        String name = req.name().trim();
        if (userRepository.existsByPhone(phone)) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "PHONE_EXISTS",
                "An account already exists with this phone number"
            );
        }
        otpService.verifyAndConsume(phone, OtpPurpose.REGISTER, req.otp());
        String setupToken = jwtService.issueActionToken(
            SCOPE_CREATE_PIN,
            phone,
            name,
            PIN_SETUP_TOKEN_TTL_SECONDS
        );
        return new OtpSetupTokenResponse(setupToken, phone, name, PIN_SETUP_TOKEN_TTL_SECONDS);
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        assertPinsMatch(req.pin(), req.confirmPin());
        ActionTokenClaims claims = jwtService
            .verifyActionToken(req.setupToken(), SCOPE_CREATE_PIN)
            .orElseThrow(() -> new ApiException(
                HttpStatus.UNAUTHORIZED,
                "INVALID_SETUP_TOKEN",
                "OTP verification expired. Please request a fresh registration OTP."
            ));

        String phone = claims.phone().trim();
        String name = claims.name().trim();
        if (name.length() < 2) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_NAME", "Valid full name is required");
        }
        if (userRepository.existsByPhone(phone)) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "PHONE_EXISTS",
                "An account already exists with this phone number"
            );
        }

        UserEntity user = createUserEntity(name, phone, req.pin(), req.bankLabel());
        return new AuthResponse(issueJwt(user), toProfile(user));
    }

    public OtpSetupTokenResponse verifyResetPinOtp(VerifyResetOtpRequest req) {
        String phone = req.phone().trim();
        UserEntity user = userRepository.findByPhone(phone)
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "ACCOUNT_NOT_FOUND",
                "No ReconPay wallet found for this phone number"
            ));
        otpService.verifyAndConsume(phone, OtpPurpose.RESET_PIN, req.otp());
        String setupToken = jwtService.issueActionToken(
            SCOPE_RESET_PIN,
            phone,
            user.getName(),
            PIN_SETUP_TOKEN_TTL_SECONDS
        );
        return new OtpSetupTokenResponse(
            setupToken,
            phone,
            user.getName(),
            PIN_SETUP_TOKEN_TTL_SECONDS
        );
    }

    @Transactional
    public AuthResponse resetPin(ResetPinRequest req) {
        assertPinsMatch(req.pin(), req.confirmPin());
        ActionTokenClaims claims = jwtService
            .verifyActionToken(req.setupToken(), SCOPE_RESET_PIN)
            .orElseThrow(() -> new ApiException(
                HttpStatus.UNAUTHORIZED,
                "INVALID_SETUP_TOKEN",
                "OTP verification expired. Please request a fresh reset PIN OTP."
            ));

        UserEntity user = userRepository.findByPhone(claims.phone().trim())
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "ACCOUNT_NOT_FOUND",
                "No ReconPay wallet found for this phone number"
            ));
        user.setPinHash(pinService.hashPin(req.pin()));
        user.setPinFailedAttempts(0);
        user.setPinLockedUntil(null);
        UserEntity saved = userRepository.save(user);
        return new AuthResponse(issueJwt(saved), toProfile(saved));
    }

    private static void assertPinsMatch(String pin, String confirmPin) {
        if (!pin.equals(confirmPin)) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "PIN_MISMATCH",
                "PIN and Confirm PIN do not match"
            );
        }
    }

    public UserEntity createUserEntity(String name, String phone, String rawPin, String bankLabel) {
        UserEntity user = new UserEntity();
        user.setName(name);
        user.setPhone(phone);
        user.setUpiId(generateUniqueUpiId(name, phone));
        user.setBankLabel(
            bankLabel != null && !bankLabel.isBlank() ? bankLabel.trim() : "HDFC •••• 4821"
        );
        int colorIdx = Math.abs(phone.hashCode()) % AVATAR_COLORS.length;
        user.setAvatarColor(AVATAR_COLORS[colorIdx]);
        user.setPinHash(pinService.hashPin(rawPin));
        user.setBalance(DEFAULT_STARTING_BALANCE);
        UserEntity saved = userRepository.save(user);
        ledgerService.recordInitCredit(saved, DEFAULT_STARTING_BALANCE, UUID.randomUUID().toString());
        return saved;
    }

    public AuthResponse verifyOtpAndLogin(OtpLoginRequest req) {
        String phone = req.phone().trim();
        UserEntity user = userRepository.findByPhone(phone)
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "ACCOUNT_NOT_FOUND",
                "No ReconPay wallet found for this phone number"
            ));
        otpService.verifyAndConsume(phone, OtpPurpose.LOGIN, req.otp());
        pinService.verifyPinOrThrow(user, req.pin());
        return new AuthResponse(issueJwt(user), toProfile(user));
    }

    public AuthResponse demoLogin(DemoLoginRequest req) {
        String phone = req.phone().trim();
        if (!demoSeedEnabled || !DemoSeedRunner.ALLOWED_DEMO_PHONES.contains(phone)) {
            throw new ApiException(
                HttpStatus.FORBIDDEN,
                "DEMO_LOGIN_ONLY",
                "Direct PIN login without OTP is only enabled for demo accounts"
            );
        }
        UserEntity user = userRepository.findByPhone(phone)
            .orElseThrow(() -> new ApiException(
                HttpStatus.NOT_FOUND,
                "ACCOUNT_NOT_FOUND",
                "Demo ReconPay wallet is not seeded on this server"
            ));
        pinService.verifyPinOrThrow(user, req.pin());
        return new AuthResponse(issueJwt(user), toProfile(user));
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getProfile(String userId) {
        UserEntity user = userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));
        return toProfile(user);
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> searchContacts(String currentUserId, String query) {
        return userRepository.searchContacts(currentUserId, query == null ? "" : query.trim())
            .stream()
            .map(u -> new ContactResponse(
                u.getId(),
                u.getName(),
                u.getPhone(),
                u.getUpiId(),
                u.getAvatarColor()
            ))
            .toList();
    }

    public BalanceResponse checkBalance(String userId, String rawPin) {
        UserEntity user = userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));
        pinService.verifyPinOrThrow(user, rawPin);
        return new BalanceResponse(
            MoneyUtils.scale(user.getBalance()),
            user.getBankLabel(),
            user.getUpiId(),
            Instant.now()
        );
    }

    public UserProfileResponse toProfile(UserEntity user) {
        return new UserProfileResponse(
            user.getId(),
            user.getName(),
            user.getPhone(),
            user.getUpiId(),
            user.getBankLabel(),
            user.getAvatarColor(),
            MoneyUtils.scale(user.getBalance()),
            user.getCreatedAt()
        );
    }

    private String issueJwt(UserEntity user) {
        return jwtService.issueToken(new AuthenticatedUser(user.getId(), user.getPhone(), user.getUpiId()));
    }

    private String generateUniqueUpiId(String name, String phone) {
        String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        if (slug.isEmpty()) {
            slug = "user" + phone.substring(Math.max(0, phone.length() - 4));
        }
        String candidate = slug + "@reconpay";
        if (!userRepository.existsByUpiIdIgnoreCase(candidate)) {
            return candidate;
        }
        return slug + phone.substring(Math.max(0, phone.length() - 4)) + "@reconpay";
    }
}

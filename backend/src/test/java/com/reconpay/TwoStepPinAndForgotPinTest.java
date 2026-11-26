package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
        "reconpay.demo-seed.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:reconpay_pin_flow_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1"
    }
)
@ActiveProfiles("test")
class TwoStepPinAndForgotPinTest {

    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    @LocalServerPort
    private int port;

    @Autowired
    private ObjectMapper objectMapper;

    private final RestClient rest = RestClient.create();

    private String url(String path) {
        return "http://localhost:" + port + "/api/v1" + path;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> postJson(String path, String token, Object body) throws Exception {
        RestClient.RequestBodySpec spec = rest.method(HttpMethod.POST)
            .uri(url(path))
            .contentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            spec = spec.header("Authorization", "Bearer " + token);
        }
        String raw = spec.body(body).retrieve().body(String.class);
        return objectMapper.readValue(raw, MAP_TYPE);
    }

    private RestClientResponseException postExpectError(String path, String token, Object body) {
        RestClient.RequestBodySpec spec = rest.method(HttpMethod.POST)
            .uri(url(path))
            .contentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            spec = spec.header("Authorization", "Bearer " + token);
        }
        try {
            spec.body(body).retrieve().toBodilessEntity();
            throw new AssertionError("Expected HTTP error for POST " + path);
        } catch (RestClientResponseException ex) {
            return ex;
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void twoStepRegistrationAndForgotPinWithOtpWorkEndToEnd() throws Exception {
        String phone = "9777777701";

        // 1. Request registration OTP
        Map<String, Object> regOtpRes = postJson(
            "/auth/otp/request",
            null,
            Map.of("phone", phone, "purpose", "REGISTER")
        );
        String regOtp = (String) ((Map<String, Object>) regOtpRes.get("data")).get("demoOtp");
        assertNotNull(regOtp);

        // 2. Verify registration OTP without setting a PIN yet
        Map<String, Object> verifyRegRes = postJson(
            "/auth/register/verify-otp",
            null,
            Map.of("name", "Meera Nair", "phone", phone, "otp", regOtp)
        );
        String createSetupToken = (String) ((Map<String, Object>) verifyRegRes.get("data")).get("setupToken");
        assertNotNull(createSetupToken);

        // Action token must never grant Bearer access to wallet endpoints
        try {
            rest.get()
                .uri(url("/wallet/me"))
                .header("Authorization", "Bearer " + createSetupToken)
                .retrieve()
                .toBodilessEntity();
            throw new AssertionError("Expected 401 when presenting setupToken as session token");
        } catch (RestClientResponseException ex) {
            assertEquals(HttpStatus.UNAUTHORIZED.value(), ex.getStatusCode().value());
        }

        // Action token scoped for registration must be rejected on reset-pin
        RestClientResponseException crossScopeEx = postExpectError(
            "/auth/forgot-pin/reset",
            null,
            Map.of("setupToken", createSetupToken, "pin", "1234", "confirmPin", "1234")
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), crossScopeEx.getStatusCode().value());

        // Mismatched confirm PIN returns 400
        RestClientResponseException mismatchEx = postExpectError(
            "/auth/register",
            null,
            Map.of("setupToken", createSetupToken, "pin", "1234", "confirmPin", "4321")
        );
        assertEquals(HttpStatus.BAD_REQUEST.value(), mismatchEx.getStatusCode().value());

        // 3. Complete registration with matching Create/Confirm PIN
        Map<String, Object> createdRes = postJson(
            "/auth/register",
            null,
            Map.of("setupToken", createSetupToken, "pin", "1234", "confirmPin", "1234")
        );
        Map<String, Object> createdData = (Map<String, Object>) createdRes.get("data");
        String sessionToken = (String) createdData.get("token");
        assertNotNull(sessionToken);
        assertEquals("Meera Nair", ((Map<String, Object>) createdData.get("user")).get("name"));

        // 4. Trigger Forgot PIN via RESET_PIN OTP
        Map<String, Object> resetOtpRes = postJson(
            "/auth/otp/request",
            null,
            Map.of("phone", phone, "purpose", "RESET_PIN")
        );
        String resetOtp = (String) ((Map<String, Object>) resetOtpRes.get("data")).get("demoOtp");
        assertNotNull(resetOtp);

        Map<String, Object> verifyResetRes = postJson(
            "/auth/forgot-pin/verify-otp",
            null,
            Map.of("phone", phone, "otp", resetOtp)
        );
        String resetSetupToken = (String) ((Map<String, Object>) verifyResetRes.get("data")).get("setupToken");
        assertNotNull(resetSetupToken);

        Map<String, Object> resetDoneRes = postJson(
            "/auth/forgot-pin/reset",
            null,
            Map.of("setupToken", resetSetupToken, "pin", "5678", "confirmPin", "5678")
        );
        String newSessionToken = (String) ((Map<String, Object>) resetDoneRes.get("data")).get("token");
        assertNotNull(newSessionToken);

        // Old PIN (1234) is rejected and new PIN (5678) succeeds
        RestClientResponseException oldPinEx = postExpectError(
            "/wallet/balance-check",
            newSessionToken,
            Map.of("pin", "1234")
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), oldPinEx.getStatusCode().value());

        Map<String, Object> balRes = postJson(
            "/wallet/balance-check",
            newSessionToken,
            Map.of("pin", "5678")
        );
        assertTrue(String.valueOf(((Map<String, Object>) balRes.get("data")).get("balance")).startsWith("10000"));

        // 5. Demo accounts sign in directly without OTP, while non-demo users are rejected with 403
        Map<String, Object> demoLoginRes = postJson(
            "/auth/demo-login",
            null,
            Map.of("phone", "9876543215", "pin", "1234")
        );
        Map<String, Object> demoData = (Map<String, Object>) demoLoginRes.get("data");
        assertNotNull(demoData.get("token"));
        assertEquals("Prasanna", ((Map<String, Object>) demoData.get("user")).get("name"));

        RestClientResponseException badDemoPinEx = postExpectError(
            "/auth/demo-login",
            null,
            Map.of("phone", "9876543215", "pin", "9999")
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), badDemoPinEx.getStatusCode().value());

        RestClientResponseException nonDemoBlockedEx = postExpectError(
            "/auth/demo-login",
            null,
            Map.of("phone", phone, "pin", "5678")
        );
        assertEquals(HttpStatus.FORBIDDEN.value(), nonDemoBlockedEx.getStatusCode().value());
    }
}

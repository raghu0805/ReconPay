package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.reconpay.common.ApiException;
import com.reconpay.domain.enums.OtpPurpose;
import com.reconpay.dto.ReconPayDtos.OtpRequestResponse;
import com.reconpay.repository.OtpChallengeRepository;
import com.reconpay.service.ConfiguredOtpMessageSender;
import com.reconpay.service.OtpAttemptService;
import com.reconpay.service.OtpMessageSender;
import com.reconpay.service.OtpService;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@ActiveProfiles("test")
class OtpServiceNoEchoTest {

    @Autowired
    private OtpChallengeRepository repository;

    @Autowired
    private OtpAttemptService otpAttemptService;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void doesNotReturnOtpToCallerWhenDemoEchoIsDisabled() {
        AtomicReference<String> deliveredOtp = new AtomicReference<>();
        OtpMessageSender capturingSender = new OtpMessageSender() {
            @Override
            public String providerName() {
                return "SMS";
            }

            @Override
            public void sendOtp(String phone, OtpPurpose purpose, String code, long ttlSeconds) {
                deliveredOtp.set(code);
            }
        };

        OtpService service = new OtpService(
            repository,
            otpAttemptService,
            capturingSender,
            transactionTemplate,
            passwordEncoder,
            false
        );

        OtpRequestResponse res = service.createChallenge("9888888888", OtpPurpose.LOGIN);

        assertNull(res.demoOtp());
        assertEquals("SMS", res.deliveryChannel());
        assertNotNull(deliveredOtp.get());
        assertTrue(deliveredOtp.get().matches("^\\d{6}$"));

        service.verifyAndConsume("9888888888", OtpPurpose.LOGIN, deliveredOtp.get());
        assertThrows(
            ApiException.class,
            () -> service.verifyAndConsume("9888888888", OtpPurpose.LOGIN, deliveredOtp.get())
        );
    }

    @Test
    void dispatchesFormattedSmsViaHttpsmsAndInvalidatesChallengeOnGatewayFailure() throws IOException {
        AtomicInteger statusToReturn = new AtomicInteger(202);
        AtomicReference<String> capturedApiKey = new AtomicReference<>();
        AtomicReference<String> capturedBody = new AtomicReference<>();

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/messages/send", exchange -> {
            capturedApiKey.set(exchange.getRequestHeaders().getFirst("x-api-key"));
            capturedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] reply = "{\"status\":\"ok\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(statusToReturn.get(), reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();

        try {
            String apiUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/messages/send";
            ConfiguredOtpMessageSender sender = new ConfiguredOtpMessageSender(
                objectMapper,
                "httpsms",
                "+91",
                "",
                "",
                "",
                apiUrl,
                "test-httpsms-key",
                "9876500001",
                "",
                ""
            );
            OtpService service = new OtpService(
                repository,
                otpAttemptService,
                sender,
                transactionTemplate,
                passwordEncoder,
                false
            );

            OtpRequestResponse res = service.createChallenge("9876543210", OtpPurpose.LOGIN);
            assertEquals("SMS", res.deliveryChannel());
            assertNull(res.demoOtp());
            assertEquals("test-httpsms-key", capturedApiKey.get());

            Map<String, String> payload = objectMapper.readValue(
                capturedBody.get(),
                new TypeReference<Map<String, String>>() {}
            );
            assertEquals("+919876500001", payload.get("from"));
            assertEquals("+919876543210", payload.get("to"));
            assertTrue(payload.get("content").contains("Your ReconPay OTP for wallet sign-in is "));

            // Failure path rolls back/consumes open challenge and raises 502 OTP_DELIVERY_FAILED
            statusToReturn.set(500);
            ApiException failed = assertThrows(
                ApiException.class,
                () -> service.createChallenge("9876543210", OtpPurpose.LOGIN)
            );
            assertEquals("OTP_DELIVERY_FAILED", failed.getCode());
            assertTrue(
                repository
                    .findFirstByPhoneAndPurposeAndConsumedFalseOrderByCreatedAtDesc("9876543210", OtpPurpose.LOGIN)
                    .isEmpty()
            );

            // Auto mode selects httpSMS automatically when credentials are present
            ConfiguredOtpMessageSender autoSender = new ConfiguredOtpMessageSender(
                objectMapper,
                "auto",
                "+91",
                "",
                "",
                "",
                apiUrl,
                "test-httpsms-key",
                "09876500001",
                "",
                ""
            );
            assertEquals("httpsms", autoSender.resolvedProvider());
            assertEquals("SMS", autoSender.providerName());
            statusToReturn.set(202);
            autoSender.sendOtp("9876543210", OtpPurpose.RESET_PIN, "654321", 300);
            Map<String, String> resetPayload = objectMapper.readValue(
                capturedBody.get(),
                new TypeReference<Map<String, String>>() {}
            );
            assertEquals("+919876500001", resetPayload.get("from"));
            assertTrue(resetPayload.get("content").contains("UPI PIN reset is 654321"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void supportsFast2SmsAndAutoFallbackWhenNoCredentialsConfigured() throws IOException {
        ConfiguredOtpMessageSender consoleFallback = new ConfiguredOtpMessageSender(
            objectMapper,
            "auto",
            "+91",
            "", "", "",
            "", "", "", "",
            "", "", "",
            "", "", "q", "", "",
            "", "",
            "", ""
        );
        assertEquals("console", consoleFallback.resolvedProvider());
        assertEquals("CONSOLE_SMS", consoleFallback.providerName());

        AtomicReference<String> authHeader = new AtomicReference<>();
        AtomicReference<String> requestBody = new AtomicReference<>();
        AtomicReference<String> responseJson = new AtomicReference<>("{\"return\":true}");
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/dev/bulkV2", exchange -> {
            authHeader.set(exchange.getRequestHeaders().getFirst("authorization"));
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] reply = responseJson.get().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();

        try {
            String fast2SmsUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/dev/bulkV2";
            ConfiguredOtpMessageSender fast2Sms = new ConfiguredOtpMessageSender(
                objectMapper,
                "auto",
                "+91",
                "", "", "",
                "", "", "", "",
                "", "", "",
                fast2SmsUrl,
                "fast2sms-secret",
                "q",
                "",
                "",
                "", "",
                "", ""
            );
            assertEquals("fast2sms", fast2Sms.resolvedProvider());
            assertEquals("SMS", fast2Sms.providerName());
            fast2Sms.sendOtp("+91 98765 43210", OtpPurpose.REGISTER, "112233", 300);

            assertEquals("fast2sms-secret", authHeader.get());
            Map<String, Object> body = objectMapper.readValue(
                requestBody.get(),
                new TypeReference<Map<String, Object>>() {}
            );
            assertEquals("q", body.get("route"));
            assertEquals("9876543210", body.get("numbers"));
            assertTrue(String.valueOf(body.get("message")).contains("wallet registration is 112233"));

            responseJson.set("{\"return\":false,\"message\":\"Invalid Authentication Key\"}");
            ApiException rejected = assertThrows(
                ApiException.class,
                () -> fast2Sms.sendOtp("9876543210", OtpPurpose.LOGIN, "112233", 300)
            );
            assertEquals("OTP_DELIVERY_FAILED", rejected.getCode());
            assertTrue(rejected.getMessage().contains("Invalid Authentication Key"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void supportsTraccarAndroidSimGatewayAutoDetectionAndPayload() throws IOException {
        AtomicReference<String> capturedAuth = new AtomicReference<>();
        AtomicReference<String> capturedBody = new AtomicReference<>();

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            capturedAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            capturedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] reply = "{\"sent\":true}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();

        try {
            String traccarUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/";
            ConfiguredOtpMessageSender traccar = new ConfiguredOtpMessageSender(
                objectMapper,
                "auto",
                "+91",
                traccarUrl,
                "traccar-secret-key",
                "1",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "q",
                "",
                "",
                "",
                "",
                "",
                ""
            );
            assertEquals("traccar", traccar.resolvedProvider());
            assertEquals("SMS", traccar.providerName());
            traccar.sendOtp("9876543210", OtpPurpose.REGISTER, "445566", 300);

            assertEquals("traccar-secret-key", capturedAuth.get());
            Map<String, Object> body = objectMapper.readValue(
                capturedBody.get(),
                new TypeReference<Map<String, Object>>() {}
            );
            assertEquals("+919876543210", body.get("to"));
            assertEquals(1, ((Number) body.get("slot")).intValue());
            assertTrue(String.valueOf(body.get("message")).contains("wallet registration is 445566"));

            // Fallback gateway test: primary returns cloud failureCount=1 -> automatic failover succeeds
            AtomicReference<String> fallbackAuth = new AtomicReference<>();
            AtomicReference<String> fallbackBody = new AtomicReference<>();
            HttpServer cloudMock = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            cloudMock.createContext("/sms/", exchange -> {
                byte[] reply = "{\"successCount\":0,\"failureCount\":1,\"responses\":[{\"success\":false,\"error\":{\"message\":\"NotRegistered\"}}]}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, reply.length);
                exchange.getResponseBody().write(reply);
                exchange.close();
            });
            cloudMock.start();

            HttpServer localMock = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            localMock.createContext("/", exchange -> {
                fallbackAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
                fallbackBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                byte[] reply = "{\"sent\":true}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, reply.length);
                exchange.getResponseBody().write(reply);
                exchange.close();
            });
            localMock.start();

            try {
                ConfiguredOtpMessageSender failoverSender = new ConfiguredOtpMessageSender(
                    objectMapper,
                    "traccar",
                    "+91",
                    "http://127.0.0.1:" + cloudMock.getAddress().getPort() + "/sms/",
                    "cloud-token",
                    "http://127.0.0.1:" + localMock.getAddress().getPort() + "/",
                    "local-token",
                    "",
                    "", "", "", "", "", "", "", "", "", "q", "", "", "", "", "", ""
                );
                failoverSender.sendOtp("9876543210", OtpPurpose.LOGIN, "778899", 300);
                assertEquals("local-token", fallbackAuth.get());
                assertTrue(fallbackBody.get().contains("778899"));
            } finally {
                cloudMock.stop(0);
                localMock.stop(0);
            }
        } finally {
            server.stop(0);
        }
    }
}

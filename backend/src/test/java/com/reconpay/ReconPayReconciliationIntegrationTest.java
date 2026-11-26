package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class ReconPayReconciliationIntegrationTest {

    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    @LocalServerPort
    private int port;

    @Autowired
    private ObjectMapper objectMapper;

    private final RestClient rest = RestClient.create();

    private String baseUrl(String path) {
        return "http://localhost:" + port + "/api/v1" + path;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> registerUser(String name, String phone, String pin) throws Exception {
        Map<String, Object> otpRes = callApi(
            HttpMethod.POST,
            "/auth/otp/request",
            null,
            Map.of("phone", phone, "purpose", "REGISTER"),
            null
        );
        String otp = (String) ((Map<String, Object>) otpRes.get("data")).get("demoOtp");
        assertNotNull(otp);

        Map<String, Object> verifyRes = callApi(
            HttpMethod.POST,
            "/auth/register/verify-otp",
            null,
            Map.of("name", name, "phone", phone, "otp", otp),
            null
        );
        String setupToken = (String) ((Map<String, Object>) verifyRes.get("data")).get("setupToken");
        assertNotNull(setupToken);

        ResponseEntity<String> res = rest.post()
            .uri(baseUrl("/auth/register"))
            .contentType(MediaType.APPLICATION_JSON)
            .body(Map.of("setupToken", setupToken, "pin", pin, "confirmPin", pin))
            .retrieve()
            .toEntity(String.class);
        assertEquals(HttpStatus.CREATED, res.getStatusCode());
        Map<String, Object> envelope = objectMapper.readValue(res.getBody(), MAP_TYPE);
        return (Map<String, Object>) envelope.get("data");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> callApi(
        HttpMethod method,
        String path,
        String token,
        Object body,
        String idempotencyKey
    ) throws Exception {
        RestClient.RequestBodySpec spec = rest.method(method)
            .uri(baseUrl(path))
            .contentType(MediaType.APPLICATION_JSON);
        if (token != null) spec = spec.header("Authorization", "Bearer " + token);
        if (idempotencyKey != null) spec = spec.header("Idempotency-Key", idempotencyKey);
        if (body != null) spec = spec.body(body);

        String resBody = spec.retrieve().body(String.class);
        return objectMapper.readValue(resBody, MAP_TYPE);
    }

    private RestClientResponseException callApiExpectingError(
        HttpMethod method,
        String path,
        String token,
        Object body,
        String idempotencyKey
    ) {
        RestClient.RequestBodySpec spec = rest.method(method)
            .uri(baseUrl(path))
            .contentType(MediaType.APPLICATION_JSON);
        if (token != null) spec = spec.header("Authorization", "Bearer " + token);
        if (idempotencyKey != null) spec = spec.header("Idempotency-Key", idempotencyKey);
        if (body != null) spec = spec.body(body);

        try {
            spec.retrieve().toBodilessEntity();
            throw new AssertionError("Expected HTTP error for " + method + " " + path);
        } catch (RestClientResponseException ex) {
            return ex;
        }
    }

    @SuppressWarnings("unchecked")
    private BigDecimal fetchBalance(String token) throws Exception {
        Map<String, Object> me = callApi(HttpMethod.GET, "/wallet/me", token, null, null);
        Map<String, Object> data = (Map<String, Object>) me.get("data");
        return new BigDecimal(String.valueOf(data.get("balance")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void fullSplitReconciliationAndRealtimeSyncFlow() throws Exception {
        Map<String, Object> arunAuth = registerUser("Arun Test", "9111111101", "1234");
        Map<String, Object> priyaAuth = registerUser("Priya Test", "9111111102", "1234");
        Map<String, Object> vikramAuth = registerUser("Vikram Test", "9111111103", "1234");
        Map<String, Object> snehaAuth = registerUser("Sneha Test", "9111111104", "1234");
        Map<String, Object> karthikAuth = registerUser("Karthik Test", "9111111105", "1234");

        String arunToken = (String) arunAuth.get("token");
        String priyaToken = (String) priyaAuth.get("token");
        String vikramToken = (String) vikramAuth.get("token");

        String priyaId = (String) ((Map<String, Object>) priyaAuth.get("user")).get("id");
        String vikramId = (String) ((Map<String, Object>) vikramAuth.get("user")).get("id");
        String snehaId = (String) ((Map<String, Object>) snehaAuth.get("user")).get("id");
        String karthikId = (String) ((Map<String, Object>) karthikAuth.get("user")).get("id");

        // Connect WebSocket listener for Priya
        BlockingQueue<Map<String, Object>> priyaEvents = new LinkedBlockingQueue<>();
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        WebSocketSession priyaWs = wsClient.execute(
            new TextWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                    priyaEvents.add(objectMapper.readValue(message.getPayload(), MAP_TYPE));
                }
            },
            URI.create("ws://localhost:" + port + "/ws?token=" + priyaToken).toString()
        ).get(5, TimeUnit.SECONDS);

        Map<String, Object> connectedEvt = priyaEvents.poll(2, TimeUnit.SECONDS);
        assertNotNull(connectedEvt);
        assertEquals("connected", connectedEvt.get("event"));

        // 1. PIN-protected balance check
        Map<String, Object> balRes = callApi(
            HttpMethod.POST,
            "/wallet/balance-check",
            arunToken,
            Map.of("pin", "1234"),
            null
        );
        assertEquals(0, new BigDecimal("10000.00")
            .compareTo(new BigDecimal(String.valueOf(((Map<String, Object>) balRes.get("data")).get("balance")))));

        RestClientResponseException wrongPinEx = callApiExpectingError(
            HttpMethod.POST,
            "/wallet/balance-check",
            arunToken,
            Map.of("pin", "9999"),
            null
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), wrongPinEx.getStatusCode().value());

        // 2. Create split v1: ₹400 across 5 people = ₹80 each
        Map<String, Object> createRes = callApi(
            HttpMethod.POST,
            "/splits",
            arunToken,
            Map.of(
                "title", "Shop & Food",
                "splitType", "EQUAL",
                "includeCreator", true,
                "totalAmount", 400.00,
                "participantIds", List.of(priyaId, vikramId, snehaId, karthikId)
            ),
            UUID.randomUUID().toString()
        );
        Map<String, Object> splitV1 = (Map<String, Object>) createRes.get("data");
        String splitId = (String) splitV1.get("id");
        assertEquals(1, ((Number) splitV1.get("version")).intValue());

        Map<String, Object> wsCreated = priyaEvents.poll(2, TimeUnit.SECONDS);
        assertNotNull(wsCreated);
        assertEquals("split:created", wsCreated.get("event"));

        Map<String, Object> wsCreatedNotif = priyaEvents.poll(2, TimeUnit.SECONDS);
        assertNotNull(wsCreatedNotif);
        assertEquals("notification:created", wsCreatedNotif.get("event"));
        assertEquals(
            "SPLIT_CREATED",
            ((Map<String, Object>) wsCreatedNotif.get("payload")).get("type")
        );

        // 3. Priya and Vikram pay ₹80 each — Vikram's payment pushes SPLIT_PAYMENT notification to Priya (co-participant) and Arun (creator)
        callApi(HttpMethod.POST, "/splits/" + splitId + "/pay", priyaToken, Map.of("pin", "1234"), UUID.randomUUID().toString());
        priyaEvents.clear();
        callApi(HttpMethod.POST, "/splits/" + splitId + "/pay", vikramToken, Map.of("pin", "1234"), UUID.randomUUID().toString());

        List<String> vikramPayEventsForPriya = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            Map<String, Object> evt = priyaEvents.poll(2, TimeUnit.SECONDS);
            if (evt == null) break;
            vikramPayEventsForPriya.add(String.valueOf(evt.get("event")));
        }
        assertTrue(vikramPayEventsForPriya.contains("notification:created"));

        assertEquals(0, new BigDecimal("9920.00").compareTo(fetchBalance(priyaToken)));
        assertEquals(0, new BigDecimal("9920.00").compareTo(fetchBalance(vikramToken)));
        assertEquals(0, new BigDecimal("10160.00").compareTo(fetchBalance(arunToken)));

        // 4. Increase split v1 -> v2: ₹400 -> ₹500 (₹100 each) — MUST NOT auto-debit Priya or Vikram
        Map<String, Object> incRes = callApi(
            HttpMethod.POST,
            "/splits/" + splitId + "/increase",
            arunToken,
            Map.of("newTotalAmount", 500.00),
            UUID.randomUUID().toString()
        );
        Map<String, Object> splitV2 = (Map<String, Object>) incRes.get("data");
        assertEquals(2, ((Number) splitV2.get("version")).intValue());

        // Verify Priya was NOT auto-debited and now owes only delta ₹20
        assertEquals(0, new BigDecimal("9920.00").compareTo(fetchBalance(priyaToken)));
        List<Map<String, Object>> v2Participants = (List<Map<String, Object>>) splitV2.get("participants");
        Map<String, Object> priyaV2 = v2Participants.stream()
            .filter(p -> priyaId.equals(p.get("userId")))
            .findFirst()
            .orElseThrow();
        assertEquals("PARTIAL_PENDING", priyaV2.get("status"));
        assertEquals(0, new BigDecimal("20.00").compareTo(new BigDecimal(String.valueOf(priyaV2.get("amountDue")))));

        // Priya pays the ₹20 delta
        callApi(HttpMethod.POST, "/splits/" + splitId + "/pay", priyaToken, Map.of("pin", "1234"), UUID.randomUUID().toString());
        assertEquals(0, new BigDecimal("9900.00").compareTo(fetchBalance(priyaToken)));
        assertEquals(0, new BigDecimal("10180.00").compareTo(fetchBalance(arunToken)));

        // 5. Solvency Gate test on Reduce Split (v2 -> v3: ₹500 -> ₹300, ₹60 each)
        // Priya paid ₹100 (owed ₹40 refund); Vikram paid ₹80 (owed ₹20 refund) => totalRefundOwed = ₹60
        // Drain Arun from ₹10180 down to ₹20 via first-time ₹1 + receiver verification + ₹10159
        String snehaToken = (String) snehaAuth.get("token");
        RestClientResponseException unverifiedHugeEx = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            arunToken,
            Map.of("recipientIdentifier", "9111111104", "amount", 10160.00, "pin", "1234", "note", "Too high first time"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.CONFLICT.value(), unverifiedHugeEx.getStatusCode().value());

        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            arunToken,
            Map.of("recipientIdentifier", "9111111104", "amount", 1.00, "pin", "1234", "note", "First ₹1 verification"),
            UUID.randomUUID().toString()
        );
        // Second transfer before Sneha verifies is blocked
        RestClientResponseException pendingVerifyEx = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            arunToken,
            Map.of("recipientIdentifier", "9111111104", "amount", 10159.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.CONFLICT.value(), pendingVerifyEx.getStatusCode().value());

        // Receiver Sneha verifies Arun as authentic -> large amount now succeeds
        String arunId = (String) ((Map<String, Object>) arunAuth.get("user")).get("id");
        callApi(HttpMethod.POST, "/transfers/trust/" + arunId + "/verify", snehaToken, null, null);
        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            arunToken,
            Map.of("recipientIdentifier", "9111111104", "amount", 10159.00, "pin", "1234", "note", "Temp drain"),
            UUID.randomUUID().toString()
        );
        assertEquals(0, new BigDecimal("20.00").compareTo(fetchBalance(arunToken)));

        Map<String, Object> previewBlocked = callApi(
            HttpMethod.POST,
            "/splits/" + splitId + "/reduce/preview",
            arunToken,
            Map.of("newTotalAmount", 300.00),
            null
        );
        Map<String, Object> previewData = (Map<String, Object>) previewBlocked.get("data");
        assertFalse((Boolean) previewData.get("isSolvent"));
        assertEquals(0, new BigDecimal("60.00").compareTo(new BigDecimal(String.valueOf(previewData.get("totalRefundOwed")))));
        assertEquals(0, new BigDecimal("40.00").compareTo(new BigDecimal(String.valueOf(previewData.get("shortfall")))));

        RestClientResponseException blockedReduce = callApiExpectingError(
            HttpMethod.POST,
            "/splits/" + splitId + "/reduce",
            arunToken,
            Map.of("newTotalAmount", 300.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.CONFLICT.value(), blockedReduce.getStatusCode().value());

        // Restore Arun's funds from Sneha via Scan & Pay (no ₹1 cap or prior trust needed!)
        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            snehaToken,
            Map.of(
                "recipientIdentifier", "9111111101",
                "amount", 500.00,
                "pin", "1234",
                "note", "Repay",
                "paymentMethod", "SCAN_PAY"
            ),
            UUID.randomUUID().toString()
        );

        Map<String, Object> reduceRes = callApi(
            HttpMethod.POST,
            "/splits/" + splitId + "/reduce",
            arunToken,
            Map.of("newTotalAmount", 300.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        Map<String, Object> splitV3 = (Map<String, Object>) reduceRes.get("data");
        assertEquals(3, ((Number) splitV3.get("version")).intValue());
        assertEquals(0, new BigDecimal("9940.00").compareTo(fetchBalance(priyaToken)));
        assertEquals(0, new BigDecimal("9940.00").compareTo(fetchBalance(vikramToken)));
        assertEquals(0, new BigDecimal("460.00").compareTo(fetchBalance(arunToken)));

        // 6. Delete Split (v3 -> v4) refunds remaining ₹60 to Priya and ₹60 to Vikram = ₹120 total
        Map<String, Object> deleteRes = callApi(
            HttpMethod.POST,
            "/splits/" + splitId + "/delete",
            arunToken,
            Map.of("pin", "1234"),
            UUID.randomUUID().toString()
        );
        Map<String, Object> splitV4 = (Map<String, Object>) deleteRes.get("data");
        assertEquals("DELETED", splitV4.get("status"));
        assertEquals(0, new BigDecimal("10000.00").compareTo(fetchBalance(priyaToken)));
        assertEquals(0, new BigDecimal("10000.00").compareTo(fetchBalance(vikramToken)));
        assertEquals(0, new BigDecimal("340.00").compareTo(fetchBalance(arunToken)));

        // Direct QR/Scan & Pay P2P transfer triggers real-time notification:created WebSocket push to recipient
        priyaEvents.clear();
        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            arunToken,
            Map.of("recipientIdentifier", "9111111102", "amount", 10.00, "pin", "1234", "note", "Snack", "paymentMethod", "SCAN_PAY"),
            UUID.randomUUID().toString()
        );
        boolean priyaGotP2pNotif = false;
        for (int i = 0; i < 4; i++) {
            Map<String, Object> evt = priyaEvents.poll(2, TimeUnit.SECONDS);
            if (evt == null) break;
            if ("notification:created".equals(evt.get("event"))) {
                Map<String, Object> payload = (Map<String, Object>) evt.get("payload");
                assertEquals("P2P_RECEIVED", payload.get("type"));
                assertTrue(String.valueOf(payload.get("message")).contains("10.00"));
                priyaGotP2pNotif = true;
            }
        }
        assertTrue(priyaGotP2pNotif);

        // 7. OTP Login & Logout flow
        Map<String, Object> loginOtpRes = callApi(
            HttpMethod.POST,
            "/auth/otp/request",
            null,
            Map.of("phone", "9111111101", "purpose", "LOGIN"),
            null
        );
        String loginOtp = (String) ((Map<String, Object>) loginOtpRes.get("data")).get("demoOtp");
        assertNotNull(loginOtp);

        RestClientResponseException badOtpEx = callApiExpectingError(
            HttpMethod.POST,
            "/auth/otp/verify-login",
            null,
            Map.of("phone", "9111111101", "otp", "000000", "pin", "1234"),
            null
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), badOtpEx.getStatusCode().value());

        Map<String, Object> verifiedLogin = callApi(
            HttpMethod.POST,
            "/auth/otp/verify-login",
            null,
            Map.of("phone", "9111111101", "otp", loginOtp, "pin", "1234"),
            null
        );
        assertNotNull(((Map<String, Object>) verifiedLogin.get("data")).get("token"));

        // Single-use OTP cannot be replayed
        RestClientResponseException replayedOtpEx = callApiExpectingError(
            HttpMethod.POST,
            "/auth/otp/verify-login",
            null,
            Map.of("phone", "9111111101", "otp", loginOtp, "pin", "1234"),
            null
        );
        assertEquals(HttpStatus.UNAUTHORIZED.value(), replayedOtpEx.getStatusCode().value());

        Map<String, Object> logoutRes = callApi(HttpMethod.POST, "/auth/logout", arunToken, null, null);
        assertEquals(true, logoutRes.get("success"));

        priyaWs.close();
    }

    @Test
    @SuppressWarnings("unchecked")
    void firstTimeManualTransferEnforces1ReAndReceiverVerificationWhileScanPayAndSplitsBypassIt() throws Exception {
        Map<String, Object> senderAuth = registerUser("First Sender", "9333333301", "1234");
        Map<String, Object> receiverAuth = registerUser("Trust Receiver", "9333333302", "1234");
        Map<String, Object> qrReceiverAuth = registerUser("QR Merchant", "9333333303", "1234");
        String senderToken = (String) senderAuth.get("token");
        String receiverToken = (String) receiverAuth.get("token");
        String senderId = (String) ((Map<String, Object>) senderAuth.get("user")).get("id");

        // 1. Initial trust status allows ₹1.00 manual payment
        Map<String, Object> statusBefore = callApi(
            HttpMethod.GET,
            "/transfers/trust/status?recipientIdentifier=9333333302",
            senderToken,
            null,
            null
        );
        Map<String, Object> statusData = (Map<String, Object>) statusBefore.get("data");
        assertEquals("NONE", statusData.get("trustStatus"));
        assertEquals(0, new BigDecimal("1.00").compareTo(new BigDecimal(String.valueOf(statusData.get("maxManualAmount")))));

        // 2. First manual transfer > ₹1 is rejected
        RestClientResponseException over1Re = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9333333302", "amount", 500.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.CONFLICT.value(), over1Re.getStatusCode().value());

        // 3. First ₹1.00 manual transfer succeeds and queues receiver verification
        Map<String, Object> trialRes = callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9333333302", "amount", 1.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        Map<String, Object> trialData = (Map<String, Object>) trialRes.get("data");
        assertEquals("PENDING_VERIFICATION", trialData.get("trustStatus"));

        // 4. Higher manual amount stays blocked until receiver approves
        RestClientResponseException stillPendingEx = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9333333302", "amount", 200.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.CONFLICT.value(), stillPendingEx.getStatusCode().value());

        // 5. Receiver sees pending request, rejects then verifies
        Map<String, Object> reqsRes = callApi(HttpMethod.GET, "/transfers/trust/requests", receiverToken, null, null);
        List<Map<String, Object>> reqList = (List<Map<String, Object>>) reqsRes.get("data");
        assertEquals(1, reqList.size());
        assertEquals("PENDING_VERIFICATION", reqList.get(0).get("status"));

        callApi(HttpMethod.POST, "/transfers/trust/" + senderId + "/reject", receiverToken, null, null);
        RestClientResponseException rejectedEx = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9333333302", "amount", 100.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(HttpStatus.FORBIDDEN.value(), rejectedEx.getStatusCode().value());

        callApi(HttpMethod.POST, "/transfers/trust/" + senderId + "/verify", receiverToken, null, null);
        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9333333302", "amount", 4500.00, "pin", "1234"),
            UUID.randomUUID().toString()
        );
        assertEquals(0, new BigDecimal("5499.00").compareTo(fetchBalance(senderToken)));

        // 6. Scan & Pay bypasses the ₹1 cap on the very first transfer to a brand-new user
        String qrPhone = String.valueOf(((Map<String, Object>) qrReceiverAuth.get("user")).get("phone"));
        callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of(
                "recipientIdentifier", qrPhone,
                "amount", 2500.00,
                "pin", "1234",
                "paymentMethod", "SCAN_PAY"
            ),
            UUID.randomUUID().toString()
        );
        assertEquals(0, new BigDecimal("2999.00").compareTo(fetchBalance(senderToken)));
    }

    @Test
    @SuppressWarnings("unchecked")
    void idempotencyAndConcurrencyPreventDoubleSpendAndNegativeBalance() throws Exception {
        Map<String, Object> senderAuth = registerUser("Race Sender", "9222222201", "1234");
        registerUser("Race Receiver", "9222222202", "1234");
        String senderToken = (String) senderAuth.get("token");

        // Idempotency replay test (Scan & Pay)
        String key = "idem-" + UUID.randomUUID();
        Map<String, Object> first = callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9222222202", "amount", 500.00, "pin", "1234", "note", "Idem", "paymentMethod", "SCAN_PAY"),
            key
        );
        Map<String, Object> replay = callApi(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9222222202", "amount", 500.00, "pin", "1234", "note", "Idem", "paymentMethod", "SCAN_PAY"),
            key
        );
        assertEquals(
            ((Map<String, Object>) first.get("data")).get("txGroupId"),
            ((Map<String, Object>) replay.get("data")).get("txGroupId")
        );
        assertEquals(0, new BigDecimal("9500.00").compareTo(fetchBalance(senderToken)));

        // Reused idempotency key with different payload -> 422
        RestClientResponseException reusedEx = callApiExpectingError(
            HttpMethod.POST,
            "/transfers/p2p",
            senderToken,
            Map.of("recipientIdentifier", "9222222202", "amount", 999.00, "pin", "1234", "note", "Changed", "paymentMethod", "SCAN_PAY"),
            key
        );
        assertEquals(HttpStatus.UNPROCESSABLE_CONTENT.value(), reusedEx.getStatusCode().value());

        // Concurrent P2P race test: 6 threads try to send ₹3,000 each out of ₹9,500 remaining
        int threads = 6;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Boolean>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            Callable<Boolean> task = () -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                try {
                    callApi(
                        HttpMethod.POST,
                        "/transfers/p2p",
                        senderToken,
                        Map.of("recipientIdentifier", "9222222202", "amount", 3000.00, "pin", "1234", "paymentMethod", "SCAN_PAY"),
                        UUID.randomUUID().toString()
                    );
                    return true;
                } catch (RestClientResponseException ex) {
                    return false;
                }
            };
            futures.add(pool.submit(task));
        }

        assertTrue(ready.await(5, TimeUnit.SECONDS));
        go.countDown();

        int successes = 0;
        for (Future<Boolean> f : futures) {
            if (Boolean.TRUE.equals(f.get(10, TimeUnit.SECONDS))) {
                successes++;
            }
        }
        pool.shutdownNow();

        assertEquals(3, successes);
        assertEquals(0, new BigDecimal("500.00").compareTo(fetchBalance(senderToken)));
    }
}

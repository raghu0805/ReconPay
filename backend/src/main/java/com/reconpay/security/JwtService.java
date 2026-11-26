package com.reconpay.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
public class JwtService {

    private static final String HEADER_JSON = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
    private static final String TOKEN_TYPE_SESSION = "session";
    private static final String TOKEN_TYPE_ACTION = "action";
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    public record ActionTokenClaims(String phone, String name) {}

    private final JwtProperties properties;
    private final ObjectMapper objectMapper;

    public JwtService(JwtProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public String issueToken(AuthenticatedUser user) {
        long now = Instant.now().getEpochSecond();
        long exp = now + properties.getTtlSeconds();
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("typ", TOKEN_TYPE_SESSION);
        claims.put("sub", user.id());
        claims.put("phone", user.phone());
        claims.put("upiId", user.upiId());
        claims.put("iat", now);
        claims.put("exp", exp);
        return encodeJwt(claims);
    }

    public String issueActionToken(String scope, String phone, String name, long ttlSeconds) {
        long now = Instant.now().getEpochSecond();
        long exp = now + ttlSeconds;
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("typ", TOKEN_TYPE_ACTION);
        claims.put("scope", scope);
        claims.put("phone", phone);
        claims.put("name", name != null ? name : "");
        claims.put("iat", now);
        claims.put("exp", exp);
        return encodeJwt(claims);
    }

    public Optional<AuthenticatedUser> verifyToken(String token) {
        Optional<Map<String, Object>> verified = verifySignatureAndExpiry(token);
        if (verified.isEmpty()) {
            return Optional.empty();
        }
        Map<String, Object> claims = verified.get();
        String typ = asString(claims.get("typ"));
        if (typ != null && !TOKEN_TYPE_SESSION.equals(typ)) {
            return Optional.empty();
        }

        String sub = asString(claims.get("sub"));
        String phone = asString(claims.get("phone"));
        String upiId = asString(claims.get("upiId"));
        if (sub == null || phone == null || upiId == null) {
            return Optional.empty();
        }
        return Optional.of(new AuthenticatedUser(sub, phone, upiId));
    }

    public Optional<ActionTokenClaims> verifyActionToken(String token, String expectedScope) {
        Optional<Map<String, Object>> verified = verifySignatureAndExpiry(token);
        if (verified.isEmpty()) {
            return Optional.empty();
        }
        Map<String, Object> claims = verified.get();
        if (!TOKEN_TYPE_ACTION.equals(asString(claims.get("typ")))) {
            return Optional.empty();
        }
        if (!expectedScope.equals(asString(claims.get("scope")))) {
            return Optional.empty();
        }
        String phone = asString(claims.get("phone"));
        if (phone == null) {
            return Optional.empty();
        }
        String name = claims.get("name") instanceof String s ? s : "";
        return Optional.of(new ActionTokenClaims(phone, name));
    }

    private String encodeJwt(Map<String, Object> claims) {
        try {
            String headerB64 = base64Url(HEADER_JSON.getBytes(StandardCharsets.UTF_8));
            String payloadB64 = base64Url(objectMapper.writeValueAsBytes(claims));
            String signingInput = headerB64 + "." + payloadB64;
            String sigB64 = sign(signingInput);
            return signingInput + "." + sigB64;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to issue JWT", ex);
        }
    }

    private Optional<Map<String, Object>> verifySignatureAndExpiry(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return Optional.empty();
        }
        try {
            String signingInput = parts[0] + "." + parts[1];
            String expectedSig = sign(signingInput);
            if (!MessageDigest.isEqual(
                expectedSig.getBytes(StandardCharsets.UTF_8),
                parts[2].getBytes(StandardCharsets.UTF_8)
            )) {
                return Optional.empty();
            }

            byte[] payloadBytes = Base64.getUrlDecoder().decode(parts[1]);
            Map<String, Object> claims = objectMapper.readValue(payloadBytes, MAP_TYPE);

            Object expObj = claims.get("exp");
            if (!(expObj instanceof Number expNum)) {
                return Optional.empty();
            }
            if (Instant.now().getEpochSecond() >= expNum.longValue()) {
                return Optional.empty();
            }
            return Optional.of(claims);
        } catch (Exception ex) {
            return Optional.empty();
        }
    }

    private String sign(String input) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        byte[] keyBytes = properties.getSecret().getBytes(StandardCharsets.UTF_8);
        mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
        return base64Url(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
    }

    private static String base64Url(byte[] data) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private static String asString(Object val) {
        return val instanceof String s && !s.isBlank() ? s : null;
    }
}

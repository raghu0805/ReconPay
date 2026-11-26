package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.domain.enums.OtpPurpose;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Dispatches OTP verification messages through the configured or auto-detected provider:
 * - traccar (open-source Android SIM Gateway over Cloud FCM or local Wi-Fi via {"to","message"})
 * - httpsms (Android SIM bridge via https://api.httpsms.com/v1/messages/send)
 * - twilio (Programmable SMS REST API via From number or MessagingServiceSid)
 * - fast2sms (India +91 SMS gateway via https://www.fast2sms.com/dev/bulkV2)
 * - textbelt (Single-key REST SMS gateway via https://textbelt.com/text)
 * - webhook (generic HTTP JSON SMS gateway)
 * - console (fallback when no SMS credentials are configured: prints OTP to server logs)
 */
@Component
public class ConfiguredOtpMessageSender implements OtpMessageSender {

    private static final Logger log = LoggerFactory.getLogger(ConfiguredOtpMessageSender.class);
    private static final String DEFAULT_HTTPSMS_API_URL = "https://api.httpsms.com/v1/messages/send";
    private static final String DEFAULT_FAST2SMS_API_URL = "https://www.fast2sms.com/dev/bulkV2";
    private static final String DEFAULT_TEXTBELT_API_URL = "https://textbelt.com/text";
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String provider;
    private final String countryCode;
    private final String traccarUrl;
    private final String traccarApiKey;
    private final String traccarFallbackUrl;
    private final String traccarFallbackKey;
    private final String traccarSlot;
    private final String twilioAccountSid;
    private final String twilioAuthToken;
    private final String twilioFromNumber;
    private final String twilioMessagingServiceSid;
    private final String httpsmsApiUrl;
    private final String httpsmsApiKey;
    private final String httpsmsFromNumber;
    private final String fast2smsApiUrl;
    private final String fast2smsApiKey;
    private final String fast2smsRoute;
    private final String fast2smsSenderId;
    private final String fast2smsTemplateId;
    private final String textbeltApiUrl;
    private final String textbeltApiKey;
    private final String webhookUrl;
    private final String webhookAuthHeader;

    public ConfiguredOtpMessageSender(
        ObjectMapper objectMapper,
        String provider,
        String countryCode,
        String twilioAccountSid,
        String twilioAuthToken,
        String twilioFromNumber,
        String httpsmsApiUrl,
        String httpsmsApiKey,
        String httpsmsFromNumber,
        String webhookUrl,
        String webhookAuthHeader
    ) {
        this(
            objectMapper,
            provider,
            countryCode,
            "",
            "",
            "",
            "",
            "",
            twilioAccountSid,
            twilioAuthToken,
            twilioFromNumber,
            "",
            httpsmsApiUrl,
            httpsmsApiKey,
            httpsmsFromNumber,
            DEFAULT_FAST2SMS_API_URL,
            "",
            "q",
            "",
            "",
            DEFAULT_TEXTBELT_API_URL,
            "",
            webhookUrl,
            webhookAuthHeader
        );
    }

    public ConfiguredOtpMessageSender(
        ObjectMapper objectMapper,
        String provider,
        String countryCode,
        String traccarUrl,
        String traccarApiKey,
        String traccarSlot,
        String twilioAccountSid,
        String twilioAuthToken,
        String twilioFromNumber,
        String twilioMessagingServiceSid,
        String httpsmsApiUrl,
        String httpsmsApiKey,
        String httpsmsFromNumber,
        String fast2smsApiUrl,
        String fast2smsApiKey,
        String fast2smsRoute,
        String fast2smsSenderId,
        String fast2smsTemplateId,
        String textbeltApiUrl,
        String textbeltApiKey,
        String webhookUrl,
        String webhookAuthHeader
    ) {
        this(
            objectMapper,
            provider,
            countryCode,
            traccarUrl,
            traccarApiKey,
            "",
            "",
            traccarSlot,
            twilioAccountSid,
            twilioAuthToken,
            twilioFromNumber,
            twilioMessagingServiceSid,
            httpsmsApiUrl,
            httpsmsApiKey,
            httpsmsFromNumber,
            fast2smsApiUrl,
            fast2smsApiKey,
            fast2smsRoute,
            fast2smsSenderId,
            fast2smsTemplateId,
            textbeltApiUrl,
            textbeltApiKey,
            webhookUrl,
            webhookAuthHeader
        );
    }

    @Autowired
    public ConfiguredOtpMessageSender(
        ObjectMapper objectMapper,
        @Value("${reconpay.otp.provider:auto}") String provider,
        @Value("${reconpay.otp.country-code:+91}") String countryCode,
        @Value("${reconpay.otp.traccar.url:}") String traccarUrl,
        @Value("${reconpay.otp.traccar.api-key:}") String traccarApiKey,
        @Value("${reconpay.otp.traccar.fallback-url:}") String traccarFallbackUrl,
        @Value("${reconpay.otp.traccar.fallback-key:}") String traccarFallbackKey,
        @Value("${reconpay.otp.traccar.slot:}") String traccarSlot,
        @Value("${reconpay.otp.twilio.account-sid:}") String twilioAccountSid,
        @Value("${reconpay.otp.twilio.auth-token:}") String twilioAuthToken,
        @Value("${reconpay.otp.twilio.from-number:}") String twilioFromNumber,
        @Value("${reconpay.otp.twilio.messaging-service-sid:}") String twilioMessagingServiceSid,
        @Value("${reconpay.otp.httpsms.api-url:" + DEFAULT_HTTPSMS_API_URL + "}") String httpsmsApiUrl,
        @Value("${reconpay.otp.httpsms.api-key:}") String httpsmsApiKey,
        @Value("${reconpay.otp.httpsms.from-number:}") String httpsmsFromNumber,
        @Value("${reconpay.otp.fast2sms.api-url:" + DEFAULT_FAST2SMS_API_URL + "}") String fast2smsApiUrl,
        @Value("${reconpay.otp.fast2sms.api-key:}") String fast2smsApiKey,
        @Value("${reconpay.otp.fast2sms.route:q}") String fast2smsRoute,
        @Value("${reconpay.otp.fast2sms.sender-id:}") String fast2smsSenderId,
        @Value("${reconpay.otp.fast2sms.template-id:}") String fast2smsTemplateId,
        @Value("${reconpay.otp.textbelt.api-url:" + DEFAULT_TEXTBELT_API_URL + "}") String textbeltApiUrl,
        @Value("${reconpay.otp.textbelt.api-key:}") String textbeltApiKey,
        @Value("${reconpay.otp.webhook.url:}") String webhookUrl,
        @Value("${reconpay.otp.webhook.auth-header:}") String webhookAuthHeader
    ) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
        this.countryCode = normalizeCountryCode(countryCode);
        this.traccarUrl = safeTrim(traccarUrl);
        this.traccarApiKey = safeTrim(traccarApiKey);
        this.traccarFallbackUrl = safeTrim(traccarFallbackUrl);
        this.traccarFallbackKey = safeTrim(traccarFallbackKey);
        this.traccarSlot = safeTrim(traccarSlot);
        this.twilioAccountSid = safeTrim(twilioAccountSid);
        this.twilioAuthToken = safeTrim(twilioAuthToken);
        this.twilioFromNumber = safeTrim(twilioFromNumber);
        this.twilioMessagingServiceSid = safeTrim(twilioMessagingServiceSid);
        this.httpsmsApiUrl = fallbackIfBlank(httpsmsApiUrl, DEFAULT_HTTPSMS_API_URL);
        this.httpsmsApiKey = safeTrim(httpsmsApiKey);
        this.httpsmsFromNumber = safeTrim(httpsmsFromNumber);
        this.fast2smsApiUrl = fallbackIfBlank(fast2smsApiUrl, DEFAULT_FAST2SMS_API_URL);
        this.fast2smsApiKey = safeTrim(fast2smsApiKey);
        this.fast2smsRoute = fallbackIfBlank(fast2smsRoute, "q").toLowerCase(Locale.ROOT);
        this.fast2smsSenderId = safeTrim(fast2smsSenderId);
        this.fast2smsTemplateId = safeTrim(fast2smsTemplateId);
        this.textbeltApiUrl = fallbackIfBlank(textbeltApiUrl, DEFAULT_TEXTBELT_API_URL);
        this.textbeltApiKey = safeTrim(textbeltApiKey);
        this.webhookUrl = safeTrim(webhookUrl);
        this.webhookAuthHeader = safeTrim(webhookAuthHeader);
        this.provider = resolveProvider(provider);

        if ("console".equals(this.provider)) {
            log.warn(
                "OTP provider is CONSOLE_SMS (server logs only). Configure TRACCAR_SMS_URL + TRACCAR_SMS_KEY, HTTPSMS_API_KEY + HTTPSMS_FROM_NUMBER, TWILIO_*, FAST2SMS_API_KEY, or TEXTBELT_API_KEY in backend/.env to deliver real phone SMS."
            );
        } else {
            log.info("OTP delivery provider active: {} (channel={})", this.provider, providerName());
        }
    }

    @Override
    public String providerName() {
        return switch (provider) {
            case "traccar", "twilio", "httpsms", "fast2sms", "textbelt" -> "SMS";
            case "webhook" -> "MESSAGE";
            default -> "CONSOLE_SMS";
        };
    }

    public String resolvedProvider() {
        return provider;
    }

    @Override
    public void sendOtp(String phone, OtpPurpose purpose, String code, long ttlSeconds) {
        String message = formatSmsBody(purpose, code, ttlSeconds);
        String recipientE164 = toE164(phone);
        switch (provider) {
            case "traccar" -> sendViaTraccar(recipientE164, message);
            case "httpsms" -> sendViaHttpsms(recipientE164, message);
            case "twilio" -> sendViaTwilio(recipientE164, message);
            case "fast2sms" -> sendViaFast2Sms(phone, code, message);
            case "textbelt" -> sendViaTextbelt(recipientE164, message);
            case "webhook" -> sendViaWebhook(phone, recipientE164, purpose, code, message, ttlSeconds);
            default -> sendToBackendConsole(recipientE164, purpose, message);
        }
    }

    private void sendToBackendConsole(String recipientE164, OtpPurpose purpose, String message) {
        log.info(
            "\n================ RECONPAY SMS MESSAGE ================\n"
                + "To      : {}\n"
                + "Purpose : {}\n"
                + "Message : {}\n"
                + "======================================================",
            recipientE164,
            purpose,
            message
        );
    }

    private void sendViaTraccar(String toE164, String message) {
        if (traccarUrl.isEmpty() || traccarApiKey.isEmpty()) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "Traccar SMS Gateway settings are missing. Set TRACCAR_SMS_URL and TRACCAR_SMS_KEY."
            );
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("to", toE164);
        body.put("message", message);
        if (!traccarSlot.isEmpty()) {
            try {
                body.put("slot", Integer.parseInt(traccarSlot));
            } catch (NumberFormatException ignored) {
                throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "SMS_PROVIDER_UNCONFIGURED",
                    "TRACCAR_SMS_SLOT must be 0 or 1"
                );
            }
        }

        String json = objectMapper.writeValueAsString(body);
        try {
            sendTraccarRequest(traccarUrl, traccarApiKey, json, tail4(toE164));
        } catch (ApiException primaryEx) {
            if (!traccarFallbackUrl.isEmpty() && !traccarFallbackKey.isEmpty()) {
                log.warn(
                    "Primary Traccar SMS endpoint ({}) failed ({}); attempting fallback gateway {}",
                    traccarUrl,
                    primaryEx.getMessage(),
                    traccarFallbackUrl
                );
                sendTraccarRequest(traccarFallbackUrl, traccarFallbackKey, json, tail4(toE164));
                return;
            }
            throw primaryEx;
        }
    }

    private void sendTraccarRequest(String url, String apiKey, String json, String recipientTail) {
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
            .timeout(Duration.ofSeconds(12))
            .header("Authorization", apiKey)
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json))
            .build();

        String responseBody = executeSmsRequest(request, "Traccar SMS Gateway", recipientTail, true);
        if (responseBody != null && !responseBody.isBlank()) {
            try {
                Map<String, Object> parsed = objectMapper.readValue(responseBody, MAP_TYPE);
                Object successCount = parsed.get("successCount");
                Object failureCount = parsed.get("failureCount");
                if (successCount instanceof Number sc && failureCount instanceof Number fc
                    && sc.intValue() <= 0 && fc.intValue() > 0) {
                    String errDetail = extractTraccarFailureDetail(parsed);
                    throw new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        "OTP_DELIVERY_FAILED",
                        errDetail.isEmpty()
                            ? "Traccar cloud relay failed to deliver push to gateway device"
                            : "Traccar cloud relay error: " + errDetail
                    );
                }
            } catch (ApiException ex) {
                throw ex;
            } catch (Exception ignored) {
                // Local endpoint may return plain text or minimal JSON
            }
        }
    }

    @SuppressWarnings("unchecked")
    private String extractTraccarFailureDetail(Map<String, Object> parsed) {
        Object responsesObj = parsed.get("responses");
        if (responsesObj instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    Object errorObj = map.get("error");
                    if (errorObj instanceof Map<?, ?> errMap && errMap.get("message") != null) {
                        return String.valueOf(errMap.get("message"));
                    }
                    if (map.get("error") != null) {
                        return String.valueOf(map.get("error"));
                    }
                }
            }
        }
        return "";
    }

    private void sendViaHttpsms(String toE164, String message) {
        if (httpsmsApiKey.isEmpty() || httpsmsFromNumber.isEmpty()) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "httpSMS credentials are missing. Set HTTPSMS_API_KEY and HTTPSMS_FROM_NUMBER."
            );
        }

        String json = objectMapper.writeValueAsString(
            Map.of(
                "from", toE164(httpsmsFromNumber),
                "to", toE164,
                "content", message
            )
        );
        HttpRequest request = HttpRequest.newBuilder(URI.create(httpsmsApiUrl))
            .timeout(Duration.ofSeconds(12))
            .header("x-api-key", httpsmsApiKey)
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json))
            .build();

        executeSmsRequest(request, "httpSMS", tail4(toE164), false);
    }

    private void sendViaTwilio(String toE164, String message) {
        String messagingSid = !twilioMessagingServiceSid.isEmpty()
            ? twilioMessagingServiceSid
            : (twilioFromNumber.startsWith("MG") ? twilioFromNumber : "");
        String fromParam = messagingSid.isEmpty() ? twilioFromNumber : "";

        if (twilioAccountSid.isEmpty() || twilioAuthToken.isEmpty() || (fromParam.isEmpty() && messagingSid.isEmpty())) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "Twilio SMS credentials are missing. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or TWILIO_MESSAGING_SERVICE_SID)."
            );
        }

        String senderPart = !messagingSid.isEmpty()
            ? "MessagingServiceSid=" + urlEncode(messagingSid)
            : "From=" + urlEncode(fromParam);
        String form = "To=" + urlEncode(toE164)
            + "&" + senderPart
            + "&Body=" + urlEncode(message);
        String basicAuth = Base64.getEncoder().encodeToString(
            (twilioAccountSid + ":" + twilioAuthToken).getBytes(StandardCharsets.UTF_8)
        );
        URI endpoint = URI.create(
            "https://api.twilio.com/2010-04-01/Accounts/" + urlEncode(twilioAccountSid) + "/Messages.json"
        );

        HttpRequest request = HttpRequest.newBuilder(endpoint)
            .timeout(Duration.ofSeconds(10))
            .header("Authorization", "Basic " + basicAuth)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();

        executeSmsRequest(request, "Twilio", tail4(toE164), false);
    }

    private void sendViaFast2Sms(String rawPhone, String code, String message) {
        if (fast2smsApiKey.isEmpty()) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "Fast2SMS API key is missing. Set FAST2SMS_API_KEY."
            );
        }

        String digits10 = toNational10Digits(rawPhone);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("route", fast2smsRoute);
        body.put("numbers", digits10);
        if ("otp".equals(fast2smsRoute)) {
            body.put("variables_values", code);
        } else if ("dlt".equals(fast2smsRoute) && !fast2smsSenderId.isEmpty() && !fast2smsTemplateId.isEmpty()) {
            body.put("sender_id", fast2smsSenderId);
            body.put("message", fast2smsTemplateId);
            body.put("variables_values", code);
        } else {
            body.put("language", "english");
            body.put("flash", 0);
            body.put("message", message);
        }

        String json = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder(URI.create(fast2smsApiUrl))
            .timeout(Duration.ofSeconds(10))
            .header("authorization", fast2smsApiKey)
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json))
            .build();

        executeSmsRequest(request, "Fast2SMS", tail4(digits10), true);
    }

    private void sendViaTextbelt(String toE164, String message) {
        if (textbeltApiKey.isEmpty()) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "Textbelt API key is missing. Set TEXTBELT_API_KEY."
            );
        }

        String form = "phone=" + urlEncode(toE164)
            + "&message=" + urlEncode(message)
            + "&key=" + urlEncode(textbeltApiKey);
        HttpRequest request = HttpRequest.newBuilder(URI.create(textbeltApiUrl))
            .timeout(Duration.ofSeconds(10))
            .header("Accept", "application/json")
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();

        executeSmsRequest(request, "Textbelt", tail4(toE164), true);
    }

    private void sendViaWebhook(
        String phone,
        String e164Phone,
        OtpPurpose purpose,
        String code,
        String message,
        long ttlSeconds
    ) {
        if (webhookUrl.isEmpty()) {
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "SMS_PROVIDER_UNCONFIGURED",
                "OTP messaging webhook URL is missing. Set RECONPAY_OTP_WEBHOOK_URL."
            );
        }

        String json = objectMapper.writeValueAsString(
            Map.of(
                "phone", phone,
                "e164Phone", e164Phone,
                "purpose", purpose.name(),
                "message", message,
                "otp", code,
                "ttlSeconds", ttlSeconds
            )
        );
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(webhookUrl))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/json");
        if (!webhookAuthHeader.isEmpty()) {
            builder.header("Authorization", webhookAuthHeader);
        }

        executeSmsRequest(builder.POST(HttpRequest.BodyPublishers.ofString(json)).build(), "webhook", tail4(phone), false);
    }

    private String executeSmsRequest(
        HttpRequest request,
        String providerLabel,
        String recipientTail,
        boolean checkJsonSuccessFlag
    ) {
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                String providerDetail = extractGatewayError(response.body());
                log.error(
                    "{} SMS dispatch failed with HTTP status {}: {}",
                    providerLabel,
                    response.statusCode(),
                    providerDetail
                );
                throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "OTP_DELIVERY_FAILED",
                    providerDetail.isEmpty()
                        ? "Failed to deliver verification SMS via " + providerLabel
                        : providerLabel + " SMS error: " + providerDetail
                );
            }
            if (checkJsonSuccessFlag && response.body() != null && !response.body().isBlank()) {
                try {
                    Map<String, Object> parsed = objectMapper.readValue(response.body(), MAP_TYPE);
                    Object okFlag = parsed.containsKey("success") ? parsed.get("success") : parsed.get("return");
                    if (Boolean.FALSE.equals(okFlag)) {
                        String detail = extractGatewayError(response.body());
                        log.error("{} rejected SMS request: {}", providerLabel, detail);
                        throw new ApiException(
                            HttpStatus.BAD_GATEWAY,
                            "OTP_DELIVERY_FAILED",
                            detail.isEmpty()
                                ? providerLabel + " rejected SMS delivery"
                                : providerLabel + " SMS error: " + detail
                        );
                    }
                } catch (ApiException ex) {
                    throw ex;
                } catch (Exception ignored) {
                    // Non-JSON 2xx response accepted
                }
            }
            log.info("Dispatched OTP via {} SMS to phone ending {}", providerLabel, recipientTail);
            return response.body();
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            log.error("{} SMS dispatch error: {}", providerLabel, ex.getMessage());
            throw new ApiException(
                HttpStatus.BAD_GATEWAY,
                "OTP_DELIVERY_FAILED",
                "Failed to connect to " + providerLabel + " SMS service"
            );
        }
    }

    private String extractGatewayError(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        try {
            Map<String, Object> parsed = objectMapper.readValue(body, MAP_TYPE);
            for (String key : new String[]{"message", "error", "detail"}) {
                Object val = parsed.get(key);
                if (val != null && !String.valueOf(val).isBlank()) {
                    return String.valueOf(val);
                }
            }
        } catch (Exception ignored) {
            // Fall back to sanitized snippet
        }
        String trimmed = body.trim().replaceAll("\\s+", " ");
        return trimmed.length() > 140 ? trimmed.substring(0, 140) : trimmed;
    }

    private String formatSmsBody(OtpPurpose purpose, String code, long ttlSeconds) {
        long minutes = Math.max(1, ttlSeconds / 60);
        String action = switch (purpose) {
            case REGISTER -> "wallet registration";
            case RESET_PIN -> "UPI PIN reset";
            case LOGIN -> "wallet sign-in";
        };
        return String.format(
            "Your ReconPay OTP for %s is %s. Valid for %d minutes. Do not share this code with anyone.",
            action,
            code,
            minutes
        );
    }

    private String toE164(String phone) {
        String cleaned = safeTrim(phone).replaceAll("[\\s\\-()]", "");
        if (cleaned.startsWith("+")) {
            return cleaned;
        }
        if (cleaned.startsWith("00")) {
            return "+" + cleaned.substring(2);
        }
        if (cleaned.startsWith("0") && cleaned.length() == 11) {
            return countryCode + cleaned.substring(1);
        }
        return countryCode + cleaned;
    }

    private String toNational10Digits(String phone) {
        String digits = safeTrim(phone).replaceAll("\\D", "");
        if (digits.length() > 10 && digits.startsWith("91")) {
            digits = digits.substring(digits.length() - 10);
        } else if (digits.length() == 11 && digits.startsWith("0")) {
            digits = digits.substring(1);
        }
        return digits;
    }

    private String resolveProvider(String raw) {
        String value = safeTrim(raw).toLowerCase(Locale.ROOT);
        if ("traccar".equals(value)
            || "httpsms".equals(value)
            || "twilio".equals(value)
            || "fast2sms".equals(value)
            || "textbelt".equals(value)
            || "webhook".equals(value)
            || "console".equals(value)) {
            return value;
        }
        if (!traccarUrl.isEmpty() && !traccarApiKey.isEmpty()) {
            return "traccar";
        }
        if (!httpsmsApiKey.isEmpty() && !httpsmsFromNumber.isEmpty()) {
            return "httpsms";
        }
        if (!twilioAccountSid.isEmpty()
            && !twilioAuthToken.isEmpty()
            && (!twilioFromNumber.isEmpty() || !twilioMessagingServiceSid.isEmpty())) {
            return "twilio";
        }
        if (!fast2smsApiKey.isEmpty()) {
            return "fast2sms";
        }
        if (!textbeltApiKey.isEmpty()) {
            return "textbelt";
        }
        if (!webhookUrl.isEmpty()) {
            return "webhook";
        }
        return "console";
    }

    private static String normalizeCountryCode(String code) {
        String cleaned = safeTrim(code);
        if (cleaned.isEmpty()) {
            return "+91";
        }
        return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
    }

    private static String fallbackIfBlank(String value, String fallback) {
        String trimmed = safeTrim(value);
        return trimmed.isEmpty() ? fallback : trimmed;
    }

    private static String safeTrim(String value) {
        return value == null ? "" : value.trim();
    }

    private static String tail4(String value) {
        return value != null && value.length() >= 4 ? value.substring(value.length() - 4) : value;
    }

    private static String urlEncode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}

package com.reconpay.config;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Normalizes standard PostgreSQL URIs (e.g. Neon/Render {@code postgresql://user:pass@host/db?sslmode=require&channel_binding=require})
 * into Spring Boot's JDBC {@code jdbc:postgresql://...} format with separated credentials and pgjdbc query keys.
 */
public final class DatabaseUrlNormalizer {

    public record NormalizedDbProperties(
        String jdbcUrl,
        String username,
        String password,
        String driverClassName
    ) {}

    private static final String PROPERTY_SOURCE_NAME = "reconpayNormalizedDatabaseUrl";

    private DatabaseUrlNormalizer() {}

    public static void apply(ConfigurableEnvironment environment) {
        String existingSpringUrl = environment.getProperty("spring.datasource.url", "");
        if (existingSpringUrl.startsWith("jdbc:h2:")) {
            return;
        }

        String rawUrl = firstNonBlank(
            environment.getProperty("DB_URL"),
            environment.getProperty("DATABASE_URL"),
            existingSpringUrl
        );
        if (rawUrl == null) {
            return;
        }

        NormalizedDbProperties normalized = normalize(
            rawUrl,
            environment.getProperty("DB_USER"),
            environment.getProperty("DB_PASSWORD")
        );
        if (normalized == null) {
            return;
        }

        Map<String, Object> overrides = new LinkedHashMap<>();
        overrides.put("spring.datasource.url", normalized.jdbcUrl());
        if (normalized.driverClassName() != null) {
            overrides.put("spring.datasource.driver-class-name", normalized.driverClassName());
        }
        if (normalized.username() != null) {
            overrides.put("spring.datasource.username", normalized.username());
        }
        if (normalized.password() != null) {
            overrides.put("spring.datasource.password", normalized.password());
        }
        environment.getPropertySources().addFirst(new MapPropertySource(PROPERTY_SOURCE_NAME, overrides));
    }

    public static NormalizedDbProperties normalize(
        String rawUrl,
        String explicitUser,
        String explicitPassword
    ) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        String trimmed = rawUrl.trim();
        if (trimmed.startsWith("jdbc:postgresql://")) {
            String fixed = rewriteQueryParamsInJdbcUrl(trimmed);
            return new NormalizedDbProperties(
                fixed,
                blankToNull(explicitUser),
                blankToNull(explicitPassword),
                "org.postgresql.Driver"
            );
        }

        if (!trimmed.startsWith("postgresql://") && !trimmed.startsWith("postgres://")) {
            return null;
        }

        String canonicalScheme = trimmed.startsWith("postgres://")
            ? "postgresql://" + trimmed.substring("postgres://".length())
            : trimmed;
        URI uri = URI.create(canonicalScheme);

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("PostgreSQL URI is missing a valid host");
        }
        StringBuilder jdbc = new StringBuilder("jdbc:postgresql://").append(host);
        if (uri.getPort() > 0) {
            jdbc.append(':').append(uri.getPort());
        }
        String path = uri.getRawPath();
        jdbc.append((path == null || path.isEmpty()) ? "/postgres" : path);

        String normalizedQuery = normalizeQueryString(uri.getRawQuery());
        if (normalizedQuery != null && !normalizedQuery.isEmpty()) {
            jdbc.append('?').append(normalizedQuery);
        }

        String parsedUser = null;
        String parsedPassword = null;
        String rawUserInfo = uri.getRawUserInfo();
        if (rawUserInfo != null && !rawUserInfo.isBlank()) {
            int colon = rawUserInfo.indexOf(':');
            if (colon >= 0) {
                parsedUser = URLDecoder.decode(rawUserInfo.substring(0, colon), StandardCharsets.UTF_8);
                parsedPassword = URLDecoder.decode(rawUserInfo.substring(colon + 1), StandardCharsets.UTF_8);
            } else {
                parsedUser = URLDecoder.decode(rawUserInfo, StandardCharsets.UTF_8);
            }
        }

        String resolvedUser = firstNonBlank(explicitUser, parsedUser);
        String resolvedPassword = (explicitPassword != null && !explicitPassword.isEmpty())
            ? explicitPassword
            : parsedPassword;

        return new NormalizedDbProperties(
            jdbc.toString(),
            resolvedUser,
            resolvedPassword,
            "org.postgresql.Driver"
        );
    }

    private static String rewriteQueryParamsInJdbcUrl(String jdbcUrl) {
        int q = jdbcUrl.indexOf('?');
        if (q < 0) {
            return jdbcUrl;
        }
        String base = jdbcUrl.substring(0, q);
        String normalizedQuery = normalizeQueryString(jdbcUrl.substring(q + 1));
        return (normalizedQuery == null || normalizedQuery.isEmpty()) ? base : base + "?" + normalizedQuery;
    }

    private static String normalizeQueryString(String rawQuery) {
        if (rawQuery == null || rawQuery.isBlank()) {
            return null;
        }
        List<String> out = new ArrayList<>();
        boolean sawChannelBinding = false;
        for (String pair : rawQuery.split("&")) {
            if (pair.isEmpty()) {
                continue;
            }
            int eq = pair.indexOf('=');
            String key = eq >= 0 ? pair.substring(0, eq) : pair;
            String val = eq >= 0 ? pair.substring(eq + 1) : "";
            if ("channel_binding".equalsIgnoreCase(key) || "channelBinding".equals(key)) {
                if (!sawChannelBinding) {
                    out.add("channelBinding=" + val);
                    sawChannelBinding = true;
                }
            } else {
                out.add(pair);
            }
        }
        return String.join("&", out);
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return null;
    }

    private static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}

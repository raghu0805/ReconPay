package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
        "reconpay.demo-seed.enabled=false",
        "reconpay.cors.allowed-origins=https://*.vercel.app,https://reconpay.example.com",
        "spring.datasource.url=jdbc:h2:mem:reconpay_cors_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1"
    }
)
@ActiveProfiles("test")
class CorsConfigTest {

    @LocalServerPort
    private int port;

    @Test
    void honorsConfiguredHttpsOriginsAndBlocksUnknownOrigins() {
        RestClient client = RestClient.builder()
            .baseUrl("http://127.0.0.1:" + port)
            .build();

        ResponseEntity<Void> allowed = client.method(HttpMethod.OPTIONS)
            .uri("/api/v1/auth/demo-users")
            .header(HttpHeaders.ORIGIN, "https://reconpay-friend-test.vercel.app")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
            .exchange((req, res) -> ResponseEntity.status(res.getStatusCode())
                .headers(res.getHeaders())
                .build());

        assertEquals(HttpStatus.OK, allowed.getStatusCode());
        assertEquals(
            "https://reconpay-friend-test.vercel.app",
            allowed.getHeaders().getFirst(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN)
        );

        ResponseEntity<Void> blocked = client.method(HttpMethod.OPTIONS)
            .uri("/api/v1/auth/demo-users")
            .header(HttpHeaders.ORIGIN, "https://evil.example.com")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
            .exchange((req, res) -> ResponseEntity.status(res.getStatusCode())
                .headers(res.getHeaders())
                .build());

        assertEquals(HttpStatus.FORBIDDEN, blocked.getStatusCode());
        assertNull(blocked.getHeaders().getFirst(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }
}

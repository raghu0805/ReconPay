package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.reconpay.common.ApiException;
import com.reconpay.config.DemoSeedRunner;
import com.reconpay.dto.ReconPayDtos.AuthResponse;
import com.reconpay.dto.ReconPayDtos.DemoLoginRequest;
import com.reconpay.dto.ReconPayDtos.DemoUserResponse;
import com.reconpay.repository.UserRepository;
import com.reconpay.service.AuthService;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(
    properties = {
        "reconpay.demo-seed.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:reconpay_seed_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1"
    }
)
@ActiveProfiles("test")
class DemoSeedRunnerTest {

    @Autowired
    private DemoSeedRunner demoSeedRunner;

    @Autowired
    private AuthService authService;

    @Autowired
    private UserRepository userRepository;

    @Test
    void seedsOnlyPrasannaEswarSwaminathanAndRemainsIdempotentAcrossRestarts() {
        List<DemoUserResponse> demoUsers = authService.listDemoUsers();
        Set<String> names = demoUsers.stream().map(DemoUserResponse::name).collect(Collectors.toSet());
        Set<String> upis = demoUsers.stream().map(DemoUserResponse::upiId).collect(Collectors.toSet());

        assertEquals(3, demoUsers.size());
        assertEquals(Set.of("Prasanna", "Eswar", "Swaminathan"), names);
        assertEquals(Set.of("prasanna@reconpay", "eswar@reconpay", "swaminathan@reconpay"), upis);

        // Re-running on an already-seeded database must not duplicate users
        long countBefore = userRepository.count();
        assertEquals(3L, countBefore);
        demoSeedRunner.run();
        assertEquals(countBefore, userRepository.count());

        // Demo accounts authenticate with PIN only (zero OTP required)
        AuthResponse eswarSession = authService.demoLogin(new DemoLoginRequest("9876543216", "1234"));
        assertNotNull(eswarSession.token());
        assertEquals("Eswar", eswarSession.user().name());

        ApiException nonDemoEx = assertThrows(
            ApiException.class,
            () -> authService.demoLogin(new DemoLoginRequest("9999999999", "1234"))
        );
        assertEquals(HttpStatus.FORBIDDEN, nonDemoEx.getStatus());
    }
}

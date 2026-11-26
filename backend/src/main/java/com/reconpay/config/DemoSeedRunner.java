package com.reconpay.config;

import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.SplitType;
import com.reconpay.dto.ReconPayDtos.CreateSplitRequest;
import com.reconpay.repository.UserRepository;
import com.reconpay.service.AuthService;
import com.reconpay.service.SplitReconciliationService;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@ConditionalOnProperty(name = "reconpay.demo-seed.enabled", havingValue = "true", matchIfMissing = true)
public class DemoSeedRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoSeedRunner.class);

    public static final Set<String> ALLOWED_DEMO_PHONES = Set.of(
        "9876543215",
        "9876543216",
        "9876543217"
    );

    private record DemoUserSeed(String name, String phone, String pin, String bankLabel) {}

    private static final List<DemoUserSeed> DEFAULT_DEMO_USERS = List.of(
        new DemoUserSeed("Prasanna", "9876543215", "1234", "HDFC •••• 6208"),
        new DemoUserSeed("Eswar", "9876543216", "1234", "ICICI •••• 7419"),
        new DemoUserSeed("Swaminathan", "9876543217", "1234", "SBI •••• 8832")
    );

    private final UserRepository userRepository;
    private final AuthService authService;
    private final SplitReconciliationService splitService;
    private final TransactionTemplate transactionTemplate;

    public DemoSeedRunner(
        UserRepository userRepository,
        AuthService authService,
        SplitReconciliationService splitService,
        TransactionTemplate transactionTemplate
    ) {
        this.userRepository = userRepository;
        this.authService = authService;
        this.splitService = splitService;
        this.transactionTemplate = transactionTemplate;
    }

    @Override
    public void run(String... args) {
        boolean freshDatabase = userRepository.count() == 0;
        AtomicInteger newlyCreated = new AtomicInteger();
        Map<String, UserEntity> byPhone = new LinkedHashMap<>();

        for (DemoUserSeed seed : DEFAULT_DEMO_USERS) {
            UserEntity resolved = transactionTemplate.execute(status ->
                userRepository.findByPhone(seed.phone()).orElseGet(() -> {
                    newlyCreated.incrementAndGet();
                    return authService.createUserEntity(
                        seed.name(),
                        seed.phone(),
                        seed.pin(),
                        seed.bankLabel()
                    );
                })
            );
            if (resolved != null) {
                byPhone.put(seed.phone(), resolved);
            }
        }

        if (freshDatabase && byPhone.containsKey("9876543215")) {
            UserEntity prasanna = byPhone.get("9876543215");
            List<String> participantIds = List.of("9876543216", "9876543217").stream()
                .map(byPhone::get)
                .map(UserEntity::getId)
                .toList();

            splitService.createSplit(
                prasanna.getId(),
                new CreateSplitRequest(
                    "Dinner at Indiranagar",
                    "Team dinner split across 3",
                    SplitType.EQUAL,
                    true,
                    new BigDecimal("300.00"),
                    participantIds,
                    null
                ),
                "seed-dinner-split-v1"
            );
        }

        if (newlyCreated.get() > 0) {
            log.info(
                "Ensured {} demo ReconPay users ({} newly seeded, PIN: 1234)",
                byPhone.size(),
                newlyCreated.get()
            );
        }
    }
}

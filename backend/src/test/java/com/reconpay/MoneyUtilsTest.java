package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.reconpay.common.MoneyUtils;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MoneyUtilsTest {

    @Test
    void divideEquallyPreservesExactSumWithRemainderPaise() {
        Map<String, BigDecimal> shares = MoneyUtils.divideEqually(
            new BigDecimal("100.00"),
            List.of("u1", "u2", "u3")
        );

        assertEquals(new BigDecimal("33.34"), shares.get("u1"));
        assertEquals(new BigDecimal("33.33"), shares.get("u2"));
        assertEquals(new BigDecimal("33.33"), shares.get("u3"));

        BigDecimal sum = shares.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        assertEquals(new BigDecimal("100.00"), sum);
    }
}

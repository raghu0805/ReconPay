package com.reconpay.common;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class MoneyUtils {

    private static final BigDecimal HUNDRED = new BigDecimal("100");

    private MoneyUtils() {}

    public static BigDecimal scale(BigDecimal amount) {
        if (amount == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return amount.setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Distributes totalAmount across memberIds in exact paise (1/100th units) so
     * sum(shares) == totalAmount exactly without rounding drift.
     * Remainder paise are distributed 1 paisa at a time to non-creator participants first,
     * then creator if needed.
     */
    public static Map<String, BigDecimal> divideEqually(
        BigDecimal totalAmount,
        List<String> orderedMemberIds
    ) {
        if (orderedMemberIds == null || orderedMemberIds.isEmpty()) {
            throw new IllegalArgumentException("At least one participant is required");
        }
        BigDecimal normalized = scale(totalAmount);
        long totalPaise = normalized.multiply(HUNDRED).longValueExact();
        int count = orderedMemberIds.size();
        long basePaise = totalPaise / count;
        long remainder = totalPaise % count;

        Map<String, BigDecimal> shares = new LinkedHashMap<>();
        List<String> keys = new ArrayList<>(orderedMemberIds);
        for (int i = 0; i < keys.size(); i++) {
            long sharePaise = basePaise + (i < remainder ? 1L : 0L);
            shares.put(keys.get(i), BigDecimal.valueOf(sharePaise, 2));
        }
        return shares;
    }
}

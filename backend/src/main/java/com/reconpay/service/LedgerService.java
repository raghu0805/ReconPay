package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.common.MoneyUtils;
import com.reconpay.domain.entity.LedgerEntryEntity;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.LedgerCategory;
import com.reconpay.domain.enums.LedgerEntryType;
import com.reconpay.dto.ReconPayDtos.LedgerEntryResponse;
import com.reconpay.repository.LedgerEntryRepository;
import com.reconpay.repository.UserRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class LedgerService {

    private final LedgerEntryRepository ledgerRepository;
    private final UserRepository userRepository;
    private final RealtimeBroadcastService broadcastService;

    public LedgerService(
        LedgerEntryRepository ledgerRepository,
        UserRepository userRepository,
        RealtimeBroadcastService broadcastService
    ) {
        this.ledgerRepository = ledgerRepository;
        this.userRepository = userRepository;
        this.broadcastService = broadcastService;
    }

    public LedgerEntryEntity recordInitCredit(UserEntity user, BigDecimal amount, String txGroupId) {
        BigDecimal scaled = MoneyUtils.scale(amount);
        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setTxGroupId(txGroupId);
        entry.setUser(user);
        entry.setEntryType(LedgerEntryType.CREDIT);
        entry.setCategory(LedgerCategory.WALLET_INIT);
        entry.setAmount(scaled);
        entry.setBalanceAfter(MoneyUtils.scale(user.getBalance()));
        entry.setCounterpartyName("ReconPay Welcome Wallet");
        entry.setNote("Default starting balance");
        return ledgerRepository.save(entry);
    }

    public LedgerEntryEntity applyDebit(
        UserEntity user,
        BigDecimal amount,
        LedgerCategory category,
        String txGroupId,
        String counterpartyId,
        String counterpartyName,
        String note,
        String referenceId
    ) {
        BigDecimal scaled = MoneyUtils.scale(amount);
        BigDecimal current = MoneyUtils.scale(user.getBalance());
        BigDecimal next = current.subtract(scaled);
        if (next.compareTo(BigDecimal.ZERO) < 0) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "INSUFFICIENT_BALANCE",
                String.format(
                    "Insufficient balance: available ₹%s, required ₹%s",
                    current.toPlainString(),
                    scaled.toPlainString()
                ),
                Map.of(
                    "availableBalance", current,
                    "requiredAmount", scaled,
                    "shortfall", scaled.subtract(current)
                )
            );
        }

        user.setBalance(next);
        userRepository.save(user);

        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setTxGroupId(txGroupId);
        entry.setUser(user);
        entry.setEntryType(LedgerEntryType.DEBIT);
        entry.setCategory(category);
        entry.setAmount(scaled);
        entry.setBalanceAfter(next);
        entry.setCounterpartyId(counterpartyId);
        entry.setCounterpartyName(counterpartyName);
        entry.setNote(note);
        entry.setReferenceId(referenceId);
        LedgerEntryEntity saved = ledgerRepository.save(entry);

        broadcastService.emitAfterCommit(user.getId(), "wallet:updated", Map.of(
            "userId", user.getId(),
            "newBalance", next,
            "latestLedgerEntry", toResponse(saved)
        ));
        return saved;
    }

    public LedgerEntryEntity applyCredit(
        UserEntity user,
        BigDecimal amount,
        LedgerCategory category,
        String txGroupId,
        String counterpartyId,
        String counterpartyName,
        String note,
        String referenceId
    ) {
        BigDecimal scaled = MoneyUtils.scale(amount);
        BigDecimal next = MoneyUtils.scale(user.getBalance()).add(scaled);
        user.setBalance(next);
        userRepository.save(user);

        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setTxGroupId(txGroupId);
        entry.setUser(user);
        entry.setEntryType(LedgerEntryType.CREDIT);
        entry.setCategory(category);
        entry.setAmount(scaled);
        entry.setBalanceAfter(next);
        entry.setCounterpartyId(counterpartyId);
        entry.setCounterpartyName(counterpartyName);
        entry.setNote(note);
        entry.setReferenceId(referenceId);
        LedgerEntryEntity saved = ledgerRepository.save(entry);

        broadcastService.emitAfterCommit(user.getId(), "wallet:updated", Map.of(
            "userId", user.getId(),
            "newBalance", next,
            "latestLedgerEntry", toResponse(saved)
        ));
        return saved;
    }

    public List<LedgerEntryResponse> listForUser(String userId) {
        return ledgerRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
            .map(this::toResponse)
            .toList();
    }

    public LedgerEntryResponse toResponse(LedgerEntryEntity entity) {
        return new LedgerEntryResponse(
            entity.getId(),
            entity.getTxGroupId(),
            entity.getUser().getId(),
            entity.getEntryType(),
            entity.getCategory(),
            MoneyUtils.scale(entity.getAmount()),
            MoneyUtils.scale(entity.getBalanceAfter()),
            entity.getCounterpartyId(),
            entity.getCounterpartyName(),
            entity.getNote(),
            entity.getReferenceId(),
            entity.getCreatedAt()
        );
    }
}

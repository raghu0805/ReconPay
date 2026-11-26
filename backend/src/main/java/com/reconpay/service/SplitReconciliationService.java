package com.reconpay.service;

import com.reconpay.common.ApiException;
import com.reconpay.common.MoneyUtils;
import com.reconpay.domain.entity.SplitEntity;
import com.reconpay.domain.entity.SplitParticipantEntity;
import com.reconpay.domain.entity.SplitRevisionEntity;
import com.reconpay.domain.entity.UserEntity;
import com.reconpay.domain.enums.LedgerCategory;
import com.reconpay.domain.enums.ParticipantStatus;
import com.reconpay.domain.enums.RevisionAction;
import com.reconpay.domain.enums.SplitStatus;
import com.reconpay.domain.enums.SplitType;
import com.reconpay.dto.ReconPayDtos.CreateSplitRequest;
import com.reconpay.dto.ReconPayDtos.IncreaseSplitRequest;
import com.reconpay.dto.ReconPayDtos.PinRequest;
import com.reconpay.dto.ReconPayDtos.ReducePreviewRequest;
import com.reconpay.dto.ReconPayDtos.ReduceSplitRequest;
import com.reconpay.dto.ReconPayDtos.RefundItemResponse;
import com.reconpay.dto.ReconPayDtos.SolvencyPreviewResponse;
import com.reconpay.dto.ReconPayDtos.SplitDetailResponse;
import com.reconpay.dto.ReconPayDtos.SplitParticipantResponse;
import com.reconpay.dto.ReconPayDtos.SplitRevisionResponse;
import com.reconpay.repository.SplitParticipantRepository;
import com.reconpay.repository.SplitRepository;
import com.reconpay.repository.SplitRevisionRepository;
import com.reconpay.repository.UserRepository;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class SplitReconciliationService {

    private final SplitRepository splitRepository;
    private final SplitParticipantRepository participantRepository;
    private final SplitRevisionRepository revisionRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final PinService pinService;
    private final LedgerService ledgerService;
    private final IdempotencyService idempotencyService;
    private final RealtimeBroadcastService broadcastService;
    private final TransactionTemplate transactionTemplate;

    public SplitReconciliationService(
        SplitRepository splitRepository,
        SplitParticipantRepository participantRepository,
        SplitRevisionRepository revisionRepository,
        UserRepository userRepository,
        NotificationService notificationService,
        PinService pinService,
        LedgerService ledgerService,
        IdempotencyService idempotencyService,
        RealtimeBroadcastService broadcastService,
        PlatformTransactionManager txManager
    ) {
        this.splitRepository = splitRepository;
        this.participantRepository = participantRepository;
        this.revisionRepository = revisionRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.pinService = pinService;
        this.ledgerService = ledgerService;
        this.idempotencyService = idempotencyService;
        this.broadcastService = broadcastService;
        this.transactionTemplate = new TransactionTemplate(txManager);
    }

    @Transactional(readOnly = true)
    public List<SplitDetailResponse> listForUser(String userId) {
        List<SplitEntity> splits = splitRepository.findAllForUserOrderByUpdatedAtDesc(userId);
        if (splits.isEmpty()) {
            return List.of();
        }
        List<String> splitIds = splits.stream().map(SplitEntity::getId).toList();
        Map<String, List<SplitParticipantEntity>> participantsBySplit = participantRepository
            .findBySplitIdInWithUser(splitIds)
            .stream()
            .collect(Collectors.groupingBy(p -> p.getSplit().getId()));
        Map<String, List<SplitRevisionEntity>> revisionsBySplit = revisionRepository
            .findBySplitIdInOrderByVersionDesc(splitIds)
            .stream()
            .collect(Collectors.groupingBy(r -> r.getSplit().getId()));

        return splits.stream()
            .map(s -> toDetailResponse(
                s,
                participantsBySplit.getOrDefault(s.getId(), List.of()),
                revisionsBySplit.getOrDefault(s.getId(), List.of())
            ))
            .toList();
    }

    @Transactional(readOnly = true)
    public SplitDetailResponse getSplit(String userId, String splitId) {
        SplitEntity split = splitRepository.findByIdWithCreator(splitId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SPLIT_NOT_FOUND", "Split not found"));
        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        boolean isMember = split.getCreator().getId().equals(userId)
            || participants.stream().anyMatch(p -> p.getUser().getId().equals(userId));
        if (!isMember) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You are not a participant in this split");
        }
        List<SplitRevisionEntity> revisions = revisionRepository.findBySplitIdOrderByVersionDesc(splitId);
        return toDetailResponse(split, participants, revisions);
    }

    public SplitDetailResponse createSplit(
        String creatorId,
        CreateSplitRequest req,
        String idempotencyKey
    ) {
        return idempotencyService.execute(
            creatorId,
            "POST:/api/v1/splits",
            idempotencyKey,
            req,
            SplitDetailResponse.class,
            () -> transactionTemplate.execute(status -> doCreateSplit(creatorId, req))
        );
    }

    private SplitDetailResponse doCreateSplit(String creatorId, CreateSplitRequest req) {
        Set<String> friendIds = new LinkedHashSet<>();
        for (String id : req.participantIds()) {
            if (id != null && !id.isBlank() && !id.equals(creatorId)) {
                friendIds.add(id.trim());
            }
        }
        if (friendIds.isEmpty()) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "NO_PARTICIPANTS",
                "Select at least one friend to split with"
            );
        }

        List<String> orderedMemberIds = new ArrayList<>(friendIds);
        if (req.includeCreator()) {
            orderedMemberIds.add(creatorId);
        }

        Map<String, UserEntity> usersById = userRepository.findAllById(orderedMemberIds).stream()
            .collect(Collectors.toMap(UserEntity::getId, Function.identity()));
        if (!usersById.containsKey(creatorId)) {
            UserEntity creatorFallback = userRepository.findById(creatorId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "Creator not found"));
            usersById.put(creatorId, creatorFallback);
        }
        for (String memberId : orderedMemberIds) {
            if (!usersById.containsKey(memberId)) {
                throw new ApiException(HttpStatus.NOT_FOUND, "PARTICIPANT_NOT_FOUND", "Unknown participant: " + memberId);
            }
        }

        BigDecimal totalAmount = MoneyUtils.scale(req.totalAmount());
        Map<String, BigDecimal> shares = computeShares(
            req.splitType(),
            totalAmount,
            orderedMemberIds,
            req.customShares()
        );

        UserEntity creator = usersById.get(creatorId);
        SplitEntity split = new SplitEntity();
        split.setCreator(creator);
        split.setTitle(req.title().trim());
        split.setNote(req.note() == null || req.note().isBlank() ? null : req.note().trim());
        split.setSplitType(req.splitType());
        split.setIncludeCreator(req.includeCreator());
        split.setTotalAmount(totalAmount);
        split.setVersion(1);
        split.setStatus(SplitStatus.ACTIVE);
        SplitEntity savedSplit = splitRepository.save(split);

        List<SplitParticipantEntity> savedParticipants = new ArrayList<>();
        if (!req.includeCreator()) {
            // Creator row still tracks creator metadata with ₹0.00 share when creator isn't splitting cost
            SplitParticipantEntity creatorRow = new SplitParticipantEntity();
            creatorRow.setSplit(savedSplit);
            creatorRow.setUser(creator);
            creatorRow.setCreator(true);
            creatorRow.setShareAmount(MoneyUtils.scale(BigDecimal.ZERO));
            creatorRow.setAmountPaid(MoneyUtils.scale(BigDecimal.ZERO));
            creatorRow.setStatus(ParticipantStatus.PAID);
            savedParticipants.add(participantRepository.save(creatorRow));
        }

        for (String memberId : orderedMemberIds) {
            UserEntity member = usersById.get(memberId);
            BigDecimal share = shares.get(memberId);
            boolean isCreator = memberId.equals(creatorId);

            SplitParticipantEntity participant = new SplitParticipantEntity();
            participant.setSplit(savedSplit);
            participant.setUser(member);
            participant.setCreator(isCreator);
            participant.setShareAmount(share);
            if (isCreator || share.compareTo(BigDecimal.ZERO) == 0) {
                participant.setAmountPaid(share);
                participant.setStatus(ParticipantStatus.PAID);
            } else {
                participant.setAmountPaid(MoneyUtils.scale(BigDecimal.ZERO));
                participant.setStatus(ParticipantStatus.PENDING);
            }
            savedParticipants.add(participantRepository.save(participant));
        }

        SplitRevisionEntity revision = new SplitRevisionEntity();
        revision.setSplit(savedSplit);
        revision.setVersion(1);
        revision.setPreviousTotal(MoneyUtils.scale(BigDecimal.ZERO));
        revision.setNewTotal(totalAmount);
        revision.setAction(RevisionAction.CREATE);
        revision.setSummary(String.format(
            "v1 created by %s for ₹%s (%d participants)",
            creator.getName(),
            totalAmount.toPlainString(),
            orderedMemberIds.size()
        ));
        SplitRevisionEntity savedRevision = revisionRepository.save(revision);

        for (SplitParticipantEntity participant : savedParticipants) {
            if (!participant.isCreator()) {
                BigDecimal share = participant.getShareAmount();
                broadcastService.emitAfterCommit(
                    participant.getUser().getId(),
                    "split:created",
                    Map.of(
                        "splitId", savedSplit.getId(),
                        "title", savedSplit.getTitle(),
                        "creatorName", creator.getName(),
                        "shareAmount", share
                    )
                );
                saveNotification(
                    participant.getUser(),
                    savedSplit.getId(),
                    "SPLIT_CREATED",
                    "New split request",
                    String.format(
                        "%s requested ₹%s for %s",
                        creator.getName(),
                        share.toPlainString(),
                        savedSplit.getTitle()
                    )
                );
            }
        }

        return toDetailResponse(savedSplit, savedParticipants, List.of(savedRevision));
    }

    public SplitDetailResponse paySplit(
        String payerId,
        String splitId,
        PinRequest req,
        String idempotencyKey
    ) {
        return idempotencyService.execute(
            payerId,
            "POST:/api/v1/splits/" + splitId + "/pay",
            idempotencyKey,
            Map.of("splitId", splitId),
            SplitDetailResponse.class,
            () -> {
                pinService.verifyPinByUserId(payerId, req.pin());
                return transactionTemplate.execute(status -> doPaySplit(payerId, splitId));
            }
        );
    }

    private SplitDetailResponse doPaySplit(String payerId, String splitId) {
        SplitEntity split = loadSplitForUpdate(splitId);
        if (split.getStatus() == SplitStatus.DELETED) {
            throw new ApiException(HttpStatus.CONFLICT, "SPLIT_DELETED", "This split has already been deleted");
        }

        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        SplitParticipantEntity payerRow = participants.stream()
            .filter(p -> p.getUser().getId().equals(payerId))
            .findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "NOT_A_PARTICIPANT", "You are not part of this split"));

        if (payerRow.isCreator()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "CREATOR_CANNOT_PAY", "Split creator cannot pay their own split");
        }
        if (payerRow.getStatus() == ParticipantStatus.PAID) {
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_PAID", "Your share is already paid in full");
        }

        BigDecimal due = MoneyUtils.scale(payerRow.getShareAmount().subtract(payerRow.getAmountPaid()));
        if (due.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.CONFLICT, "NOTHING_DUE", "No remaining balance due for this split");
        }

        Map<String, UserEntity> lockedUsers = lockUsersDeterministically(
            List.of(payerId, split.getCreator().getId())
        );
        UserEntity payer = lockedUsers.get(payerId);
        UserEntity creator = lockedUsers.get(split.getCreator().getId());

        String txGroupId = UUID.randomUUID().toString();
        String note = String.format("%s (v%d)", split.getTitle(), split.getVersion());

        ledgerService.applyDebit(
            payer,
            due,
            LedgerCategory.SPLIT_PAY,
            txGroupId,
            creator.getId(),
            creator.getName(),
            note,
            split.getId()
        );
        ledgerService.applyCredit(
            creator,
            due,
            LedgerCategory.SPLIT_PAY,
            txGroupId,
            payer.getId(),
            payer.getName(),
            note,
            split.getId()
        );

        payerRow.setAmountPaid(MoneyUtils.scale(payerRow.getShareAmount()));
        payerRow.setStatus(ParticipantStatus.PAID);
        participantRepository.save(payerRow);

        boolean allSettled = participants.stream()
            .allMatch(p -> p.getStatus() == ParticipantStatus.PAID);
        split.setStatus(allSettled ? SplitStatus.SETTLED : SplitStatus.ACTIVE);
        SplitEntity savedSplit = splitRepository.save(split);

        Set<String> notifyUserIds = participants.stream()
            .map(p -> p.getUser().getId())
            .collect(Collectors.toSet());
        notifyUserIds.add(creator.getId());
        for (String targetId : notifyUserIds) {
            broadcastService.emitAfterCommit(
                targetId,
                "split:payment_received",
                Map.of(
                    "splitId", savedSplit.getId(),
                    "payerId", payer.getId(),
                    "payerName", payer.getName(),
                    "amountPaid", due,
                    "splitStatus", savedSplit.getStatus().name()
                )
            );
        }

        String creatorTitle = allSettled ? "Split settled" : "Split payment received";
        String creatorMsg = allSettled
            ? String.format("%s paid ₹%s — %s is now fully settled", payer.getName(), due.toPlainString(), savedSplit.getTitle())
            : String.format("%s paid ₹%s for %s", payer.getName(), due.toPlainString(), savedSplit.getTitle());
        saveNotification(creator, savedSplit.getId(), "SPLIT_PAYMENT", creatorTitle, creatorMsg);

        for (SplitParticipantEntity p : participants) {
            String participantId = p.getUser().getId();
            if (participantId.equals(payerId) || participantId.equals(creator.getId())) {
                continue;
            }
            String coType = allSettled ? "SPLIT_SETTLED" : "SPLIT_PAYMENT";
            String coTitle = allSettled ? "Split settled" : "Split payment update";
            String coMsg = allSettled
                ? String.format("%s paid ₹%s — %s is now fully settled", payer.getName(), due.toPlainString(), savedSplit.getTitle())
                : String.format("%s paid ₹%s toward %s", payer.getName(), due.toPlainString(), savedSplit.getTitle());
            saveNotification(p.getUser(), savedSplit.getId(), coType, coTitle, coMsg);
        }

        List<SplitRevisionEntity> revisions = revisionRepository.findBySplitIdOrderByVersionDesc(splitId);
        return toDetailResponse(savedSplit, participants, revisions);
    }

    public SplitDetailResponse increaseSplit(
        String creatorId,
        String splitId,
        IncreaseSplitRequest req,
        String idempotencyKey
    ) {
        return idempotencyService.execute(
            creatorId,
            "POST:/api/v1/splits/" + splitId + "/increase",
            idempotencyKey,
            req,
            SplitDetailResponse.class,
            () -> transactionTemplate.execute(status -> doIncreaseSplit(creatorId, splitId, req))
        );
    }

    private SplitDetailResponse doIncreaseSplit(
        String creatorId,
        String splitId,
        IncreaseSplitRequest req
    ) {
        SplitEntity split = loadSplitForUpdate(splitId);
        assertCreatorAndNotDeleted(split, creatorId);

        BigDecimal previousTotal = MoneyUtils.scale(split.getTotalAmount());
        BigDecimal newTotal = MoneyUtils.scale(req.newTotalAmount());
        if (newTotal.compareTo(previousTotal) <= 0) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_INCREASE_AMOUNT",
                "New total must be strictly greater than current total ₹" + previousTotal.toPlainString()
            );
        }

        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        List<String> memberIds = activeShareMemberIds(split, participants);
        Map<String, BigDecimal> newShares = computeShares(
            split.getSplitType(),
            newTotal,
            memberIds,
            req.customShares()
        );

        for (SplitParticipantEntity p : participants) {
            if (!p.isCreator() || split.isIncludeCreator()) {
                BigDecimal nextShare = newShares.getOrDefault(p.getUser().getId(), MoneyUtils.scale(BigDecimal.ZERO));
                if (nextShare.compareTo(p.getShareAmount()) < 0) {
                    throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "SHARE_CANNOT_DECREASE_ON_INCREASE",
                        "Cannot decrease an individual share during a split increase; use Reduce Split instead"
                    );
                }
            }
        }

        int nextVersion = split.getVersion() + 1;
        split.setVersion(nextVersion);
        split.setTotalAmount(newTotal);
        split.setStatus(SplitStatus.ACTIVE);
        SplitEntity savedSplit = splitRepository.save(split);

        for (SplitParticipantEntity p : participants) {
            if (p.isCreator()) {
                BigDecimal nextShare = split.isIncludeCreator()
                    ? newShares.get(p.getUser().getId())
                    : MoneyUtils.scale(BigDecimal.ZERO);
                p.setShareAmount(nextShare);
                p.setAmountPaid(nextShare);
                p.setStatus(ParticipantStatus.PAID);
                participantRepository.save(p);
                continue;
            }

            BigDecimal nextShare = newShares.get(p.getUser().getId());
            BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
            p.setShareAmount(nextShare);

            // Consent-First rule: never auto-debit; only request remaining delta
            BigDecimal deltaDue = MoneyUtils.scale(nextShare.subtract(paid));
            if (deltaDue.compareTo(BigDecimal.ZERO) <= 0) {
                p.setStatus(ParticipantStatus.PAID);
            } else if (paid.compareTo(BigDecimal.ZERO) > 0) {
                p.setStatus(ParticipantStatus.PARTIAL_PENDING);
            } else {
                p.setStatus(ParticipantStatus.PENDING);
            }
            participantRepository.save(p);

            broadcastService.emitAfterCommit(
                p.getUser().getId(),
                "split:updated",
                Map.of(
                    "splitId", savedSplit.getId(),
                    "title", savedSplit.getTitle(),
                    "action", "INCREASE",
                    "newTotal", newTotal,
                    "newShare", nextShare,
                    "deltaDue", deltaDue,
                    "refundCredited", BigDecimal.ZERO
                )
            );
            String msg;
            if (deltaDue.compareTo(BigDecimal.ZERO) > 0) {
                msg = paid.compareTo(BigDecimal.ZERO) > 0
                    ? String.format(
                        "%s updated %s: Pay ₹%s more",
                        split.getCreator().getName(),
                        savedSplit.getTitle(),
                        deltaDue.toPlainString()
                    )
                    : String.format(
                        "%s increased %s: Pay ₹%s",
                        split.getCreator().getName(),
                        savedSplit.getTitle(),
                        deltaDue.toPlainString()
                    );
            } else {
                msg = String.format(
                    "%s increased %s total to ₹%s (your share remains ₹%s)",
                    split.getCreator().getName(),
                    savedSplit.getTitle(),
                    newTotal.toPlainString(),
                    nextShare.toPlainString()
                );
            }
            saveNotification(p.getUser(), savedSplit.getId(), "SPLIT_INCREASED", "Split updated", msg);
        }

        SplitRevisionEntity revision = new SplitRevisionEntity();
        revision.setSplit(savedSplit);
        revision.setVersion(nextVersion);
        revision.setPreviousTotal(previousTotal);
        revision.setNewTotal(newTotal);
        revision.setAction(RevisionAction.INCREASE);
        revision.setSummary(
            req.note() != null && !req.note().isBlank()
                ? req.note().trim()
                : String.format(
                    "v%d increased ₹%s → ₹%s (consent-first delta requested)",
                    nextVersion,
                    previousTotal.toPlainString(),
                    newTotal.toPlainString()
                )
        );
        revisionRepository.save(revision);

        List<SplitRevisionEntity> revisions = revisionRepository.findBySplitIdOrderByVersionDesc(splitId);
        return toDetailResponse(savedSplit, participants, revisions);
    }

    @Transactional(readOnly = true)
    public SolvencyPreviewResponse previewReduceSplit(
        String creatorId,
        String splitId,
        ReducePreviewRequest req
    ) {
        SplitEntity split = splitRepository.findByIdWithCreator(splitId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SPLIT_NOT_FOUND", "Split not found"));
        assertCreatorAndNotDeleted(split, creatorId);

        BigDecimal currentTotal = MoneyUtils.scale(split.getTotalAmount());
        BigDecimal newTotal = MoneyUtils.scale(req.newTotalAmount());
        if (newTotal.compareTo(currentTotal) >= 0) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_REDUCTION_AMOUNT",
                "New total must be less than current total ₹" + currentTotal.toPlainString()
            );
        }

        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        List<String> memberIds = activeShareMemberIds(split, participants);
        Map<String, BigDecimal> newShares = computeShares(
            split.getSplitType(),
            newTotal,
            memberIds,
            req.customShares()
        );
        validateNoIncreaseDuringReduce(split, participants, newShares);

        return calculateReduceSolvency(split, participants, newTotal, newShares);
    }

    public SplitDetailResponse reduceSplit(
        String creatorId,
        String splitId,
        ReduceSplitRequest req,
        String idempotencyKey
    ) {
        Map<String, Object> hashPayload = Map.of(
            "splitId", splitId,
            "newTotalAmount", MoneyUtils.scale(req.newTotalAmount()),
            "customShares", req.customShares() == null ? Map.of() : req.customShares()
        );
        return idempotencyService.execute(
            creatorId,
            "POST:/api/v1/splits/" + splitId + "/reduce",
            idempotencyKey,
            hashPayload,
            SplitDetailResponse.class,
            () -> {
                assertSolvent(previewReduceSplit(
                    creatorId,
                    splitId,
                    new ReducePreviewRequest(req.newTotalAmount(), req.customShares())
                ));
                pinService.verifyPinByUserId(creatorId, req.pin());
                return transactionTemplate.execute(status -> doReduceSplit(creatorId, splitId, req));
            }
        );
    }

    private SplitDetailResponse doReduceSplit(
        String creatorId,
        String splitId,
        ReduceSplitRequest req
    ) {
        SplitEntity split = loadSplitForUpdate(splitId);
        assertCreatorAndNotDeleted(split, creatorId);

        BigDecimal previousTotal = MoneyUtils.scale(split.getTotalAmount());
        BigDecimal newTotal = MoneyUtils.scale(req.newTotalAmount());
        if (newTotal.compareTo(previousTotal) >= 0) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_REDUCTION_AMOUNT",
                "New total must be less than current total ₹" + previousTotal.toPlainString()
            );
        }

        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        List<String> memberIds = activeShareMemberIds(split, participants);
        Map<String, BigDecimal> newShares = computeShares(
            split.getSplitType(),
            newTotal,
            memberIds,
            req.customShares()
        );
        validateNoIncreaseDuringReduce(split, participants, newShares);

        Set<String> allUserIds = participants.stream()
            .map(p -> p.getUser().getId())
            .collect(Collectors.toSet());
        allUserIds.add(creatorId);
        Map<String, UserEntity> lockedUsers = lockUsersDeterministically(allUserIds);
        UserEntity creator = lockedUsers.get(creatorId);

        SolvencyPreviewResponse solvency = calculateReduceSolvency(
            split,
            participants,
            newTotal,
            newShares,
            creator.getBalance()
        );
        assertSolvent(solvency);

        String txGroupId = UUID.randomUUID().toString();
        int nextVersion = split.getVersion() + 1;
        Map<String, BigDecimal> refundsByUserId = solvency.refundItems().stream()
            .collect(Collectors.toMap(RefundItemResponse::userId, RefundItemResponse::refundAmount));

        for (SplitParticipantEntity p : participants) {
            String memberId = p.getUser().getId();
            if (p.isCreator()) {
                BigDecimal nextShare = split.isIncludeCreator()
                    ? newShares.get(memberId)
                    : MoneyUtils.scale(BigDecimal.ZERO);
                p.setShareAmount(nextShare);
                p.setAmountPaid(nextShare);
                p.setStatus(ParticipantStatus.PAID);
                participantRepository.save(p);
                continue;
            }

            BigDecimal nextShare = newShares.get(memberId);
            BigDecimal refund = refundsByUserId.getOrDefault(memberId, MoneyUtils.scale(BigDecimal.ZERO));
            UserEntity friend = lockedUsers.get(memberId);

            if (refund.compareTo(BigDecimal.ZERO) > 0) {
                String note = String.format("%s reduced (v%d)", split.getTitle(), nextVersion);
                ledgerService.applyDebit(
                    creator,
                    refund,
                    LedgerCategory.SPLIT_REFUND,
                    txGroupId,
                    friend.getId(),
                    friend.getName(),
                    note,
                    split.getId()
                );
                ledgerService.applyCredit(
                    friend,
                    refund,
                    LedgerCategory.SPLIT_REFUND,
                    txGroupId,
                    creator.getId(),
                    creator.getName(),
                    note,
                    split.getId()
                );
                p.setAmountPaid(nextShare);
                p.setShareAmount(nextShare);
                p.setStatus(ParticipantStatus.PAID);
            } else {
                p.setShareAmount(nextShare);
                BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
                if (paid.compareTo(nextShare) >= 0) {
                    p.setStatus(ParticipantStatus.PAID);
                } else if (paid.compareTo(BigDecimal.ZERO) > 0) {
                    p.setStatus(ParticipantStatus.PARTIAL_PENDING);
                } else {
                    p.setStatus(ParticipantStatus.PENDING);
                }
            }
            participantRepository.save(p);

            String notifMsg = refund.compareTo(BigDecimal.ZERO) > 0
                ? String.format(
                    "%s reduced %s: ₹%s refunded to your wallet",
                    creator.getName(),
                    split.getTitle(),
                    refund.toPlainString()
                )
                : String.format(
                    "%s reduced %s: New share is ₹%s",
                    creator.getName(),
                    split.getTitle(),
                    nextShare.toPlainString()
                );
            broadcastService.emitAfterCommit(
                friend.getId(),
                "split:updated",
                Map.of(
                    "splitId", split.getId(),
                    "title", split.getTitle(),
                    "action", "REDUCE",
                    "newTotal", newTotal,
                    "newShare", nextShare,
                    "deltaDue", MoneyUtils.scale(nextShare.subtract(p.getAmountPaid())).max(BigDecimal.ZERO),
                    "refundCredited", refund
                )
            );
            saveNotification(friend, split.getId(), "SPLIT_REDUCED", "Split reduced", notifMsg);
        }

        boolean allSettled = participants.stream().allMatch(p -> p.getStatus() == ParticipantStatus.PAID);
        split.setVersion(nextVersion);
        split.setTotalAmount(newTotal);
        split.setStatus(allSettled ? SplitStatus.SETTLED : SplitStatus.ACTIVE);
        SplitEntity savedSplit = splitRepository.save(split);

        SplitRevisionEntity revision = new SplitRevisionEntity();
        revision.setSplit(savedSplit);
        revision.setVersion(nextVersion);
        revision.setPreviousTotal(previousTotal);
        revision.setNewTotal(newTotal);
        revision.setAction(RevisionAction.REDUCE);
        revision.setSummary(
            req.note() != null && !req.note().isBlank()
                ? req.note().trim()
                : String.format(
                    "v%d reduced ₹%s → ₹%s (₹%s refunded)",
                    nextVersion,
                    previousTotal.toPlainString(),
                    newTotal.toPlainString(),
                    solvency.totalRefundOwed().toPlainString()
                )
        );
        revisionRepository.save(revision);

        List<SplitRevisionEntity> revisions = revisionRepository.findBySplitIdOrderByVersionDesc(splitId);
        return toDetailResponse(savedSplit, participants, revisions);
    }

    @Transactional(readOnly = true)
    public SolvencyPreviewResponse previewDeleteSplit(String creatorId, String splitId) {
        SplitEntity split = splitRepository.findByIdWithCreator(splitId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SPLIT_NOT_FOUND", "Split not found"));
        assertCreatorAndNotDeleted(split, creatorId);
        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        return calculateDeleteSolvency(split, participants, split.getCreator().getBalance());
    }

    public SplitDetailResponse deleteSplit(
        String creatorId,
        String splitId,
        PinRequest req,
        String idempotencyKey
    ) {
        return idempotencyService.execute(
            creatorId,
            "POST:/api/v1/splits/" + splitId + "/delete",
            idempotencyKey,
            Map.of("splitId", splitId, "action", "DELETE"),
            SplitDetailResponse.class,
            () -> {
                assertSolvent(previewDeleteSplit(creatorId, splitId));
                pinService.verifyPinByUserId(creatorId, req.pin());
                return transactionTemplate.execute(status -> doDeleteSplit(creatorId, splitId));
            }
        );
    }

    private SplitDetailResponse doDeleteSplit(String creatorId, String splitId) {
        SplitEntity split = loadSplitForUpdate(splitId);
        assertCreatorAndNotDeleted(split, creatorId);

        List<SplitParticipantEntity> participants = participantRepository.findBySplitIdWithUser(splitId);
        Set<String> allUserIds = participants.stream()
            .map(p -> p.getUser().getId())
            .collect(Collectors.toSet());
        allUserIds.add(creatorId);
        Map<String, UserEntity> lockedUsers = lockUsersDeterministically(allUserIds);
        UserEntity creator = lockedUsers.get(creatorId);

        SolvencyPreviewResponse solvency = calculateDeleteSolvency(split, participants, creator.getBalance());
        assertSolvent(solvency);

        String txGroupId = UUID.randomUUID().toString();
        int nextVersion = split.getVersion() + 1;
        BigDecimal previousTotal = MoneyUtils.scale(split.getTotalAmount());

        for (SplitParticipantEntity p : participants) {
            if (p.isCreator()) {
                p.setStatus(ParticipantStatus.CANCELLED);
                participantRepository.save(p);
                continue;
            }

            UserEntity friend = lockedUsers.get(p.getUser().getId());
            BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
            String deleteType = "SPLIT_DELETED";
            String deleteTitle;
            String deleteMessage;
            if (paid.compareTo(BigDecimal.ZERO) > 0) {
                String note = String.format("%s deleted (full refund)", split.getTitle());
                ledgerService.applyDebit(
                    creator,
                    paid,
                    LedgerCategory.SPLIT_DELETE_REFUND,
                    txGroupId,
                    friend.getId(),
                    friend.getName(),
                    note,
                    split.getId()
                );
                ledgerService.applyCredit(
                    friend,
                    paid,
                    LedgerCategory.SPLIT_DELETE_REFUND,
                    txGroupId,
                    creator.getId(),
                    creator.getName(),
                    note,
                    split.getId()
                );
                p.setStatus(ParticipantStatus.REFUNDED);
                deleteTitle = "Split deleted & refunded";
                deleteMessage = String.format(
                    "%s deleted %s: ₹%s refunded to your wallet",
                    creator.getName(),
                    split.getTitle(),
                    paid.toPlainString()
                );
            } else {
                p.setStatus(ParticipantStatus.CANCELLED);
                deleteTitle = "Split cancelled";
                deleteMessage = String.format("%s cancelled the split %s", creator.getName(), split.getTitle());
            }
            participantRepository.save(p);

            broadcastService.emitAfterCommit(
                friend.getId(),
                "split:deleted",
                Map.of(
                    "splitId", split.getId(),
                    "title", split.getTitle(),
                    "refundCredited", paid
                )
            );
            saveNotification(friend, split.getId(), deleteType, deleteTitle, deleteMessage);
        }

        split.setVersion(nextVersion);
        split.setStatus(SplitStatus.DELETED);
        SplitEntity savedSplit = splitRepository.save(split);

        SplitRevisionEntity revision = new SplitRevisionEntity();
        revision.setSplit(savedSplit);
        revision.setVersion(nextVersion);
        revision.setPreviousTotal(previousTotal);
        revision.setNewTotal(MoneyUtils.scale(BigDecimal.ZERO));
        revision.setAction(RevisionAction.DELETE);
        revision.setSummary(String.format(
            "v%d deleted by %s (₹%s refunded)",
            nextVersion,
            creator.getName(),
            solvency.totalRefundOwed().toPlainString()
        ));
        revisionRepository.save(revision);

        List<SplitRevisionEntity> revisions = revisionRepository.findBySplitIdOrderByVersionDesc(splitId);
        return toDetailResponse(savedSplit, participants, revisions);
    }

    // ---- Shared Helper Methods ----

    private SplitEntity loadSplitForUpdate(String splitId) {
        return splitRepository.findByIdForUpdate(splitId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SPLIT_NOT_FOUND", "Split not found"));
    }

    private void assertCreatorAndNotDeleted(SplitEntity split, String userId) {
        if (!split.getCreator().getId().equals(userId)) {
            throw new ApiException(
                HttpStatus.FORBIDDEN,
                "ONLY_CREATOR_ALLOWED",
                "Only the split creator can modify or delete this split"
            );
        }
        if (split.getStatus() == SplitStatus.DELETED) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "SPLIT_DELETED",
                "This split has already been deleted"
            );
        }
    }

    private Map<String, UserEntity> lockUsersDeterministically(Collection<String> userIds) {
        Set<String> unique = new HashSet<>(userIds);
        return userRepository.findAllByIdsForUpdate(unique).stream()
            .collect(Collectors.toMap(UserEntity::getId, Function.identity()));
    }

    private List<String> activeShareMemberIds(
        SplitEntity split,
        List<SplitParticipantEntity> participants
    ) {
        List<String> friendIds = participants.stream()
            .filter(p -> !p.isCreator())
            .map(p -> p.getUser().getId())
            .sorted()
            .toList();
        List<String> ordered = new ArrayList<>(friendIds);
        if (split.isIncludeCreator()) {
            ordered.add(split.getCreator().getId());
        }
        return ordered;
    }

    private Map<String, BigDecimal> computeShares(
        SplitType splitType,
        BigDecimal totalAmount,
        List<String> orderedMemberIds,
        Map<String, BigDecimal> customShares
    ) {
        BigDecimal scaledTotal = MoneyUtils.scale(totalAmount);
        if (splitType == SplitType.EQUAL) {
            return MoneyUtils.divideEqually(scaledTotal, orderedMemberIds);
        }
        if (customShares == null || customShares.isEmpty()) {
            throw new ApiException(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "CUSTOM_SHARES_REQUIRED",
                "Custom shares map is required for CUSTOM split"
            );
        }

        Map<String, BigDecimal> resolved = new LinkedHashMap<>();
        BigDecimal sum = BigDecimal.ZERO;
        for (String memberId : orderedMemberIds) {
            BigDecimal raw = customShares.get(memberId);
            if (raw == null || raw.compareTo(BigDecimal.ZERO) < 0) {
                throw new ApiException(
                    HttpStatus.UNPROCESSABLE_CONTENT,
                    "INVALID_CUSTOM_SHARE",
                    "Every participant must have a non-negative share"
                );
            }
            BigDecimal scaled = MoneyUtils.scale(raw);
            resolved.put(memberId, scaled);
            sum = sum.add(scaled);
        }

        if (MoneyUtils.scale(sum).compareTo(scaledTotal) != 0) {
            throw new ApiException(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "CUSTOM_SHARE_SUM_MISMATCH",
                String.format(
                    "Custom shares sum (₹%s) must equal split total (₹%s)",
                    MoneyUtils.scale(sum).toPlainString(),
                    scaledTotal.toPlainString()
                )
            );
        }
        return resolved;
    }

    private void validateNoIncreaseDuringReduce(
        SplitEntity split,
        List<SplitParticipantEntity> participants,
        Map<String, BigDecimal> newShares
    ) {
        for (SplitParticipantEntity p : participants) {
            if (!p.isCreator() || split.isIncludeCreator()) {
                BigDecimal next = newShares.getOrDefault(p.getUser().getId(), MoneyUtils.scale(BigDecimal.ZERO));
                if (next.compareTo(p.getShareAmount()) > 0) {
                    throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "SHARE_CANNOT_INCREASE_ON_REDUCE",
                        "Cannot raise an individual participant's share during a split reduction"
                    );
                }
            }
        }
    }

    private SolvencyPreviewResponse calculateReduceSolvency(
        SplitEntity split,
        List<SplitParticipantEntity> participants,
        BigDecimal proposedTotal,
        Map<String, BigDecimal> newShares
    ) {
        return calculateReduceSolvency(
            split,
            participants,
            proposedTotal,
            newShares,
            split.getCreator().getBalance()
        );
    }

    private SolvencyPreviewResponse calculateReduceSolvency(
        SplitEntity split,
        List<SplitParticipantEntity> participants,
        BigDecimal proposedTotal,
        Map<String, BigDecimal> newShares,
        BigDecimal creatorBalance
    ) {
        List<RefundItemResponse> items = new ArrayList<>();
        BigDecimal totalRefund = MoneyUtils.scale(BigDecimal.ZERO);

        for (SplitParticipantEntity p : participants) {
            if (p.isCreator()) continue;
            BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
            BigDecimal nextShare = newShares.getOrDefault(p.getUser().getId(), MoneyUtils.scale(BigDecimal.ZERO));
            BigDecimal refund = paid.subtract(nextShare);
            if (refund.compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal scaledRefund = MoneyUtils.scale(refund);
                totalRefund = totalRefund.add(scaledRefund);
                items.add(new RefundItemResponse(
                    p.getUser().getId(),
                    p.getUser().getName(),
                    p.getUser().getUpiId(),
                    paid,
                    nextShare,
                    scaledRefund
                ));
            }
        }

        BigDecimal bal = MoneyUtils.scale(creatorBalance);
        BigDecimal totalRefundScaled = MoneyUtils.scale(totalRefund);
        boolean solvent = bal.compareTo(totalRefundScaled) >= 0;
        BigDecimal shortfall = solvent
            ? MoneyUtils.scale(BigDecimal.ZERO)
            : MoneyUtils.scale(totalRefundScaled.subtract(bal));

        return new SolvencyPreviewResponse(
            split.getId(),
            "REDUCE",
            MoneyUtils.scale(split.getTotalAmount()),
            MoneyUtils.scale(proposedTotal),
            bal,
            totalRefundScaled,
            solvent,
            shortfall,
            items
        );
    }

    private SolvencyPreviewResponse calculateDeleteSolvency(
        SplitEntity split,
        List<SplitParticipantEntity> participants,
        BigDecimal creatorBalance
    ) {
        List<RefundItemResponse> items = new ArrayList<>();
        BigDecimal totalRefund = MoneyUtils.scale(BigDecimal.ZERO);

        for (SplitParticipantEntity p : participants) {
            if (p.isCreator()) continue;
            BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
            if (paid.compareTo(BigDecimal.ZERO) > 0) {
                totalRefund = totalRefund.add(paid);
                items.add(new RefundItemResponse(
                    p.getUser().getId(),
                    p.getUser().getName(),
                    p.getUser().getUpiId(),
                    paid,
                    MoneyUtils.scale(BigDecimal.ZERO),
                    paid
                ));
            }
        }

        BigDecimal bal = MoneyUtils.scale(creatorBalance);
        BigDecimal totalRefundScaled = MoneyUtils.scale(totalRefund);
        boolean solvent = bal.compareTo(totalRefundScaled) >= 0;
        BigDecimal shortfall = solvent
            ? MoneyUtils.scale(BigDecimal.ZERO)
            : MoneyUtils.scale(totalRefundScaled.subtract(bal));

        return new SolvencyPreviewResponse(
            split.getId(),
            "DELETE",
            MoneyUtils.scale(split.getTotalAmount()),
            MoneyUtils.scale(BigDecimal.ZERO),
            bal,
            totalRefundScaled,
            solvent,
            shortfall,
            items
        );
    }

    private void assertSolvent(SolvencyPreviewResponse solvency) {
        if (!solvency.isSolvent()) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "INSUFFICIENT_BALANCE_FOR_REFUND",
                String.format(
                    "Insufficient balance: you need ₹%s more to refund %d friend(s)",
                    solvency.shortfall().toPlainString(),
                    solvency.refundItems().size()
                ),
                Map.of(
                    "creatorBalance", solvency.creatorBalance(),
                    "totalRefundOwed", solvency.totalRefundOwed(),
                    "shortfall", solvency.shortfall(),
                    "refundCount", solvency.refundItems().size()
                )
            );
        }
    }

    private void saveNotification(
        UserEntity user,
        String splitId,
        String type,
        String title,
        String message
    ) {
        notificationService.notifyAndBroadcast(user, splitId, type, title, message);
    }

    private SplitDetailResponse toDetailResponse(
        SplitEntity split,
        List<SplitParticipantEntity> participants,
        List<SplitRevisionEntity> revisions
    ) {
        List<SplitParticipantResponse> pDtos = participants.stream()
            .sorted(Comparator.comparing(SplitParticipantEntity::isCreator).reversed()
                .thenComparing(p -> p.getUser().getName()))
            .map(p -> {
                BigDecimal share = MoneyUtils.scale(p.getShareAmount());
                BigDecimal paid = MoneyUtils.scale(p.getAmountPaid());
                BigDecimal due = (split.getStatus() == SplitStatus.DELETED
                    || p.getStatus() == ParticipantStatus.PAID
                    || p.getStatus() == ParticipantStatus.REFUNDED
                    || p.getStatus() == ParticipantStatus.CANCELLED)
                    ? MoneyUtils.scale(BigDecimal.ZERO)
                    : MoneyUtils.scale(share.subtract(paid).max(BigDecimal.ZERO));
                return new SplitParticipantResponse(
                    p.getId(),
                    p.getUser().getId(),
                    p.getUser().getName(),
                    p.getUser().getPhone(),
                    p.getUser().getUpiId(),
                    p.getUser().getAvatarColor(),
                    p.isCreator(),
                    share,
                    paid,
                    due,
                    p.getStatus(),
                    p.getUpdatedAt()
                );
            })
            .toList();

        List<SplitRevisionResponse> rDtos = revisions.stream()
            .sorted(Comparator.comparingInt(SplitRevisionEntity::getVersion).reversed())
            .map(r -> new SplitRevisionResponse(
                r.getId(),
                r.getVersion(),
                MoneyUtils.scale(r.getPreviousTotal()),
                MoneyUtils.scale(r.getNewTotal()),
                r.getAction(),
                r.getSummary(),
                r.getCreatedAt()
            ))
            .toList();

        return new SplitDetailResponse(
            split.getId(),
            split.getCreator().getId(),
            split.getCreator().getName(),
            split.getCreator().getUpiId(),
            split.getTitle(),
            split.getNote(),
            split.getSplitType(),
            split.isIncludeCreator(),
            MoneyUtils.scale(split.getTotalAmount()),
            split.getVersion(),
            split.getStatus(),
            split.getCreatedAt(),
            split.getUpdatedAt(),
            pDtos,
            rDtos
        );
    }
}

package com.reconpay.domain.entity;

import com.reconpay.domain.enums.RevisionAction;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "split_revisions")
public class SplitRevisionEntity {

    @Id
    @Column(length = 36, nullable = false)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "split_id", nullable = false)
    private SplitEntity split;

    @Column(nullable = false)
    private int version;

    @Column(name = "previous_total", precision = 14, scale = 2, nullable = false)
    private BigDecimal previousTotal;

    @Column(name = "new_total", precision = 14, scale = 2, nullable = false)
    private BigDecimal newTotal;

    @Enumerated(EnumType.STRING)
    @Column(length = 16, nullable = false)
    private RevisionAction action;

    @Column(length = 300)
    private String summary;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (this.id == null) {
            this.id = UUID.randomUUID().toString();
        }
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public SplitEntity getSplit() { return split; }
    public void setSplit(SplitEntity split) { this.split = split; }

    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }

    public BigDecimal getPreviousTotal() { return previousTotal; }
    public void setPreviousTotal(BigDecimal previousTotal) { this.previousTotal = previousTotal; }

    public BigDecimal getNewTotal() { return newTotal; }
    public void setNewTotal(BigDecimal newTotal) { this.newTotal = newTotal; }

    public RevisionAction getAction() { return action; }
    public void setAction(RevisionAction action) { this.action = action; }

    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}

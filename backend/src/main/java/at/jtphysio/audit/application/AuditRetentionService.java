package at.jtphysio.audit.application;

import java.time.LocalDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.audit.domain.AuditLogRepository;

/**
 * Setzt {@code app.retention.audit-days} (Default 2555 = 7 Jahre) um.
 *
 * <p>Der nächtliche Cleanup läuft nur, wenn
 * {@code app.retention.audit-cleanup-cron} gesetzt ist (ENV:
 * {@code AUDIT_CLEANUP_CRON}, z. B. {@code 0 0 3 * * *} für 03:00 Uhr).
 * Ohne Cron bleibt der Job deaktiviert („-" = Never-Trigger) — Demo- und
 * Test-Umgebungen verlieren dadurch nie Audit-Daten.</p>
 */
@Service
public class AuditRetentionService {

    private static final Logger LOG = LoggerFactory.getLogger(AuditRetentionService.class);

    private final AuditLogRepository repository;
    private final long retentionDays;

    public AuditRetentionService(AuditLogRepository repository,
                                 @Value("${app.retention.audit-days:2555}") long retentionDays) {
        this.repository = repository;
        this.retentionDays = retentionDays;
    }

    @Scheduled(cron = "${app.retention.audit-cleanup-cron:-}")
    public void scheduledCleanup() {
        long deleted = purgeOlderThan(retentionDays);
        LOG.info("Audit-Retention: {} Eintraege aelter als {} Tage geloescht", deleted, retentionDays);
    }

    @Transactional
    public long purgeOlderThan(long days) {
        if (days <= 0) {
            return 0;
        }
        LocalDateTime cutoff = LocalDateTime.now().minusDays(days);
        return repository.deleteByCreatedAtBefore(cutoff);
    }
}

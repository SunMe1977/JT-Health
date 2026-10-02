package at.jtphysio.integration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
@Component
public class IntegrationMaintenance {
    private final JdbcTemplate db;
    public IntegrationMaintenance(JdbcTemplate db) {this.db=db;}
    @Scheduled(fixedDelay=60000) @Transactional
    public void expire() {
        db.update("UPDATE integration_operation SET state='EXPIRED',revision=revision+1 WHERE kind='calendar' AND state='HELD' AND created_at<?",Timestamp.from(Instant.now().minusSeconds(600)));
        db.update("DELETE FROM portal_access WHERE expires_at<CURRENT_TIMESTAMP OR revoked=TRUE");
        db.update("DELETE FROM portal_grant WHERE expires_at<CURRENT_TIMESTAMP");
        db.update("DELETE FROM portal_extraction WHERE expires_at<CURRENT_TIMESTAMP");
        db.update("DELETE FROM reference_oauth_state WHERE expires_at<CURRENT_TIMESTAMP");
        db.update("UPDATE portal_clinical_summary SET status='FAILED' WHERE status='GENERATING' AND created_at<?",Timestamp.from(Instant.now().minusSeconds(900)));
    }
}

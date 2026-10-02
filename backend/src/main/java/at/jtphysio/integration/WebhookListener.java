package at.jtphysio.integration;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
/** Same transaction as document approval; never sends clinical data to a global URL. */
@Component
public class WebhookListener {
    private final JdbcTemplate db;
    public WebhookListener(JdbcTemplate db) { this.db=db; }
    @EventListener public void onDocumentApproved(AuditEvent event) {
        if(AuditActions.DOCUMENT_APPROVED.equals(event.action()))
            db.update("INSERT INTO integration_webhook(id,organisation_id,event_type,entity_id) VALUES(?,?,?,?)",UUID.randomUUID().toString(),event.organisationId(),event.action(),event.entityId());
    }
}

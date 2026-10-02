package at.jtphysio.integration;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DuplicateKeyException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
@Service
public class ReferenceDeliveryService {
    private final JdbcTemplate db;
    private final ReferenceGateway gateway;
    public ReferenceDeliveryService(JdbcTemplate db,ReferenceGateway gateway){this.db=db;this.gateway=gateway;}
    @Scheduled(fixedDelay=3000)
    public void deliver() {
        if(!gateway.enabled())return;
        var events=db.queryForList("SELECT e.id,e.organisation_id FROM integration_webhook e JOIN reference_connection c ON c.organisation_id=e.organisation_id WHERE c.webhook_cipher IS NOT NULL AND c.expires_at>CURRENT_TIMESTAMP AND e.created_at>=c.subscribed_at AND NOT EXISTS(SELECT 1 FROM reference_delivery d WHERE d.event_id=e.id) ORDER BY e.created_at LIMIT 30");
        for(var event:events)try{db.update("INSERT INTO reference_delivery(id,event_id,organisation_id,state,next_attempt) VALUES(?,?,?,'PENDING',CURRENT_TIMESTAMP)",UUID.randomUUID().toString(),event.get("id"),event.get("organisation_id"));}catch(DuplicateKeyException ignored){/* another replica queued it */}
        var due=db.queryForList("SELECT d.*,e.event_type FROM reference_delivery d JOIN integration_webhook e ON e.id=d.event_id WHERE d.state IN ('PENDING','RETRY','SENDING') AND d.next_attempt<=CURRENT_TIMESTAMP AND d.attempts<5 ORDER BY d.next_attempt LIMIT 10");
        for(var item:due){
            int attempts=((Number)item.get("attempts")).intValue();String id=item.get("id").toString();
            int claimed=db.update("UPDATE reference_delivery SET state='SENDING',attempts=attempts+1,next_attempt=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND attempts=? AND next_attempt<=CURRENT_TIMESTAMP AND state IN ('PENDING','RETRY','SENDING')",Timestamp.from(Instant.now().plusSeconds(60)),id,attempts);
            if(claimed!=1)continue;
            try {gateway.sendEvent(((Number)item.get("organisation_id")).longValue(),item.get("event_id").toString(),item.get("event_type").toString());db.update("UPDATE reference_delivery SET state='DELIVERED_REFERENCE',updated_at=CURRENT_TIMESTAMP WHERE id=? AND attempts=?",id,attempts+1);}
            catch(RuntimeException ignored){db.update("UPDATE reference_delivery SET state=?,next_attempt=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND attempts=?",attempts>=4?"FAILED":"RETRY",Timestamp.from(Instant.now().plusSeconds(Math.min(120,1L<<(attempts+2)))),id,attempts+1);}
        }
        // A crashed worker's final leased attempt must not remain SENDING forever.
        db.update("UPDATE reference_delivery SET state='FAILED',updated_at=CURRENT_TIMESTAMP WHERE state='SENDING' AND attempts>=5 AND next_attempt<CURRENT_TIMESTAMP");
    }
}

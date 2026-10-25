package at.jtphysio.integration;

import java.time.Instant;
import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.security.RateLimitStore;

@Service
public class ProviderEventService {
    private static final Set<String> PROVIDERS = Set.of("stripe", "cal-com", "svix");
    private final JdbcTemplate db;
    private final Environment env;
    private final ObjectMapper json;
    private final IntegrationService integrations;
    private final RateLimitStore limits;
    public ProviderEventService(JdbcTemplate db, Environment env, ObjectMapper json, IntegrationService integrations, RateLimitStore limits) {
        this.db=db; this.env=env; this.json=json; this.integrations=integrations; this.limits=limits;
    }
    public record Connection(String id, String provider, String name, String mode, boolean disabled, boolean secretConfigured, String secretEnvironmentVariable, String endpoint) {}
    public record Event(String id, String connectionId, String provider, String connectionName, String mode, String eventType, Instant receivedAt) {}
    public record Create(String provider, String name, String mode) {}
    static String secretVariable(String id) { return "JT_PROVIDER_WEBHOOK_" + id.replace("-", "").toUpperCase(Locale.ROOT); }
    private String secret(String id) { return env.getProperty(secretVariable(id), ""); }
    private boolean configured(String id) { String key=secret(id); return key.length()>=16 && key.length()<=4096 && !key.isBlank(); }
    public List<Connection> connections(long org) {
        return db.query("SELECT * FROM provider_event_connection WHERE organisation_id=? ORDER BY created_at DESC", (r,n)-> {
            String id=r.getString("id");
            return new Connection(id,r.getString("provider"),r.getString("name"),r.getString("mode"),r.getBoolean("disabled"),configured(id),secretVariable(id),"/api/v1/provider-events/"+id);
        }, org);
    }
    @Transactional
    public Connection create(long org, String actor, Create request) {
        if (request.provider()==null || !PROVIDERS.contains(request.provider())) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Event-Empfang für diesen Anbieter noch nicht verfügbar");
        String mode = request.provider().equals("stripe") ? request.mode() : "provider";
        if (mode==null || !(mode.equals("test") || mode.equals("live") || (!request.provider().equals("stripe") && mode.equals("provider"))))
            throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Stripe-Modus test oder live erforderlich");
        String name=IntegrationService.bounded(request.name(),100);
        integrations.lock(org);
        if(db.queryForObject("SELECT COUNT(*) FROM provider_event_connection WHERE organisation_id=?",Integer.class,org)>=30)
            throw IntegrationService.error(HttpStatus.CONFLICT,"Maximal 30 Event-Zugänge");
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO provider_event_connection(id,organisation_id,provider,name,mode) VALUES(?,?,?,?,?)",id,org,request.provider(),name,mode);
        integrations.audit(org,actor,"PROVIDER_EVENT_CONNECTION_CREATED");
        return new Connection(id,request.provider(),name,mode,false,false,secretVariable(id),"/api/v1/provider-events/"+id);
    }
    @Transactional
    public void disable(long org, String actor, String id) {
        integrations.lock(org);
        if(db.update("UPDATE provider_event_connection SET disabled=TRUE WHERE id=? AND organisation_id=?",id,org)==0)
            throw IntegrationService.error(HttpStatus.NOT_FOUND,"Event-Zugang nicht gefunden");
        integrations.audit(org,actor,"PROVIDER_EVENT_CONNECTION_DISABLED");
    }
    public List<Event> events(long org) {
        return db.query("SELECT e.*,c.provider,c.name,c.mode FROM provider_event_receipt e JOIN provider_event_connection c ON c.id=e.connection_id WHERE c.organisation_id=? ORDER BY e.received_at DESC,e.id DESC LIMIT 100",
            (r,n)->new Event(r.getString("id"),r.getString("connection_id"),r.getString("provider"),r.getString("name"),r.getString("mode"),r.getString("event_type"),r.getTimestamp("received_at").toInstant()),org);
    }
    @Transactional
    public void receive(String id, byte[] body, HttpHeaders headers) {
        if(body.length>262144) throw IntegrationService.error(HttpStatus.PAYLOAD_TOO_LARGE,"Ereignis zu groß");
        var rows=db.queryForList("SELECT organisation_id,provider,mode FROM provider_event_connection WHERE id=? AND disabled=FALSE",id);
        if(rows.isEmpty()) throw IntegrationService.error(HttpStatus.NOT_FOUND,"Event-Zugang nicht verfügbar");
        if(!limits.tryConsume("provider-event:"+id,120,120).allowed()) throw IntegrationService.error(HttpStatus.TOO_MANY_REQUESTS,"Event-Limit erreicht");
        if(!configured(id)) throw IntegrationService.error(HttpStatus.SERVICE_UNAVAILABLE,"Signaturschlüssel nicht eingerichtet");
        var row=rows.getFirst(); String provider=row.get("provider").toString();
        String signedId=ProviderSignature.verify(provider,secret(id),body,headers,Instant.now());
        JsonNode event;
        try { event=json.reader().with(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(body); }
        catch(Exception e) { throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Ungültiges Ereignisformat"); }
        if(event==null || !event.isObject()) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"JSON-Objekt erforderlich");
        String type=event.path(provider.equals("cal-com") ? "triggerEvent" : "type").asText("");
        if(!type.matches("[A-Za-z0-9_.:-]{1,120}")) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Ereignistyp fehlt oder ungültig");
        String eventId;
        if(provider.equals("stripe")) {
            eventId=event.path("id").asText("");
            if(!eventId.matches("evt_[A-Za-z0-9_]{1,190}") || !event.path("livemode").isBoolean())
                throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Stripe-Ereignis-ID oder Modus fehlt");
            if(event.path("livemode").asBoolean()!=row.get("mode").equals("live"))
                throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Stripe-Test-/Live-Modus stimmt nicht überein");
        } else if(provider.equals("svix")) eventId=signedId;
        else eventId=Base64.getEncoder().encodeToString(body); // Cal.com has no universal delivery ID; deduplicate exact signed payload.
        String key=IntegrationService.hash(eventId);
        long org=((Number)row.get("organisation_id")).longValue();
        integrations.lock(org); // Serializes receipt insertion and disabling across replicas.
        if(Boolean.TRUE.equals(db.queryForObject("SELECT disabled FROM provider_event_connection WHERE id=?",Boolean.class,id)))
            throw IntegrationService.error(HttpStatus.NOT_FOUND,"Event-Zugang nicht verfügbar");
        if(db.queryForObject("SELECT COUNT(*) FROM provider_event_receipt WHERE connection_id=? AND event_key=?",Integer.class,id,key)>0) return;
        if(db.queryForObject("SELECT COUNT(*) FROM provider_event_receipt WHERE connection_id=?",Integer.class,id)>=100000)
            throw IntegrationService.error(HttpStatus.SERVICE_UNAVAILABLE,"Event-Speicherlimit erreicht; Betreiber kontaktieren");
        db.update("INSERT INTO provider_event_receipt(id,connection_id,event_key,event_type) VALUES(?,?,?,?)",UUID.randomUUID().toString(),id,key,type);
        // Deliberately persist only receipt metadata, never clinical content or complete provider payloads.
    }
}

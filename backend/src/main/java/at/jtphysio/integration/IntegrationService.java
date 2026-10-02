package at.jtphysio.integration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.security.RateLimitStore;

/** Durable, tenant-bound sandbox. No provider network calls or clinical payloads. */
@Service
public class IntegrationService {
    static final Set<String> KINDS = Set.of("calendar", "voice", "payment", "transport");
    static final Set<String> SCOPES = Set.of("sandbox:read", "calendar:read", "calendar:write", "voice:write", "payment:write", "transport:write");
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final ApplicationEventPublisher events;
    private final RateLimitStore limits;
    public IntegrationService(JdbcTemplate db, ObjectMapper json, ApplicationEventPublisher events, RateLimitStore limits) {
        this.db=db; this.json=json; this.events=events; this.limits=limits;
    }
    public record Client(String id, String name, String purpose, List<String> scopes, Instant expiresAt, boolean revoked) {}
    public record Credential(Client client, String token) {}
    public record Operation(String id, String kind, String state, Map<String,Object> data, int revision, String mode) {}
    public record Command(String kind, String operationId, String action, Integer expectedRevision, Map<String,Object> data) {}
    public record Identity(long organisationId, String clientId) {}
    static String secret() { byte[] bytes=new byte[32]; new SecureRandom().nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    static String hash(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException("SHA-256 unavailable", e); }
    }
    static ResponseStatusException error(HttpStatus status,String message) { return new ResponseStatusException(status,message); }
    static String bounded(String value,int max) {
        if(value==null || value.isBlank() || value.length()>max) throw error(HttpStatus.BAD_REQUEST,"Pflichtfeld fehlt oder ist zu lang");
        return value.trim();
    }
    void lock(long org) { db.queryForObject("SELECT id FROM organisation WHERE id=? FOR UPDATE",Long.class,org); }
    void audit(long org,String actor,String action) { events.publishEvent(new AuditEvent(org,actor,action,"INTEGRATION",null,null,null,null,"Integrationsverwaltung; keine Inhaltsdaten")); }
    String encode(Object value) { try { return json.writeValueAsString(value); } catch(Exception e) { throw error(HttpStatus.BAD_REQUEST,"Ungültige Daten"); } }
    Map<String,Object> decode(String value) { try { return json.readValue(value,new TypeReference<Map<String,Object>>(){}); } catch(Exception e) { throw new IllegalStateException("Invalid stored integration data",e); } }
    public List<Client> clients(long org) {
        return db.query("SELECT * FROM integration_client WHERE organisation_id=? ORDER BY revoked,expires_at DESC LIMIT 100",(r,n)->new Client(r.getString("id"),r.getString("name"),r.getString("purpose"),List.of(r.getString("scopes").split(",")),r.getTimestamp("expires_at").toInstant(),r.getBoolean("revoked")),org);
    }
    @Transactional
    public Credential issue(long org,String actor,String name,String purpose,List<String> scopes) {
        name=bounded(name,100); purpose=bounded(purpose,200);
        if(scopes==null || scopes.isEmpty() || scopes.stream().anyMatch(s->s==null || !SCOPES.contains(s))) throw error(HttpStatus.BAD_REQUEST,"Unbekannter oder leerer Scope");
        lock(org);
        if(db.queryForObject("SELECT COUNT(*) FROM integration_client WHERE organisation_id=? AND revoked=FALSE AND expires_at>CURRENT_TIMESTAMP",Integer.class,org)>=50) throw error(HttpStatus.CONFLICT,"Maximal 50 aktive Zugänge");
        String id=UUID.randomUUID().toString(), token="jti_"+secret(); Instant expiry=Instant.now().plusSeconds(30*86400);
        var allowed=scopes.stream().distinct().sorted().toList();
        db.update("INSERT INTO integration_client(id,organisation_id,name,purpose,scopes,token_hash,expires_at) VALUES(?,?,?,?,?,?,?)",id,org,name,purpose,String.join(",",allowed),hash(token),Timestamp.from(expiry));
        audit(org,actor,"INTEGRATION_CLIENT_CREATED");
        return new Credential(new Client(id,name,purpose,allowed,expiry,false),token);
    }
    @Transactional
    public void revoke(long org,String actor,String id) {
        if(db.update("UPDATE integration_client SET revoked=TRUE WHERE id=? AND organisation_id=?",id,org)==0) throw error(HttpStatus.NOT_FOUND,"Zugang nicht gefunden");
        audit(org,actor,"INTEGRATION_CLIENT_REVOKED");
    }
    public Identity authenticate(String authorization,String scope) {
        if(authorization==null || !authorization.startsWith("Bearer jti_") || authorization.length()>100) throw error(HttpStatus.UNAUTHORIZED,"API-Zugang erforderlich");
        var rows=db.queryForList("SELECT id,organisation_id,scopes FROM integration_client WHERE token_hash=? AND revoked=FALSE AND expires_at>CURRENT_TIMESTAMP",hash(authorization.substring(7)));
        if(rows.isEmpty()) throw error(HttpStatus.UNAUTHORIZED,"API-Zugang ungültig oder abgelaufen");
        var row=rows.getFirst();
        if(!List.of(row.get("scopes").toString().split(",")).contains(scope)) throw error(HttpStatus.FORBIDDEN,"Scope fehlt");
        String id=row.get("id").toString();
        if(!limits.tryConsume("integration:"+id,120,120).allowed()) throw error(HttpStatus.TOO_MANY_REQUESTS,"API-Limit erreicht");
        return new Identity(((Number)row.get("organisation_id")).longValue(),id);
    }
    public List<Operation> list(long org) {
        return db.query("SELECT * FROM integration_operation WHERE organisation_id=? ORDER BY created_at DESC LIMIT 100",(r,n)->new Operation(r.getString("id"),r.getString("kind"),r.getString("state"),decode(r.getString("payload")),r.getInt("revision"),"SANDBOX"),org);
    }
    public Object availability(long org,String resource,Instant from,Instant to) {
        bounded(resource,80);
        if(!to.isAfter(from) || to.isAfter(from.plusSeconds(31*86400L))) throw error(HttpStatus.BAD_REQUEST,"Zeitraum maximal 31 Tage");
        var rows=db.query("SELECT payload FROM integration_operation WHERE organisation_id=? AND kind='calendar' AND (state='CONFIRMED' OR (state='HELD' AND created_at>?))",(r,n)->decode(r.getString(1)),org,Timestamp.from(Instant.now().minusSeconds(600)));
        var busy=rows.stream().filter(d->resource.equals(d.get("resource")) && instant(d,"start").isBefore(to) && instant(d,"end").isAfter(from)).map(d->Map.of("start",d.get("start"),"end",d.get("end"))).toList();
        return Map.of("mode","SANDBOX","resource",resource,"from",from,"to",to,"busy",busy,"available",busy.isEmpty());
    }
    @Transactional
    public void reset(long org,String actor) {
        lock(org);
        db.update("DELETE FROM integration_request WHERE organisation_id=?",org);
        db.update("DELETE FROM integration_operation WHERE organisation_id=?",org);
        db.update("DELETE FROM integration_webhook WHERE organisation_id=? AND event_type LIKE 'SANDBOX_%'",org);
        audit(org,actor,"INTEGRATION_SANDBOX_RESET");
    }
    @Transactional
    public Operation command(long org,String actor,String key,Command command) {
        key=bounded(key,100);
        if(command==null || command.kind()==null || !KINDS.contains(command.kind()) || command.action()==null) throw error(HttpStatus.BAD_REQUEST,"Unbekannte Aktion");
        Map<String,Object> data=command.data()==null ? Map.of() : new TreeMap<>(command.data());
        if(encode(data).length()>4000) throw error(HttpStatus.BAD_REQUEST,"Nutzdaten zu groß");
        lock(org); // serializes idempotency, calendar overlaps and state changes across replicas
        String fingerprint=hash(encode(new Command(command.kind(),command.operationId(),command.action(),command.expectedRevision(),data)));
        var previous=db.queryForList("SELECT fingerprint,result FROM integration_request WHERE organisation_id=? AND request_key=?",org,key);
        if(!previous.isEmpty()) {
            if(!fingerprint.equals(previous.getFirst().get("fingerprint"))) throw error(HttpStatus.CONFLICT,"Idempotenzschlüssel bereits mit anderen Daten verwendet");
            try { return json.readValue(previous.getFirst().get("result").toString(),Operation.class); }
            catch(Exception e) { throw new IllegalStateException(e); }
        }
        db.update("UPDATE integration_operation SET state='EXPIRED',revision=revision+1 WHERE organisation_id=? AND kind='calendar' AND state='HELD' AND created_at<?",org,Timestamp.from(Instant.now().minusSeconds(600)));
        Operation result;
        if(command.operationId()==null) {
            if(!"create".equals(command.action())) throw error(HttpStatus.BAD_REQUEST,"Erste Aktion muss create sein");
            if(db.queryForObject("SELECT COUNT(*) FROM integration_operation WHERE organisation_id=?",Integer.class,org)>=2000) throw error(HttpStatus.CONFLICT,"Sandbox-Limit erreicht; alte Vorgänge zurücksetzen");
            validate(command.kind(),data);
            if(command.kind().equals("calendar")) checkCalendar(org,data,null);
            String state=switch(command.kind()) { case "calendar"->"HELD"; case "voice"->"HANDOVER_REQUIRED"; case "payment"->"AUTHORIZED"; default->"QUOTED"; };
            result=new Operation(UUID.randomUUID().toString(),command.kind(),state,data,0,"SANDBOX");
            db.update("INSERT INTO integration_operation(id,organisation_id,kind,state,payload) VALUES(?,?,?,?,?)",result.id(),org,result.kind(),result.state(),encode(data));
        } else {
            var found=db.query("SELECT * FROM integration_operation WHERE id=? AND organisation_id=?",(r,n)->new Operation(r.getString("id"),r.getString("kind"),r.getString("state"),decode(r.getString("payload")),r.getInt("revision"),"SANDBOX"),command.operationId(),org);
            if(found.isEmpty()) throw error(HttpStatus.NOT_FOUND,"Vorgang nicht gefunden");
            Operation old=found.getFirst();
            if(!old.kind().equals(command.kind()) || command.expectedRevision()==null || old.revision()!=command.expectedRevision()) throw error(HttpStatus.CONFLICT,"Vorgang wurde inzwischen geändert; neu laden");
            String next=transition(old.kind(),old.state(),command.action());
            Map<String,Object> updated=old.data();
            if(command.action().equals("change")) { validate(old.kind(),data); updated=data; }
            else if(!data.isEmpty()) throw error(HttpStatus.BAD_REQUEST,"Diese Aktion nimmt keine neuen Nutzdaten entgegen");
            result=new Operation(old.id(),old.kind(),next,updated,old.revision()+1,"SANDBOX");
            db.update("UPDATE integration_operation SET state=?,payload=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND organisation_id=?",next,encode(updated),result.revision(),old.id(),org);
        }
        db.update("INSERT INTO integration_request(organisation_id,request_key,fingerprint,result) VALUES(?,?,?,?)",org,key,fingerprint,encode(result));
        db.update("INSERT INTO integration_webhook(id,organisation_id,event_type) VALUES(?,?,?)",UUID.randomUUID().toString(),org,"SANDBOX_"+result.kind().toUpperCase(Locale.ROOT)+"_"+result.state());
        audit(org,actor,"INTEGRATION_SANDBOX_CHANGED");
        return result;
    }
    private void validate(String kind,Map<String,Object> data) {
        Set<String> keys=switch(kind) {
            case "calendar"->Set.of("resource","start","end");
            case "voice"->Set.of("reference","consent","callbackRequested");
            case "payment"->Set.of("reference","amountMinor","currency","feeMinor");
            default->Set.of("reference","pickup","destination","accessible","consent");
        };
        if(!keys.equals(data.keySet())) throw error(HttpStatus.BAD_REQUEST,"Felder stimmen nicht mit dem Sandbox-Vertrag überein");
        for(Object value:data.values()) if(value==null || value.toString().length()>160) throw error(HttpStatus.BAD_REQUEST,"Ungültiges Feld");
        if(kind.equals("calendar")) {
            bounded(text(data,"resource"),80);
            Instant start=instant(data,"start"),end=instant(data,"end");
            if(!end.isAfter(start) || end.isAfter(start.plusSeconds(28800)) || start.isBefore(Instant.now()) || start.isAfter(Instant.now().plusSeconds(365*86400L))) throw error(HttpStatus.BAD_REQUEST,"Termin muss zukünftig sein und maximal acht Stunden dauern");
        } else {
            bounded(text(data,"reference"),80);
            if(kind.equals("voice")) {
                if(!(data.get("consent") instanceof Boolean) || !(data.get("callbackRequested") instanceof Boolean)) throw error(HttpStatus.BAD_REQUEST,"Einwilligungsmarker und Rückrufentscheidung fehlen");
            }
            if(kind.equals("transport")) {
                if(!Boolean.TRUE.equals(data.get("consent")) || !(data.get("accessible") instanceof Boolean)) throw error(HttpStatus.BAD_REQUEST,"Ausdrückliche Transportfreigabe erforderlich");
                bounded(text(data,"pickup"),160); bounded(text(data,"destination"),160);
            }
            if(kind.equals("payment")) {
                long amount=money(data.get("amountMinor")),fee=money(data.get("feeMinor"));
                if(amount<1 || amount>10000000 || fee>amount || !Set.of("EUR","USD","CHF").contains(text(data,"currency"))) throw error(HttpStatus.BAD_REQUEST,"Betrag, Aufteilung oder Währung ungültig");
            }
        }
    }
    private long money(Object value) {
        if(!(value instanceof Integer || value instanceof Long) || ((Number)value).longValue()<0) throw error(HttpStatus.BAD_REQUEST,"Betrag muss eine nichtnegative Ganzzahl in kleinster Währungseinheit sein");
        return ((Number)value).longValue();
    }
    private static String text(Map<String,Object> data,String key) { if(!(data.get(key) instanceof String s)) throw error(HttpStatus.BAD_REQUEST,"Textfeld ungültig"); return s; }
    private static Instant instant(Map<String,Object> data,String key) { try{return Instant.parse(text(data,key));}catch(Exception e){throw error(HttpStatus.BAD_REQUEST,"Zeitpunkt mit UTC-Offset erforderlich");} }
    private void checkCalendar(long org,Map<String,Object> data,String ignored) {
        var active=db.query("SELECT * FROM integration_operation WHERE organisation_id=? AND kind='calendar' AND state IN ('HELD','CONFIRMED')",(r,n)->new Operation(r.getString("id"),r.getString("kind"),r.getString("state"),decode(r.getString("payload")),r.getInt("revision"),"SANDBOX"),org);
        for(Operation o:active) if(Objects.equals(data.get("resource"),o.data().get("resource")) && !o.id().equals(ignored)
            && instant(data,"start").isBefore(instant(o.data(),"end")) && instant(data,"end").isAfter(instant(o.data(),"start"))) throw error(HttpStatus.CONFLICT,"Ressource ist in diesem Zeitraum belegt");
    }
    private String transition(String kind,String state,String action) {
        String next=switch(kind+":"+state+":"+action) {
            case "calendar:HELD:confirm"->"CONFIRMED";
            case "calendar:HELD:cancel","calendar:CONFIRMED:cancel"->"CANCELLED";
            case "voice:HANDOVER_REQUIRED:accept"->"ACCEPTED";
            case "voice:ACCEPTED:complete"->"COMPLETED";
            case "payment:AUTHORIZED:capture"->"CAPTURED";
            case "payment:AUTHORIZED:cancel"->"CANCELLED";
            case "payment:CAPTURED:refund","payment:RECONCILED:refund"->"REFUNDED";
            case "payment:CAPTURED:reconcile"->"RECONCILED";
            case "payment:RECONCILED:payout"->"PAID_OUT";
            case "transport:QUOTED:book"->"BOOKED";
            case "transport:BOOKED:change"->"BOOKED";
            case "transport:QUOTED:cancel","transport:BOOKED:cancel"->"CANCELLED";
            default->null;
        };
        if(next==null) throw error(HttpStatus.CONFLICT,"Übergang ist in diesem Zustand nicht erlaubt");
        return next;
    }
    public List<Map<String,Object>> webhooks(long org) { return db.queryForList("SELECT id,event_type,state,attempts,created_at FROM integration_webhook WHERE organisation_id=? ORDER BY created_at DESC LIMIT 100",org); }
    public Object signedExample(long org,String id) {
        var found=db.queryForList("SELECT event_type FROM integration_webhook WHERE organisation_id=? AND id=?",org,id);
        if(found.isEmpty()) throw error(HttpStatus.NOT_FOUND,"Ereignis nicht gefunden");
        String key=secret(),body=encode(Map.of("id",id,"event",found.getFirst().get("event_type"),"mode","SANDBOX"));
        long timestamp=Instant.now().getEpochSecond();
        return Map.of("mode","SANDBOX","body",body,"timestamp",timestamp,"signature",WebhookEnvelope.sign(key,timestamp,body),"oneTimeTestKey",key,"notice","Nur lokales Prüfbeispiel; kein Versand. Empfänger müssen zusätzlich Ereignis-IDs dauerhaft deduplizieren.");
    }
    @Transactional
    public Map<String,Object> deliver(long org,String actor,String id,boolean simulateFailure) {
        lock(org);
        var rows=db.queryForList("SELECT state,attempts FROM integration_webhook WHERE organisation_id=? AND id=?",org,id);
        if(rows.isEmpty()) throw error(HttpStatus.NOT_FOUND,"Ereignis nicht gefunden");
        var row=rows.getFirst(); int attempts=((Number)row.get("attempts")).intValue();
        if("DELIVERED_SANDBOX".equals(row.get("state"))) return Map.of("state","DELIVERED_SANDBOX","attempts",attempts);
        if(attempts>=5) throw error(HttpStatus.CONFLICT,"Maximal fünf Zustellversuche erreicht");
        String state=simulateFailure ? "FAILED_SANDBOX" : "DELIVERED_SANDBOX";
        db.update("UPDATE integration_webhook SET state=?,attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND organisation_id=?",state,id,org);
        audit(org,actor,"INTEGRATION_WEBHOOK_TESTED");
        return Map.of("state",state,"attempts",attempts+1,"mode","SANDBOX");
    }
}

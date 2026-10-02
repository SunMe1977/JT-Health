package at.jtphysio.integration;

import com.fasterxml.jackson.databind.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static at.jtphysio.integration.IntegrationService.*;

/** Network adapter for the explicitly simulated reference provider, never arbitrary destinations. */
@Service
public class ReferenceGateway {
    private final JdbcTemplate db;
    private final IntegrationService integration;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final boolean enabled;
    private final String base,key;
    private final byte[] encryptionKey;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    public ReferenceGateway(JdbcTemplate db,IntegrationService integration,ObjectMapper json,PlatformTransactionManager manager,
            @Value("${app.reference.enabled:false}") boolean enabled,@Value("${app.reference.url:http://reference-provider:8080}") String base,@Value("${app.reference.key:}") String key) {
        this.db=db;this.integration=integration;this.json=json;this.tx=new TransactionTemplate(manager);this.enabled=enabled;this.base=base;this.key=key;
        this.encryptionKey=HexFormat.of().parseHex(hash("JT-Health-reference-encryption-v1:"+key));
        if(enabled && (key.length()<32 || !Set.of("reference-provider","localhost","127.0.0.1").contains(URI.create(base).getHost()) || !"http".equals(URI.create(base).getScheme()))) throw new IllegalStateException("Reference provider requires an internal URL and a strong dedicated key");
    }
    public boolean enabled() {return enabled;}
    private void ready() {if(!enabled) throw error(HttpStatus.SERVICE_UNAVAILABLE,"Referenzanbieter nicht eingerichtet");}
    private String encrypt(String text) {
        try {
            byte[] nonce=new byte[12];new SecureRandom().nextBytes(nonce);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(encryptionKey,"AES"),new GCMParameterSpec(128,nonce));
            byte[] encoded=cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(nonce)+"."+Base64.getEncoder().encodeToString(encoded);
        }catch(Exception e){throw new IllegalStateException("Reference secret encryption failed");}
    }
    private String decrypt(String text) {
        try {
            String[] parts=text.split("\\.");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(encryptionKey,"AES"),new GCMParameterSpec(128,Base64.getDecoder().decode(parts[0])));
            return new String(cipher.doFinal(Base64.getDecoder().decode(parts[1])),StandardCharsets.UTF_8);
        }catch(Exception e){throw error(HttpStatus.CONFLICT,"Verbindungsschlüssel geändert; Anbieter erneut verbinden");}
    }
    JsonNode exchange(String path,String token,String body,Map<String,String> headers) {
        ready();
        try {
            var builder=HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(20)).header("Content-Type",path.equals("/oauth/token")?"application/x-www-form-urlencoded":"application/json");
            if(token==null) builder.header("X-Reference-Key",key); else builder.header("Authorization","Bearer "+token);
            headers.forEach(builder::header);
            if(body==null)builder.GET();else builder.POST(HttpRequest.BodyPublishers.ofString(body));
            var response=http.send(builder.build(),HttpResponse.BodyHandlers.ofInputStream());
            byte[] bytes;try(var input=response.body()){bytes=input.readNBytes(256001);}
            if(bytes.length>256000)throw error(HttpStatus.BAD_GATEWAY,"Referenzantwort zu groß");
            var result=json.readTree(bytes);
            if(response.statusCode()<200 || response.statusCode()>=300) {
                HttpStatus status=HttpStatus.resolve(response.statusCode());
                if(status==null || status.is5xxServerError())status=HttpStatus.BAD_GATEWAY;
                throw error(status,"Referenzanbieter: "+result.path("message").asText("Anfrage abgelehnt").substring(0,Math.min(200,result.path("message").asText("Anfrage abgelehnt").length())));
            }
            return result;
        }catch(org.springframework.web.server.ResponseStatusException e){throw e;}
        catch(InterruptedException e){Thread.currentThread().interrupt();throw error(HttpStatus.SERVICE_UNAVAILABLE,"Referenzanfrage unterbrochen");}
        catch(Exception e){throw error(HttpStatus.BAD_GATEWAY,"Referenzanbieter nicht erreichbar");}
    }
    private Map<String,Object> connection(long org) {
        ready();
        var rows=db.queryForList("SELECT * FROM reference_connection WHERE organisation_id=? AND expires_at>CURRENT_TIMESTAMP",org);
        if(rows.isEmpty())throw error(HttpStatus.CONFLICT,"Anbieter zuerst über OAuth verbinden");
        return rows.getFirst();
    }
    public Object status(long org) {
        var rows=db.queryForList("SELECT expires_at,subscribed_at FROM reference_connection WHERE organisation_id=?",org);
        Map<String,Object> result=new LinkedHashMap<>();result.put("enabled",enabled);result.put("mode","REFERENCE_SIMULATION");
        result.put("connected",enabled && !rows.isEmpty() && ((Timestamp)rows.getFirst().get("expires_at")).toInstant().isAfter(Instant.now()));
        if(!rows.isEmpty()){result.put("expiresAt",rows.getFirst().get("expires_at"));result.put("subscribed",rows.getFirst().get("subscribed_at")!=null);}
        result.put("deliveries",db.queryForList("SELECT id,event_id,state,attempts,updated_at FROM reference_delivery WHERE organisation_id=? ORDER BY updated_at DESC LIMIT 30",org));
        result.put("inbound",db.queryForList("SELECT id,event_type,reference_id,created_at FROM reference_inbound WHERE organisation_id=? ORDER BY created_at DESC LIMIT 30",org));
        return result;
    }
    public Object start(long org,long user,String actor) {
        var metadata=exchange("/.well-known/smart-configuration",null,null,Map.of());
        if(!metadata.path("code_challenge_methods_supported").toString().contains("S256"))throw error(HttpStatus.BAD_GATEWAY,"PKCE S256 fehlt");
        String state=secret(),verifier=secret();
        String challenge=Base64.getUrlEncoder().withoutPadding().encodeToString(HexFormat.of().parseHex(hash(verifier)));
        var result=exchange("/oauth/prepare",null,integration.encode(Map.of("tenant",org,"state",state,"challenge",challenge)),Map.of());
        String path=result.path("authorizationPath").asText();
        if(!path.matches("/reference-provider/oauth/authorize\\?request=[A-Za-z0-9_-]+"))throw error(HttpStatus.BAD_GATEWAY,"Autorisierungsziel ungültig");
        db.update("INSERT INTO reference_oauth_state(state_hash,organisation_id,user_id,verifier_cipher,expires_at) VALUES(?,?,?,?,?)",hash(state),org,user,encrypt(verifier),Timestamp.from(Instant.now().plusSeconds(600)));
        integration.audit(org,actor,"REFERENCE_OAUTH_STARTED");
        return Map.of("authorizationPath",path,"mode","REFERENCE_SIMULATION");
    }
    public Object finish(long org,long user,String actor,String state,String code) {
        bounded(state,100);bounded(code,100);
        String verifier=tx.execute(status->{
            var rows=db.queryForList("SELECT verifier_cipher FROM reference_oauth_state WHERE state_hash=? AND organisation_id=? AND user_id=? AND expires_at>CURRENT_TIMESTAMP FOR UPDATE",hash(state),org,user);
            if(rows.isEmpty())throw error(HttpStatus.BAD_REQUEST,"OAuth-Zustand ungültig, abgelaufen oder bereits verwendet");
            db.update("DELETE FROM reference_oauth_state WHERE state_hash=?",hash(state));
            return decrypt(rows.getFirst().get("verifier_cipher").toString());
        });
        var response=exchange("/oauth/token",null,"grant_type=authorization_code&code="+java.net.URLEncoder.encode(code,StandardCharsets.UTF_8)+"&code_verifier="+java.net.URLEncoder.encode(verifier,StandardCharsets.UTF_8),Map.of());
        String access=bounded(response.path("access_token").asText(),200);
        if(!"Bearer".equals(response.path("token_type").asText()) || !response.path("patient").asText().equals("sim-"+org))throw error(HttpStatus.BAD_GATEWAY,"OAuth-Patientenkontext ungültig");
        tx.executeWithoutResult(status->{integration.lock(org);db.update("DELETE FROM reference_connection WHERE organisation_id=?",org);db.update("INSERT INTO reference_connection(organisation_id,token_cipher,expires_at) VALUES(?,?,?)",org,encrypt(access),Timestamp.from(Instant.now().plusSeconds(Math.min(3600,response.path("expires_in").asLong(0)))));});
        integration.audit(org,actor,"REFERENCE_OAUTH_CONNECTED");return status(org);
    }
    public void disconnect(long org,String actor) {
        var rows=db.queryForList("SELECT token_cipher FROM reference_connection WHERE organisation_id=?",org);
        if(!rows.isEmpty())try { exchange("/oauth/revoke",decrypt(rows.getFirst().get("token_cipher").toString()),"{}",Map.of()); }
        catch(org.springframework.web.server.ResponseStatusException e){if(e.getStatusCode().value()!=401)throw e;}
        db.update("DELETE FROM reference_connection WHERE organisation_id=?",org);
        integration.audit(org,actor,"REFERENCE_OAUTH_REVOKED");
    }
    public Object operations(long org) {return exchange("/operations",decrypt(connection(org).get("token_cipher").toString()),null,Map.of());}
    public Object command(long org,String actor,String key,IntegrationService.Command command) {
        bounded(key,100);
        var result=exchange("/commands",decrypt(connection(org).get("token_cipher").toString()),integration.encode(command),Map.of("Idempotency-Key",key));
        integration.audit(org,actor,"REFERENCE_OPERATION_CHANGED");return result;
    }
    public Object smart(long org) {
        String token=decrypt(connection(org).get("token_cipher").toString());
        return Map.of("mode","REFERENCE_SIMULATION","patient",exchange("/fhir/Patient/sim-"+org,token,null,Map.of()),"documents",exchange("/fhir/DocumentReference",token,null,Map.of()));
    }
    public void subscribe(long org,String actor) {
        String token=decrypt(connection(org).get("token_cipher").toString());
        var response=exchange("/webhooks/subscribe",token,"{}",Map.of());
        db.update("UPDATE reference_connection SET webhook_cipher=?,subscribed_at=CURRENT_TIMESTAMP WHERE organisation_id=?",encrypt(bounded(response.path("secret").asText(),200)),org);
        integration.audit(org,actor,"REFERENCE_WEBHOOK_SUBSCRIBED");
    }
    public Object testEvent(long org,String actor,int failures) {
        if(failures<0 || failures>3)throw error(HttpStatus.BAD_REQUEST,"Maximal drei simulierte Zustellfehler");
        var connection=connection(org);
        if(connection.get("webhook_cipher")==null)throw error(HttpStatus.CONFLICT,"Webhook zuerst abonnieren");
        exchange("/webhooks/failures",decrypt(connection.get("token_cipher").toString()),integration.encode(Map.of("count",failures)),Map.of());
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO integration_webhook(id,organisation_id,event_type) VALUES(?,?,?)",id,org,"REFERENCE_TEST_EVENT");
        integration.audit(org,actor,"REFERENCE_WEBHOOK_TRIGGERED");return Map.of("id",id);
    }
    public void sendEvent(long org,String id,String event) {
        var connection=connection(org);
        String body=integration.encode(Map.of("id",id,"event",event,"mode","REFERENCE_SIMULATION"));
        long stamp=Instant.now().getEpochSecond();
        exchange("/webhooks/receive",decrypt(connection.get("token_cipher").toString()),body,Map.of("X-JT-Timestamp",Long.toString(stamp),"X-JT-Signature",WebhookEnvelope.sign(decrypt(connection.get("webhook_cipher").toString()),stamp,body)));
    }
    public void inbound(String timestamp,String signature,String body) {
        ready();long stamp;
        try{stamp=Long.parseLong(timestamp);}catch(Exception e){throw error(HttpStatus.UNAUTHORIZED,"Signatur fehlt");}
        if(body.length()>64000 || !WebhookEnvelope.verify(key,stamp,body,signature,Instant.now()))throw error(HttpStatus.UNAUTHORIZED,"Signatur ungültig oder abgelaufen");
        var data=integration.decode(body);long org;
        if(!(data.get("organisationId") instanceof Number number))throw error(HttpStatus.BAD_REQUEST,"Mandant fehlt");else org=number.longValue();
        connection(org);
        String id=bounded(Objects.toString(data.get("id"),""),80),reference=bounded(Objects.toString(data.get("reference"),""),80);
        if(!"VOICE_HANDOVER_REQUIRED".equals(data.get("event")))throw error(HttpStatus.BAD_REQUEST,"Ereignistyp ungültig");
        tx.executeWithoutResult(status->{integration.lock(org);var rows=db.queryForList("SELECT organisation_id,reference_id FROM reference_inbound WHERE id=?",id);
            if(!rows.isEmpty()){if(((Number)rows.getFirst().get("organisation_id")).longValue()!=org || !reference.equals(rows.getFirst().get("reference_id")))throw error(HttpStatus.CONFLICT,"Ereignis-ID bereits anders verwendet");return;}
            db.update("INSERT INTO reference_inbound(id,organisation_id,event_type,reference_id) VALUES(?,?,?,?)",id,org,"VOICE_HANDOVER_REQUIRED",reference);
            integration.audit(org,"reference-provider","REFERENCE_VOICE_RECEIVED");
        });
    }
}

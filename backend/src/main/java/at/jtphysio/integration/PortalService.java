package at.jtphysio.integration;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.security.RateLimitStore;
import static at.jtphysio.integration.IntegrationService.*;

/** One-time, patient-bound invitations. Portal bearer sessions stay in browser memory. */
@Service
public class PortalService {
    private final JdbcTemplate db;
    private final IntegrationService integrations;
    private final RateLimitStore limits;
    public PortalService(JdbcTemplate db,IntegrationService integrations,RateLimitStore limits) {this.db=db;this.integrations=integrations;this.limits=limits;}
    public record PatientIdentity(long organisationId,long patientId,String accessId) {}
    public record Report(String id,String title,String content,String source,String createdAt) {}
    private void patient(long org,long patient) {
        if(db.queryForObject("SELECT COUNT(*) FROM patient WHERE id=? AND organisation_id=?",Integer.class,patient,org)!=1) throw error(HttpStatus.NOT_FOUND,"Patient nicht gefunden");
    }
    @Transactional
    public Object invite(long org,String actor,long patient,boolean verified) {
        patient(org,patient);
        if(!verified) throw error(HttpStatus.BAD_REQUEST,"Identität und sicherer Übergabeweg müssen vorher geprüft werden");
        integrations.lock(org);
        db.update("UPDATE portal_access SET revoked=TRUE WHERE organisation_id=? AND patient_id=? AND access_type='INVITE'",org,patient);
        String token="jtp_"+secret();
        db.update("INSERT INTO portal_access(id,organisation_id,patient_id,token_hash,access_type,expires_at) VALUES(?,?,?,?,?,?)",UUID.randomUUID().toString(),org,patient,hash(token),"INVITE",Timestamp.from(Instant.now().plusSeconds(900)));
        integrations.audit(org,actor,"PORTAL_INVITATION_CREATED");
        return Map.of("invitation",token,"expiresInSeconds",900,"patientId",patient);
    }
    @Transactional
    public Object activate(String token,String ip) {
        if(!limits.tryConsume("portal-activate:"+ip,10,5).allowed()) throw error(HttpStatus.TOO_MANY_REQUESTS,"Zu viele Versuche");
        var identity=find(token,"INVITE");
        int changed=db.update("UPDATE portal_access SET revoked=TRUE WHERE id=? AND revoked=FALSE AND expires_at>CURRENT_TIMESTAMP",identity.accessId());
        if(changed!=1) throw error(HttpStatus.UNAUTHORIZED,"Einladung bereits verwendet");
        String session="jtp_"+secret();
        db.update("INSERT INTO portal_access(id,organisation_id,patient_id,token_hash,access_type,expires_at) VALUES(?,?,?,?,?,?)",UUID.randomUUID().toString(),identity.organisationId(),identity.patientId(),hash(session),"SESSION",Timestamp.from(Instant.now().plusSeconds(3600)));
        integrations.audit(identity.organisationId(),"patient-portal","PORTAL_SESSION_CREATED");
        return Map.of("token",session,"expiresInSeconds",3600);
    }
    private PatientIdentity find(String token,String type) {
        if(token==null || !token.startsWith("jtp_") || token.length()>100) throw error(HttpStatus.UNAUTHORIZED,"Patientenzugang erforderlich");
        var found=db.query("SELECT id,organisation_id,patient_id FROM portal_access WHERE token_hash=? AND access_type=? AND revoked=FALSE AND expires_at>CURRENT_TIMESTAMP",(r,n)->new PatientIdentity(r.getLong("organisation_id"),r.getLong("patient_id"),r.getString("id")),hash(token),type);
        if(found.isEmpty()) throw error(HttpStatus.UNAUTHORIZED,"Patientenzugang ungültig oder abgelaufen");
        return found.getFirst();
    }
    public PatientIdentity authenticate(String auth) {
        var identity=find(auth!=null && auth.startsWith("Bearer ") ? auth.substring(7):null,"SESSION");
        if(!limits.tryConsume("portal:"+identity.accessId(),120,60).allowed()) throw error(HttpStatus.TOO_MANY_REQUESTS,"Zu viele Anfragen");
        return identity;
    }
    public void logout(PatientIdentity identity) {db.update("UPDATE portal_access SET revoked=TRUE WHERE id=?",identity.accessId());}
    @Transactional
    public void revoke(long org,String actor,long patient) {
        patient(org,patient); db.update("UPDATE portal_access SET revoked=TRUE WHERE organisation_id=? AND patient_id=?",org,patient);
        integrations.audit(org,actor,"PORTAL_ACCESS_REVOKED");
    }
    public Object overview(PatientIdentity p) {
        return Map.of("patient",db.queryForMap("SELECT id,first_name,last_name FROM patient WHERE id=? AND organisation_id=?",p.patientId(),p.organisationId()),
            "reports",reports(p),"professionals",db.queryForList("SELECT id,display_name FROM app_user WHERE organisation_id=? AND enabled=TRUE AND role IN ('ADMIN','THERAPIST') ORDER BY display_name",p.organisationId()),
            "grants",db.queryForList("SELECT user_id,expires_at FROM portal_grant WHERE patient_id=? AND expires_at>CURRENT_TIMESTAMP",p.patientId()));
    }
    private List<Report> reports(PatientIdentity p) {return db.query("SELECT * FROM portal_report WHERE patient_id=? AND organisation_id=? ORDER BY created_at DESC LIMIT 100",(r,n)->new Report(r.getString("id"),r.getString("title"),r.getString("content"),r.getString("source"),r.getTimestamp("created_at").toInstant().toString()),p.patientId(),p.organisationId());}
    @Transactional
    public Report upload(PatientIdentity p,String title,String content,String source) {
        title=bounded(title,150); content=bounded(content,50000);
        if(source==null || !Set.of("TEXT_UPLOAD","INTAKE","FHIR_IMPORT","PDF_OCR").contains(source)) throw error(HttpStatus.BAD_REQUEST,"Quelle ungültig");
        integrations.lock(p.organisationId());
        if(db.queryForObject("SELECT COUNT(*) FROM portal_report WHERE patient_id=?",Integer.class,p.patientId())>=100) throw error(HttpStatus.CONFLICT,"Maximal 100 Berichte; alte Berichte zuerst löschen");
        String id=UUID.randomUUID().toString();
        db.update("INSERT INTO portal_report(id,organisation_id,patient_id,title,content,source) VALUES(?,?,?,?,?,?)",id,p.organisationId(),p.patientId(),title,content,source);
        integrations.audit(p.organisationId(),"patient-portal","PORTAL_REPORT_CREATED");
        return new Report(id,title,content,source,Instant.now().toString());
    }
    @Transactional
    public void delete(PatientIdentity p,String id) {
        if(db.update("DELETE FROM portal_report WHERE id=? AND patient_id=? AND organisation_id=?",id,p.patientId(),p.organisationId())==0) throw error(HttpStatus.NOT_FOUND,"Bericht nicht gefunden");
        integrations.audit(p.organisationId(),"patient-portal","PORTAL_REPORT_DELETED");
    }
    @Transactional
    public void grant(PatientIdentity p,long user,boolean allow) {
        if(allow && db.queryForObject("SELECT COUNT(*) FROM app_user WHERE id=? AND organisation_id=? AND enabled=TRUE AND role IN ('ADMIN','THERAPIST')",Integer.class,user,p.organisationId())!=1) throw error(HttpStatus.NOT_FOUND,"Behandelnde Person nicht verfügbar");
        integrations.lock(p.organisationId());
        db.update("DELETE FROM portal_grant WHERE patient_id=? AND user_id=?",p.patientId(),user);
        if(allow) db.update("INSERT INTO portal_grant(patient_id,user_id,expires_at) VALUES(?,?,?)",p.patientId(),user,Timestamp.from(Instant.now().plusSeconds(30*86400L)));
        integrations.audit(p.organisationId(),"patient-portal",allow ? "PORTAL_SHARING_GRANTED":"PORTAL_SHARING_REVOKED");
    }
    public Object summary(PatientIdentity p,String id) {
        Report report=reports(p).stream().filter(r->r.id().equals(id)).findFirst().orElseThrow(()->error(HttpStatus.NOT_FOUND,"Bericht nicht gefunden"));
        String excerpt=report.content().substring(0,Math.min(1200,report.content().length()));
        return Map.of("status","DRAFT_REQUIRES_REVIEW","method","SOURCE_EXCERPT_NO_AI","sourceId",id,"sourceTitle",report.title(),"excerpt",excerpt,"truncated",report.content().length()>1200,"notice","Automatischer Quellenauszug, keine medizinische Bewertung. Vor Übernahme fachlich prüfen.");
    }
    public Object shared(long org,long patient,long user,String actor) {
        patient(org,patient);
        if(db.queryForObject("SELECT COUNT(*) FROM portal_grant g JOIN app_user u ON u.id=g.user_id WHERE g.patient_id=? AND g.user_id=? AND g.expires_at>CURRENT_TIMESTAMP AND u.enabled=TRUE AND u.organisation_id=? AND u.role IN ('ADMIN','THERAPIST')",Integer.class,patient,user,org)!=1) throw error(HttpStatus.FORBIDDEN,"Keine aktuelle Patientenfreigabe");
        integrations.audit(org,actor,"PORTAL_SHARED_REPORTS_READ");
        return reports(new PatientIdentity(org,patient,"staff"));
    }
}

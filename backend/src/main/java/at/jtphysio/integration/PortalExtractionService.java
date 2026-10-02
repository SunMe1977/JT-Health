package at.jtphysio.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.security.RateLimitStore;
import java.net.URI;
import java.net.http.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static at.jtphysio.integration.IntegrationService.*;

@Service
public class PortalExtractionService {
    public static final int MAX_BYTES=8*1024*1024;
    private final JdbcTemplate db;
    private final PortalService portal;
    private final IntegrationService integration;
    private final RateLimitStore limits;
    private final ObjectMapper json;
    private final String url,key;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    public PortalExtractionService(JdbcTemplate db,PortalService portal,IntegrationService integration,RateLimitStore limits,ObjectMapper json,
            @Value("${app.documents.url:}") String url,@Value("${app.documents.key:}") String key) {
        this.db=db;this.portal=portal;this.integration=integration;this.limits=limits;this.json=json;this.url=url;this.key=key;
    }
    public Object extract(PortalService.PatientIdentity p,byte[] bytes) {
        if(url.isBlank() || key.length()<32) throw error(HttpStatus.SERVICE_UNAVAILABLE,"PDF/OCR-Dienst nicht eingerichtet");
        if(bytes.length<5 || bytes.length>MAX_BYTES || !new String(bytes,0,5,java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-")) throw error(HttpStatus.BAD_REQUEST,"PDF bis 8 MiB erforderlich");
        if(!limits.tryConsume("pdf:"+p.patientId(),4,1).allowed()) throw error(HttpStatus.TOO_MANY_REQUESTS,"PDF-Limit erreicht; bitte später erneut versuchen");
        if(db.queryForObject("SELECT COUNT(*) FROM portal_extraction WHERE patient_id=? AND expires_at>CURRENT_TIMESTAMP",Integer.class,p.patientId())>=5) throw error(HttpStatus.CONFLICT,"Maximal fünf offene PDF-Prüfungen; zuerst übernehmen oder eine Stunde warten");
        try {
            var request=HttpRequest.newBuilder(URI.create(url+"/extract")).timeout(Duration.ofSeconds(65)).header("Authorization","Bearer "+key).header("Content-Type","application/pdf").POST(HttpRequest.BodyPublishers.ofByteArray(bytes)).build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
            byte[] body;
            try(var stream=response.body()) {body=stream.readNBytes(400001);}
            if(response.statusCode()!=200 || body.length>400000) throw error(HttpStatus.UNPROCESSABLE_ENTITY,"PDF konnte nicht gelesen werden: maximal 20 Seiten, unverschlüsselt; OCR kann erneut versucht werden");
            var parsed=json.readTree(body);String text=bounded(parsed.path("text").asText(),55000);
            String checksum=HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));
            if(!checksum.equals(parsed.path("sha256").asText())) throw error(HttpStatus.BAD_GATEWAY,"Dokumentprüfsumme stimmt nicht überein");
            String id=UUID.randomUUID().toString();
            db.update("INSERT INTO portal_extraction(id,organisation_id,patient_id,original_pdf,sha256,extracted_text,page_metadata,expires_at) VALUES(?,?,?,?,?,?,?,?)",id,p.organisationId(),p.patientId(),bytes,checksum,text,parsed.path("pages").toString(),Timestamp.from(Instant.now().plusSeconds(3600)));
            integration.audit(p.organisationId(),"patient-portal","PORTAL_PDF_EXTRACTED");
            return Map.of("id",id,"text",text,"sha256",checksum,"pages",parsed.path("pages"),"requiresReview",true);
        } catch(org.springframework.web.server.ResponseStatusException e) {throw e;}
        catch(InterruptedException e) {Thread.currentThread().interrupt();throw error(HttpStatus.SERVICE_UNAVAILABLE,"PDF-Verarbeitung unterbrochen");}
        catch(Exception e) {throw error(HttpStatus.BAD_GATEWAY,"PDF/OCR-Dienst nicht erreichbar");}
    }
    @Transactional
    public Object confirm(PortalService.PatientIdentity p,String id,String title,String corrected,boolean reviewed) {
        if(!reviewed) throw error(HttpStatus.BAD_REQUEST,"Erkannten Text zuerst anhand des Originals prüfen");
        var rows=db.queryForList("SELECT * FROM portal_extraction WHERE id=? AND patient_id=? AND organisation_id=? AND expires_at>CURRENT_TIMESTAMP FOR UPDATE",id,p.patientId(),p.organisationId());
        if(rows.isEmpty()) throw error(HttpStatus.NOT_FOUND,"PDF-Prüfung abgelaufen oder bereits übernommen");
        var row=rows.getFirst();
        var report=portal.upload(p,title,corrected,"PDF_OCR");
        db.update("INSERT INTO portal_attachment(report_id,original_pdf,sha256,page_metadata) VALUES(?,?,?,?)",report.id(),row.get("original_pdf"),row.get("sha256"),row.get("page_metadata"));
        db.update("DELETE FROM portal_extraction WHERE id=?",id);
        return report;
    }
    public byte[] original(PortalService.PatientIdentity p,String report) {
        var rows=db.query("SELECT a.original_pdf FROM portal_attachment a JOIN portal_report r ON r.id=a.report_id WHERE r.id=? AND r.patient_id=? AND r.organisation_id=?",(rs,n)->rs.getBytes(1),report,p.patientId(),p.organisationId());
        if(rows.isEmpty()) throw error(HttpStatus.NOT_FOUND,"Original nicht gefunden");
        return rows.getFirst();
    }
}

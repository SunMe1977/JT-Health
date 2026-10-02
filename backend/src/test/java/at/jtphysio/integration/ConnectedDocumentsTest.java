package at.jtphysio.integration;
import static org.assertj.core.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import at.jtphysio.user.AppUserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties="spring.datasource.url=jdbc:h2:mem:connected-documents;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class ConnectedDocumentsTest {
    @Autowired JdbcTemplate db;@Autowired PortalService portal;@Autowired ClinicalSummaryService summaries;@Autowired PortalExtractionService extraction;@Autowired AppUserRepository users;@Autowired ObjectMapper json;
    private PortalService.PatientIdentity identity() {
        long org=users.findByUsername("admin").orElseThrow().getOrganisation().getId();
        db.update("INSERT INTO patient(organisation_id,first_name,last_name) VALUES(?,?,?)",org,"Synthetic",UUID.randomUUID().toString());
        return new PortalService.PatientIdentity(org,db.queryForObject("SELECT MAX(id) FROM patient WHERE organisation_id=?",Long.class,org),"test");
    }
    @Test void summaryRequiresGrantAndHumanReviewAndRetainsSimulationLabel() {
        var p=identity();long user=users.findByUsername("admin").orElseThrow().getId();
        var report=portal.upload(p,"Synthetic report","No pain today. Mobility unchanged.","TEXT_UPLOAD");String key=UUID.randomUUID().toString();
        assertThatThrownBy(()->summaries.generate(p.organisationId(),p.patientId(),user,"test",report.id(),key,true)).isInstanceOf(ResponseStatusException.class);
        portal.grant(p,user,true);
        var result=json.valueToTree(summaries.generate(p.organisationId(),p.patientId(),user,"test",report.id(),key,true)).get(0);
        assertThat(result.path("status").asText()).isEqualTo("DRAFT_REQUIRES_REVIEW");assertThat(result.path("provider").asText()).isEqualTo("REFERENCE_SIMULATION");
        assertThat(json.valueToTree(summaries.generate(p.organisationId(),p.patientId(),user,"test",report.id(),key,true)).size()).isEqualTo(1);
        String id=result.path("id").asText(),content=result.path("content").asText();
        assertThatThrownBy(()->summaries.review(p.organisationId(),p.patientId(),user,"test",report.id(),id,0,true,false,content)).isInstanceOf(ResponseStatusException.class);
        summaries.review(p.organisationId(),p.patientId(),user,"test",report.id(),id,0,true,true,content);
        assertThatThrownBy(()->summaries.review(p.organisationId(),p.patientId(),user,"test",report.id(),id,0,true,true,content)).isInstanceOf(ResponseStatusException.class);
        portal.grant(p,user,false);
        assertThatThrownBy(()->summaries.list(p.organisationId(),p.patientId(),user,"test",report.id())).isInstanceOf(ResponseStatusException.class);
    }
    @Test void externalAiNeedsExplicitConsentAndQuotesMustExist() {
        var p=identity();long user=users.findByUsername("admin").orElseThrow().getId();portal.grant(p,user,true);
        var report=portal.upload(p,"Synthetic","No pain today.","TEXT_UPLOAD");
        assertThatThrownBy(()->summaries.generate(p.organisationId(),p.patientId(),user,"test",report.id(),UUID.randomUUID().toString(),false)).isInstanceOf(ResponseStatusException.class);
        assertThat(json.valueToTree(summaries.consent(p)).path("allowed").asBoolean()).isFalse();
        summaries.consent(p,true);assertThat(json.valueToTree(summaries.consent(p)).path("allowed").asBoolean()).isTrue();
        summaries.consent(p,false);assertThat(json.valueToTree(summaries.consent(p)).path("allowed").asBoolean()).isFalse();
        assertThatThrownBy(()->summaries.validateOutput("{\"sections\":[{\"text\":\"Invented\",\"sourceQuote\":\"Pain severe\"}]}","No pain today.")).isInstanceOf(ResponseStatusException.class);
        assertThat(summaries.validateOutput("{\"sections\":[{\"text\":\"No reported pain\",\"sourceQuote\":\"No pain today.\"}]}","No pain today.")).contains("No pain today.");
    }
    @Test void pdfConfirmationIsPatientBoundSingleUseAndDeletionRemovesOriginal() {
        var p=identity();var other=identity();String id=UUID.randomUUID().toString();byte[] bytes="%PDF-synthetic".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        db.update("INSERT INTO portal_extraction(id,organisation_id,patient_id,original_pdf,sha256,extracted_text,page_metadata,expires_at) VALUES(?,?,?,?,?,?,?,?)",id,p.organisationId(),p.patientId(),bytes,"a".repeat(64),"Synthetic text","[]",java.sql.Timestamp.from(java.time.Instant.now().plusSeconds(3600)));
        assertThatThrownBy(()->extraction.confirm(p,id,"Synthetic","Reviewed",false)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->extraction.confirm(other,id,"Synthetic","Reviewed",true)).isInstanceOf(ResponseStatusException.class);
        String report=json.valueToTree(extraction.confirm(p,id,"Synthetic","Reviewed",true)).path("id").asText();
        assertThat(extraction.original(p,report)).isEqualTo(bytes);
        assertThatThrownBy(()->extraction.original(other,report)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->extraction.confirm(p,id,"Synthetic","Reviewed",true)).isInstanceOf(ResponseStatusException.class);
        portal.delete(p,report);assertThatThrownBy(()->extraction.original(p,report)).isInstanceOf(ResponseStatusException.class);
    }
}

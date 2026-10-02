package at.jtphysio.integration;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.databind.ObjectMapper;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties="spring.datasource.url=jdbc:h2:mem:integrations;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class IntegrationStudioTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AppUserRepository users;
    @Autowired JdbcTemplate db;
    @Autowired IntegrationService service;
    @Autowired PortalService portal;
    @Autowired FhirService fhir;
    private RequestPostProcessor as(String name) {
        var p=AppUserPrincipal.from(users.findByUsername(name).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p,null,p.getAuthorities()));
    }
    private long org() {return users.findByUsername("admin").orElseThrow().getOrganisation().getId();}
    private long patient() {return db.queryForObject("SELECT MIN(id) FROM patient WHERE organisation_id=?",Long.class,org());}
    private long otherOrg() {return db.queryForObject("SELECT MIN(id) FROM organisation WHERE id<>?",Long.class,org());}
    private IntegrationService.Command create(String kind,Map<String,Object> data) {return new IntegrationService.Command(kind,null,"create",null,data);}
    private IntegrationService.Operation createPayment() {return service.command(org(),"test",UUID.randomUUID().toString(),create("payment",Map.of("reference","TEST","amountMinor",10000,"feeMinor",500,"currency","EUR")));}
    private IntegrationService.Operation change(IntegrationService.Operation old,String action) {return service.command(org(),"test",UUID.randomUUID().toString(),new IntegrationService.Command(old.kind(),old.id(),action,old.revision(),Map.of()));}
    @Test void apiKeysAreHashedScopedRevocableAndSeparateFromStaff() throws Exception {
        var credential=service.issue(org(),"test","test client","synthetic tests",List.of("sandbox:read"));
        String hash=db.queryForObject("SELECT token_hash FROM integration_client WHERE id=?",String.class,credential.client().id());
        assertThat(hash).hasSize(64).doesNotContain(credential.token());
        mvc.perform(get("/api/v1/connect/operations").header("Authorization","Bearer "+credential.token())).andExpect(status().isOk());
        mvc.perform(get("/api/patients").header("Authorization","Bearer "+credential.token())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/connect/operations").with(as("admin"))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/connect/commands").header("Authorization","Bearer "+credential.token()).header("Idempotency-Key",UUID.randomUUID()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(create("voice",Map.of("reference","TEST","consent",false,"callbackRequested",true))))).andExpect(status().isForbidden());
        service.revoke(org(),"test",credential.client().id());
        mvc.perform(get("/api/connect/operations").header("Authorization","Bearer "+credential.token())).andExpect(status().isUnauthorized());
    }
    @Test void staffAdministrationRequiresPermission() throws Exception {
        mvc.perform(get("/api/integrations/clients")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/integrations/clients").with(as("therapeut"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/integrations/clients").with(as("admin"))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"));
    }
    @Test void operationReplayIsStableAndConflictingReplayFails() {
        String key=UUID.randomUUID().toString(); var command=create("voice",Map.of("reference","TEST","consent",false,"callbackRequested",true));
        var first=service.command(org(),"test",key,command);
        assertThat(service.command(org(),"test",key,command)).isEqualTo(first);
        assertThat(first.state()).isEqualTo("HANDOVER_REQUIRED");
        assertThatThrownBy(()->service.command(org(),"test",key,create("voice",Map.of("reference","OTHER","consent",false,"callbackRequested",true)))).isInstanceOf(ResponseStatusException.class);
        assertThat(change(change(first,"accept"),"complete").state()).isEqualTo("COMPLETED");
        assertThatThrownBy(()->change(first,"accept")).isInstanceOf(ResponseStatusException.class);
    }
    @Test void calendarOverlapIsBlockedAndExpiredHoldsCannotConfirm() {
        String resource=UUID.randomUUID().toString(); Instant start=Instant.now().plusSeconds(86400);
        var data=Map.<String,Object>of("resource",resource,"start",start.toString(),"end",start.plusSeconds(3600).toString());
        var first=service.command(org(),"test",UUID.randomUUID().toString(),create("calendar",data));
        assertThatThrownBy(()->service.command(org(),"test",UUID.randomUUID().toString(),create("calendar",data))).isInstanceOf(ResponseStatusException.class);
        db.update("UPDATE integration_operation SET created_at=TIMESTAMP '2000-01-01 00:00:00' WHERE id=?",first.id());
        assertThatThrownBy(()->change(first,"confirm")).isInstanceOf(ResponseStatusException.class);
        var replacement=service.command(org(),"test",UUID.randomUUID().toString(),create("calendar",data));
        assertThat(change(replacement,"confirm").state()).isEqualTo("CONFIRMED");
    }
    @Test void paymentRequiresIntegerMinorUnitsAndValidTransitions() {
        var payment=createPayment();
        assertThatThrownBy(()->change(payment,"payout")).isInstanceOf(ResponseStatusException.class);
        var captured=change(payment,"capture");
        assertThat(change(change(captured,"reconcile"),"payout").state()).isEqualTo("PAID_OUT");
        assertThat(change(change(createPayment(),"capture"),"refund").state()).isEqualTo("REFUNDED");
        assertThatThrownBy(()->service.command(org(),"test",UUID.randomUUID().toString(),create("payment",Map.of("reference","TEST","amountMinor",1.5,"feeMinor",0,"currency","EUR")))).isInstanceOf(ResponseStatusException.class);
    }
    @Test void transportRequiresApprovalAndNeverBooksBeforeQuote() {
        var data=new HashMap<String,Object>(Map.of("reference","TEST","pickup","Synthetic A","destination","Synthetic B","accessible",true,"consent",false));
        assertThatThrownBy(()->service.command(org(),"test",UUID.randomUUID().toString(),create("transport",data))).isInstanceOf(ResponseStatusException.class);
        data.put("consent",true);
        var quote=service.command(org(),"test",UUID.randomUUID().toString(),create("transport",data));
        assertThat(quote.state()).isEqualTo("QUOTED");
        assertThat(change(change(quote,"book"),"cancel").state()).isEqualTo("CANCELLED");
    }
    @Test void crossTenantOperationsClientsAndWebhookAreDenied() {
        var operation=createPayment();
        assertThat(service.list(otherOrg())).noneMatch(o->o.id().equals(operation.id()));
        assertThatThrownBy(()->service.command(otherOrg(),"test",UUID.randomUUID().toString(),new IntegrationService.Command("payment",operation.id(),"capture",0,Map.of()))).isInstanceOf(ResponseStatusException.class);
        var client=service.issue(org(),"test","isolated","test",List.of("sandbox:read"));
        assertThatThrownBy(()->service.revoke(otherOrg(),"test",client.client().id())).isInstanceOf(ResponseStatusException.class);
        String event=db.queryForObject("SELECT id FROM integration_webhook WHERE organisation_id=? ORDER BY created_at DESC LIMIT 1",String.class,org());
        assertThatThrownBy(()->service.deliver(otherOrg(),"test",event,false)).isInstanceOf(ResponseStatusException.class);
    }
    @Test void webhooksRetryBoundedlyAndSuccessIsIdempotent() {
        createPayment();
        String event=db.queryForObject("SELECT id FROM integration_webhook WHERE organisation_id=? ORDER BY created_at DESC LIMIT 1",String.class,org());
        assertThat(service.deliver(org(),"test",event,true)).containsEntry("attempts",1).containsEntry("state","FAILED_SANDBOX");
        service.deliver(org(),"test",event,false);
        assertThat(service.deliver(org(),"test",event,false)).containsEntry("attempts",2);
    }
    private String invitation() {
        return ((Map<?,?>)portal.invite(org(),"test",patient(),true)).get("invitation").toString();
    }
    private String session() {return ((Map<?,?>)portal.activate(invitation(),UUID.randomUUID().toString())).get("token").toString();}
    @Test void portalInvitationsAreSingleUseAndRevocationInvalidatesSessions() throws Exception {
        String invite=invitation();
        String token=((Map<?,?>)portal.activate(invite,"test-single-use")).get("token").toString();
        assertThatThrownBy(()->portal.activate(invite,"test-single-use")).isInstanceOf(ResponseStatusException.class);
        mvc.perform(get("/api/patient-portal").header("Authorization","Bearer "+token)).andExpect(status().isOk());
        mvc.perform(get("/api/patients").header("Authorization","Bearer "+token)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/patient-portal").with(as("admin"))).andExpect(status().isUnauthorized());
        portal.revoke(org(),"test",patient());
        mvc.perform(get("/api/patient-portal").header("Authorization","Bearer "+token)).andExpect(status().isUnauthorized());
    }
    @Test void reportSharingRequiresCurrentGrantAndSourceExcerptKeepsProvenance() {
        var identity=portal.authenticate("Bearer "+session());
        var report=portal.upload(identity,"Synthetic","synthetic source", "TEXT_UPLOAD");
        long user=users.findByUsername("therapeut").orElseThrow().getId();
        portal.grant(identity,user,false);
        assertThatThrownBy(()->portal.shared(org(),patient(),user,"test")).isInstanceOf(ResponseStatusException.class);
        portal.grant(identity,user,true);
        assertThat(portal.shared(org(),patient(),user,"test").toString()).contains("synthetic source");
        assertThat(portal.summary(identity,report.id()).toString()).contains(report.id(),"SOURCE_EXCERPT_NO_AI","DRAFT_REQUIRES_REVIEW");
        portal.grant(identity,user,false);
        assertThatThrownBy(()->portal.shared(org(),patient(),user,"test")).isInstanceOf(ResponseStatusException.class);
        portal.delete(identity,report.id());
    }
    @Test void portalRejectsCrossTenantInvitationsAndOversizedUploads() {
        assertThatThrownBy(()->portal.invite(otherOrg(),"test",patient(),true)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->portal.invite(org(),"test",patient(),false)).isInstanceOf(ResponseStatusException.class);
        var identity=portal.authenticate("Bearer "+session());
        assertThatThrownBy(()->portal.upload(identity,"x","a".repeat(50001),"TEXT_UPLOAD")).isInstanceOf(ResponseStatusException.class);
    }
    @Test void fhirExportExcludesDraftsAndImportRejectsRemoteAttachments() throws Exception {
        var result=json.valueToTree(fhir.export(org(),patient(),"test"));
        assertThat(result.path("resourceType").asText()).isEqualTo("Bundle");
        for(var entry:result.path("entry")) if(entry.path("resource").path("resourceType").asText().equals("DocumentReference")) assertThat(entry.path("resource").path("docStatus").asText()).isEqualTo("final");
        var malicious=json.readTree("""
            {"resourceType":"Bundle","type":"collection","entry":[
             {"fullUrl":"urn:uuid:test","resource":{"resourceType":"Patient","name":[{"family":"Test"}]}},
             {"resource":{"resourceType":"DocumentReference","status":"current","subject":{"reference":"urn:uuid:test"},"content":[{"attachment":{"contentType":"text/plain","url":"http://127.0.0.1/private"}}]}}
            ]}
            """);
        assertThatThrownBy(()->fhir.preview(malicious)).isInstanceOf(ResponseStatusException.class);
        mvc.perform(get("/api/integrations/patients/"+patient()+"/fhir").with(as("therapeut"))).andExpect(status().isForbidden());
    }
    @Test void portalPatientCannotReadOrDeleteAnotherPatientsReportAndPurgeCascades() {
        var identity=portal.authenticate("Bearer "+session());
        var report=portal.upload(identity,"Private synthetic report","private synthetic content","TEXT_UPLOAD");
        db.update("INSERT INTO patient(organisation_id,first_name,last_name) VALUES(?,?,?)",org(),"Synthetic","PortalIsolation");
        long second=db.queryForObject("SELECT MAX(id) FROM patient WHERE organisation_id=?",Long.class,org());
        String invite=((Map<?,?>)portal.invite(org(),"test",second,true)).get("invitation").toString();
        String token=((Map<?,?>)portal.activate(invite,"second-patient")).get("token").toString();
        var other=portal.authenticate("Bearer "+token);
        assertThat(portal.overview(other).toString()).doesNotContain(report.id(),"private synthetic content");
        assertThatThrownBy(()->portal.delete(other,report.id())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->portal.summary(other,report.id())).isInstanceOf(ResponseStatusException.class);
        var own=portal.upload(other,"Temporary","Synthetic","TEXT_UPLOAD");
        portal.grant(other,users.findByUsername("admin").orElseThrow().getId(),true);
        db.update("DELETE FROM patient WHERE id=?",second);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM portal_report WHERE id=?",Integer.class,own.id())).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM portal_access WHERE patient_id=?",Integer.class,second)).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM portal_grant WHERE patient_id=?",Integer.class,second)).isZero();
        portal.delete(identity,report.id());
    }
    @Test void concurrentHoldsForSameResourceHaveExactlyOneWinner() throws Exception {
        String resource=UUID.randomUUID().toString(); Instant start=Instant.now().plusSeconds(86400);
        var command=create("calendar",Map.of("resource",resource,"start",start.toString(),"end",start.plusSeconds(3600).toString()));
        long organisation=org();
        try(var executor=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var gate=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<Boolean> attempt=()->{gate.await();try {service.command(organisation,"test",UUID.randomUUID().toString(),command);return true;}catch(ResponseStatusException e){assertThat(e.getStatusCode().value()).isEqualTo(409);return false;}};
            var one=executor.submit(attempt);var two=executor.submit(attempt);gate.countDown();
            assertThat(List.of(one.get(10,java.util.concurrent.TimeUnit.SECONDS),two.get(10,java.util.concurrent.TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
        }
    }
    @Test void validFhirImportRequiresExplicitIdentityConfirmationAndPreservesSource() throws Exception {
        String token=session();
        var bundle=json.readTree("""
            {"resourceType":"Bundle","type":"collection","entry":[
             {"fullUrl":"urn:uuid:synthetic","resource":{"resourceType":"Patient","name":[{"family":"Synthetic"}]}},
             {"resource":{"resourceType":"DocumentReference","status":"current","subject":{"reference":"urn:uuid:synthetic"},"content":[{"attachment":{"contentType":"text/plain","data":"U3ludGhldGlj"}}]}}
            ]}
            """);
        mvc.perform(post("/api/patient-portal/fhir/import").header("Authorization","Bearer "+token).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("bundle",bundle,"confirmedOwnRecords",false)))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/patient-portal/fhir/import").header("Authorization","Bearer "+token).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("bundle",bundle,"confirmedOwnRecords",true)))).andExpect(status().isOk()).andExpect(jsonPath("$.source").value("FHIR_IMPORT")).andExpect(jsonPath("$.content").value(org.hamcrest.Matchers.containsString("Quelle SHA-256:")));
    }
}

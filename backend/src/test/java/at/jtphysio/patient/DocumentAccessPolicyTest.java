package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.AppUserRole;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:docpol;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class DocumentAccessPolicyTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    @BeforeEach
    void ensureSecondTherapist() {
        if (appUserRepository.findByUsername("drAnders").isEmpty()) {
            Organisation org = organisationRepository.findById(1L).orElseThrow();
            appUserRepository.save(new AppUser(org, "drAnders", "nur-fuer-principal", "Dr. Anders", AppUserRole.THERAPIST));
        }
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private MvcResult call(String actor, String path, String body) throws Exception {
        MockHttpServletRequestBuilder builder = post(path).with(as(actor))
            .contentType(MediaType.APPLICATION_JSON);
        if (path.endsWith("/documents/generate")) {
            builder.header("Idempotency-Key", java.util.UUID.randomUUID().toString());
        }
        if (body != null) {
            builder = builder.content(body);
        }
        return mockMvc.perform(builder).andReturn();
    }

    private long generate(String actor) throws Exception {
        MvcResult result = call(actor, "/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Patient klagt ueber Kniebeschwerden.\"}");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode doc = objectMapper.readTree(result.getResponse().getContentAsString());
        return doc.get("id").asLong();
    }

    private int statusOf(MvcResult result) {
        return result.getResponse().getStatus();
    }

    @Test
    void ownerCanApproveOwnDraft() throws Exception {
        long docId = generate("therapeut");
        MvcResult approve = call("therapeut", "/api/patients/1/documents/" + docId + "/approve",
            "{\"content\":\"Freigabetext\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(approve)).isEqualTo(200);
        JsonNode doc = objectMapper.readTree(approve.getResponse().getContentAsString());
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("APPROVED");
    }

    @Test
    void otherTherapistCannotApproveOrRejectForeignDraft() throws Exception {
        long docId = generate("drAnders");
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/" + docId + "/approve",
                "{\"content\":\"x\"}"))).isEqualTo(403);
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/" + docId + "/reject", null)))
            .isEqualTo(403);
    }

    @Test
    void adminCanApproveForeignDraft() throws Exception {
        long docId = generate("drAnders");
        MvcResult approve = call("admin", "/api/patients/1/documents/" + docId + "/approve",
            "{\"content\":\"Admin-Freigabe\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(approve)).isEqualTo(200);
        JsonNode doc = objectMapper.readTree(approve.getResponse().getContentAsString());
        org.assertj.core.api.Assertions.assertThat(doc.get("approvedBy").asText()).isEqualTo("admin");
    }

    @Test
    void approvedDocumentCannotBeApprovedAgain() throws Exception {
        long docId = generate("therapeut");
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/" + docId + "/approve",
                "{\"content\":\"1\"}"))).isEqualTo(200);
        MvcResult second = call("therapeut", "/api/patients/1/documents/" + docId + "/approve",
            "{\"content\":\"2\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(second))
            .isEqualTo(HttpStatus.CONFLICT.value());
        JsonNode body = objectMapper.readTree(second.getResponse().getContentAsString());
        org.assertj.core.api.Assertions.assertThat(body.get("error").asText()).isEqualTo("CONFLICT");
    }

    @Test
    void rejectedDocumentCannotBeApproved() throws Exception {
        long docId = generate("therapeut");
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/" + docId + "/reject", null)))
            .isEqualTo(200);
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/" + docId + "/approve",
                "{\"content\":\"x\"}"))).isEqualTo(HttpStatus.CONFLICT.value());
    }

    @Test
    void unknownDocumentIsNotFoundNotForbidden() throws Exception {
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("therapeut", "/api/patients/1/documents/99999/approve",
                "{\"content\":\"x\"}"))).isEqualTo(404);
    }

    @Test
    void mitarbeiterCannotAccessDocumentWorkflowAtAll() throws Exception {
        org.assertj.core.api.Assertions.assertThat(
            statusOf(call("mitarbeiter", "/api/patients/1/documents/1/approve",
                "{\"content\":\"x\"}"))).isEqualTo(403);
    }
}

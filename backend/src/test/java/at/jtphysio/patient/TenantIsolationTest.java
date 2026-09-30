package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:tenantiso;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class TenantIsolationTest {

    private static final long ORG_A_PATIENT = 1L;
    private static final long ORG_B_PATIENT = 4L;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private DocumentationRepository documentationRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private int statusOf(MockHttpServletRequestBuilder builder) throws Exception {
        return mockMvc.perform(builder).andReturn().getResponse().getStatus();
    }

    private long orgBDocumentId() {
        return documentationRepository.findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(2L, ORG_B_PATIENT)
            .get(0).getId();
    }

    @Test
    void tenantAUserCanAccessOwnPatientButNeverTenantBPatient() throws Exception {
        org.assertj.core.api.Assertions.assertThat(statusOf(get("/api/patients/" + ORG_A_PATIENT).with(as("therapeut"))))
            .isEqualTo(200);
        org.assertj.core.api.Assertions.assertThat(statusOf(get("/api/patients/" + ORG_B_PATIENT).with(as("therapeut"))))
            .isEqualTo(404);
        org.assertj.core.api.Assertions.assertThat(statusOf(get("/api/patients/" + ORG_B_PATIENT + "/documents")
            .with(as("therapeut")))).isEqualTo(404);
    }

    @Test
    void tenantBUserCannotAccessTenantAPatient() throws Exception {
        org.assertj.core.api.Assertions.assertThat(statusOf(get("/api/patients/" + ORG_B_PATIENT).with(as("therapeutB"))))
            .isEqualTo(200);
        org.assertj.core.api.Assertions.assertThat(statusOf(get("/api/patients/" + ORG_A_PATIENT).with(as("therapeutB"))))
            .isEqualTo(404);
    }

    @Test
    void tenantAUserCannotModifyTenantBPatientData() throws Exception {
        MockHttpServletRequestBuilder note = post("/api/patients/" + ORG_B_PATIENT + "/notes")
            .with(as("therapeut"))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"body\":\"Cross-Tenant-Versuch\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(note)).isEqualTo(404);

        MockHttpServletRequestBuilder appointment = post("/api/patients/" + ORG_B_PATIENT + "/appointments")
            .with(as("therapeut"))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"occursAt\":\"2026-12-01T09:00:00\",\"reason\":\"Cross-Tenant\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(appointment)).isEqualTo(404);
    }

    @Test
    void tenantAUserCannotGenerateOrDecideOnTenantBDocuments() throws Exception {
        long docB = orgBDocumentId();
        MockHttpServletRequestBuilder generate = post("/api/patients/" + ORG_B_PATIENT + "/documents/generate")
            .with(as("therapeut"))
            .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"sourceNotes\":\"Cross-Tenant-KI-Versuch\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(generate)).isEqualTo(404);

        MockHttpServletRequestBuilder approve = post("/api/patients/" + ORG_B_PATIENT + "/documents/" + docB + "/approve")
            .with(as("therapeut"))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"content\":\"x\"}");
        org.assertj.core.api.Assertions.assertThat(statusOf(approve)).isEqualTo(404);

        MockHttpServletRequestBuilder reject = post("/api/patients/" + ORG_B_PATIENT + "/documents/" + docB + "/reject")
            .with(as("therapeut"));
        org.assertj.core.api.Assertions.assertThat(statusOf(reject)).isEqualTo(404);
    }

    @Test
    void auditLogsAreTenantScoped() throws Exception {
        // THERAPIST darf keine org-weite Audit-Liste sehen (403).
        mockMvc.perform(get("/api/audit").with(as("therapeut")))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/audit").with(as("therapeutB")))
            .andExpect(status().isForbidden());

        // Jeder Therapeut sieht nur seine eigenen Aktivitten.
        String activityA = mockMvc.perform(get("/api/audit/my-activity").with(as("therapeut")))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // DTO enthaelt nur action/detail/patientRef/createdAt - kein actor, kein model.
        org.assertj.core.api.Assertions.assertThat(activityA).doesNotContain("\"actor\"");
        org.assertj.core.api.Assertions.assertThat(activityA).doesNotContain("\"model\"");
        org.assertj.core.api.Assertions.assertThat(activityA).doesNotContain("therapeutB");

        String activityB = mockMvc.perform(get("/api/audit/my-activity").with(as("therapeutB")))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(activityB).doesNotContain("\"actor\"");
        org.assertj.core.api.Assertions.assertThat(activityB).doesNotContain("therapeut");

        // ADMIN sieht die eigene Organisation (Mandant A: therapeut, nicht therapeutB).
        String adminAudit = mockMvc.perform(get("/api/audit").with(as("admin")))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(adminAudit).contains("\"actor\":\"therapeut\"");
        org.assertj.core.api.Assertions.assertThat(adminAudit).doesNotContain("therapeutB");
    }

    @Test
    void auditEntriesAreAppendOnly() throws Exception {
        org.assertj.core.api.Assertions.assertThat(
            statusOf(put("/api/audit/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))).isEqualTo(405);
        org.assertj.core.api.Assertions.assertThat(
            statusOf(delete("/api/audit/1").with(as("admin")))).isEqualTo(405);
    }

    @Test
    void patientCreationCreatesTenantScopedAuditEvent() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/patients")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"TestNeo\",\"lastName\":\"MandantA\"}"))
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(created.getResponse().getStatus()).isEqualTo(201);
        String audit = mockMvc.perform(get("/api/audit").with(as("admin"))).andReturn()
            .getResponse().getContentAsString();
        // Datensparsamkeit: Audit enthaelt Aktion + Referenz, nie den Klarnamen.
        org.assertj.core.api.Assertions.assertThat(audit)
            .contains("\"action\":\"PATIENT_CREATED\"")
            .contains("\"entityType\":\"PATIENT\"")
            .contains("\"patientId\":")
            .doesNotContain("TestNeo")
            .doesNotContain("MandantA");
    }

    @Test
    void crossTenantAdminCannotSeeTenantBInOwnAudit() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/audit").with(as("admin"))).andReturn();
        String body = result.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(body).doesNotContain("Markus Hofer");
    }
}

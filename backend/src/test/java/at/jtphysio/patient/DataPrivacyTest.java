package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:datapriv;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "app.ai.provider=deepseek",
    "app.ai.fallback-to-mock=false"
})
class DataPrivacyTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void externalAiIsBlockedWithoutTenantConsent() throws Exception {
        Organisation orgX = organisationRepository.findById(1L).orElseThrow();
        orgX.setExternalAiConsent(false);
        organisationRepository.save(orgX);

        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Test\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void externalAiFailsSafelyWithConsentButMissingCredentials() throws Exception {
        Organisation orgX = organisationRepository.findById(1L).orElseThrow();
        orgX.setExternalAiConsent(true);
        organisationRepository.save(orgX);

        MvcResult result = mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Test\"}"))
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus()).isEqualTo(502);
    }

    @Test
    void purgeRemovesPatientDataAndLeavesAnonymisedTombstone() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/patients")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Max\",\"lastName\":\"Purge\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        JsonNode patient = objectMapper.readTree(created.getResponse().getContentAsString());
        long patientId = patient.get("id").asLong();

        MockHttpServletRequestBuilder purge = post("/api/patients/" + patientId + "/purge-data").with(as("admin"));
        org.assertj.core.api.Assertions.assertThat(mockMvc.perform(purge).andReturn().getResponse().getStatus())
            .isEqualTo(204);

        mockMvc.perform(get("/api/patients/" + patientId).with(as("admin")))
            .andExpect(status().isNotFound());

        String audit = mockMvc.perform(get("/api/audit").with(as("admin"))).andReturn()
            .getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(audit)
            .contains("\"action\":\"PATIENT_PURGED\"")
            .doesNotContain("Max Purge");
    }

    @Test
    void csvImportCreatesPatientsAndReportsErrors() throws Exception {
        mockMvc.perform(post("/api/patients/import/csv")
                .with(as("therapeut"))
                .contentType(MediaType.TEXT_PLAIN)
                .content("Erna,Import\nUngueltigOhneKomma\nOtto,Import"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.created").value(2))
            .andExpect(jsonPath("$.errors.length()").value(1));
    }

    @Test
    void aiConsentEndpointAllowsToggleByAdmin() throws Exception {
        mockMvc.perform(get("/api/admin/organisation/ai-consent").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.externalAiConsent").isBoolean());

        mockMvc.perform(put("/api/admin/organisation/ai-consent")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"externalAiConsent\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.externalAiConsent").value(false));

        mockMvc.perform(put("/api/admin/organisation/ai-consent")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"externalAiConsent\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.externalAiConsent").value(true));

        // Consent-Änderung ist auditiert (Actor, Vorher/Nachher, kein sensibler Inhalt).
        mockMvc.perform(get("/api/audit").with(as("admin"))
                .param("action", "CONSENT_UPDATED"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].action").value("CONSENT_UPDATED"))
            .andExpect(jsonPath("$.content[0].entityType").value("ORGANISATION"));
    }

    @Test
    void restDeletePurgesPatientData() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/patients")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Lina\",\"lastName\":\"Loeschung\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        JsonNode patient = objectMapper.readTree(created.getResponse().getContentAsString());
        long patientId = patient.get("id").asLong();

        org.assertj.core.api.Assertions.assertThat(
            mockMvc.perform(delete("/api/patients/" + patientId).with(as("admin")))
                .andReturn().getResponse().getStatus()).isEqualTo(204);
        mockMvc.perform(get("/api/patients/" + patientId).with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void hardPurgePathAlsoDeletesPatient() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/patients")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Nils\",\"lastName\":\"Purge\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        long patientId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        org.assertj.core.api.Assertions.assertThat(
            mockMvc.perform(delete("/api/patients/" + patientId + "/purge").with(as("admin")))
                .andReturn().getResponse().getStatus()).isEqualTo(204);
        mockMvc.perform(get("/api/patients/" + patientId).with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void securityHeadersArePresentOnProtectedResource() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/patients").with(as("therapeut"))).andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("X-Frame-Options"))
            .isEqualTo("DENY");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("X-Content-Type-Options"))
            .isEqualTo("nosniff");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("Permissions-Policy"))
            .isEqualTo("camera=(), microphone=(), geolocation=()");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("Content-Security-Policy"))
            .contains("default-src 'self'");
    }

    @Test
    void securityHeadersArePresent() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("X-Frame-Options"))
            .isEqualTo("DENY");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("X-Content-Type-Options"))
            .isEqualTo("nosniff");
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getHeader("Referrer-Policy"))
            .isEqualTo("no-referrer");
    }
}

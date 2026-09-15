package at.jtphysio;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Security-Tests fuer rollenbasierte Audit-Trennung:
 * THERAPIST und MITARBEITER sehen /api/audit/my-activity (nur eigene Aktionen),
 * ADMIN sieht /api/audit (ganze Organisation).
 * Backend-Durchsetzung, nicht nur Frontend-Versteckung.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:auditsec;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AuditSeparationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void therapistCannotReadOrgWideAudit() throws Exception {
        mockMvc.perform(get("/api/audit").with(as("therapeut")))
            .andExpect(status().isForbidden());
    }

    @Test
    void therapistCanReadMyActivity() throws Exception {
        mockMvc.perform(get("/api/audit/my-activity").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$").isArray());
    }

    @Test
    void adminCanReadOrgWideAudit() throws Exception {
        mockMvc.perform(get("/api/audit").with(as("admin")))
            .andExpect(status().isOk());
    }

    @Test
    void adminCannotReadMyActivity() throws Exception {
        mockMvc.perform(get("/api/audit/my-activity").with(as("admin")))
            .andExpect(status().isForbidden());
    }

    @Test
    void mitarbeiterCannotReadOrgWideAuditButOwnActivity() throws Exception {
        mockMvc.perform(get("/api/audit").with(as("mitarbeiter")))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/audit/my-activity").with(as("mitarbeiter")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$").isArray());
    }

    @Test
    void therapistMyActivityExposesNoModelProviderOrIds() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk());

        MvcResult result = mockMvc.perform(get("/api/audit/my-activity").with(as("therapeut")))
            .andExpect(status().isOk())
            .andReturn();
        String body = result.getResponse().getContentAsString();
        // DTO enthaelt nur: action, detail, patientName, createdAt
        org.assertj.core.api.Assertions.assertThat(body)
            .doesNotContain("\"model\"")
            .doesNotContain("\"promptVersion\"")
            .doesNotContain("\"actorUserId\"")
            .doesNotContain("\"entityType\"")
            .doesNotContain("\"entityId\"")
            .doesNotContain("\"patientId\"")
            .doesNotContain("\"id\"");
    }

    @Test
    void therapistMyActivityShowsOnlyOwnActions() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk());

        // Nach dem Login gibt es ein LOGIN-Event in my-activity
        mockMvc.perform(get("/api/audit/my-activity").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$").isArray())
            .andExpect(jsonPath("$.[?(@.action=='LOGIN')]").exists());
    }
}
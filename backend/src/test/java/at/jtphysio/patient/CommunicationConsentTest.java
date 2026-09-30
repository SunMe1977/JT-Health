package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Ohne Mandanten-Consent darf kein externer Provider verwendet werden —
 * weder fuer Dokumentation noch fuer Patientenkommunikation (403 statt
 * stillem Mock-Downgrade).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:commconsent;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "app.ai.provider=deepseek",
    "app.ai.fallback-to-mock=false"
})
class CommunicationConsentTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    @BeforeEach
    void revokeExternalAiConsent() {
        // Seed-Mandanten haben Consent=TRUE (V7); fuer diesen Test explizit
        // entziehen, damit der 403-Pfad ohne externe Verarbeitung pruefbar ist.
        organisationRepository.findAll().forEach(o -> {
            o.setExternalAiConsent(false);
            organisationRepository.save(o);
        });
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void communicationGenerateWithoutConsentIsForbidden() throws Exception {
        mockMvc.perform(post("/api/patients/1/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void documentGenerateWithoutConsentIsForbidden() throws Exception {
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Test.\"}"))
            .andExpect(status().isForbidden());
    }
}

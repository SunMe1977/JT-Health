package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Ein fehlgeschlagener Einzelfall (hier: Kilo ohne API-Key) bricht den
 * Gesamtlauf nicht ab, sondern wird als ERROR-Zeile gespeichert.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:evalresil;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "app.ai.provider=kilo",
})
class EvaluationResilienceTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private OrganisationRepository organisationRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void failedProviderCallYieldsErrorRowsInsteadOfAbortingRun() throws Exception {
        Organisation org = organisationRepository.findAll().stream().findFirst().orElseThrow();
        org.setExternalAiConsent(true);
        organisationRepository.save(org);

        mockMvc.perform(post("/api/admin/evaluations/run").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[0].regressionStatus").value("ERROR"))
            .andExpect(jsonPath("$[1].regressionStatus").value("ERROR"))
            .andExpect(jsonPath("$[2].regressionStatus").value("ERROR"));
    }
}

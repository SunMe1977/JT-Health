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

import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Finale Abnahme-Tests: schliesst die letzten beweisrelevanten Luecken
 * (LOGIN-Audit, mandantenuebergreifende Lese-/Kommunikationspfade,
 * Admin-Aktions-Schutz, Fehlerformat ohne Interna, 401 ohne Sitzung).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:acceptance;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AcceptanceAuditTest {

    private static final long FOREIGN_PATIENT = 4L;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void loginCreatesLoginAuditEvent() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk());

        String audit = mockMvc.perform(get("/api/audit").with(as("therapeut")))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(audit)
            .contains("\"action\":\"LOGIN\"")
            .contains("\"actor\":\"therapeut\"");
    }

    @Test
    void pagedVariantReturnsEnvelopeAndLegacyListStaysArray() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/audit?page=0&size=10").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content").isArray())
            .andExpect(jsonPath("$.page").value(0))
            .andExpect(jsonPath("$.size").value(10))
            .andExpect(jsonPath("$.totalElements").isNumber())
            .andExpect(jsonPath("$.totalPages").isNumber());

        // Ohne page/size/q: weiterhin ein JSON-Array (Kompatibilitaet).
        String legacy = mockMvc.perform(get("/api/audit").with(as("therapeut")))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(legacy.trim()).startsWith("[");
    }

    @Test
    void pagedSearchFiltersServerSideAndCapsPageSize() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/audit?q=therapeut&page=0&size=50").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].actor").value("therapeut"))
            .andExpect(jsonPath("$.totalElements").isNumber());

        mockMvc.perform(get("/api/audit?q=unmoeglicher-aktor-xyz").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content").isEmpty())
            .andExpect(jsonPath("$.totalElements").value(0));

        // size-Deckel: 500 angefragt, maximal 200 wirksam.
        mockMvc.perform(get("/api/audit?page=0&size=500").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.size").value(200));
    }

    @Test
    void crossTenantCommunicationIsInaccessible() throws Exception {
        mockMvc.perform(get("/api/patients/" + FOREIGN_PATIENT + "/communications").with(as("therapeut")))
            .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/patients/" + FOREIGN_PATIENT + "/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void crossTenantReadListsAreInaccessible() throws Exception {
        mockMvc.perform(get("/api/patients/" + FOREIGN_PATIENT + "/notes").with(as("therapeut")))
            .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/patients/" + FOREIGN_PATIENT + "/appointments").with(as("therapeut")))
            .andExpect(status().isNotFound());
    }

    @Test
    void therapeutCannotRunRegression() throws Exception {
        mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void malformedPatientIdReturns400WithoutStackTrace() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/patients/abc").with(as("therapeut")))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").exists())
            .andExpect(jsonPath("$.trace").doesNotExist())
            .andExpect(jsonPath("$.stackTrace").doesNotExist())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("stackTrace")
            .doesNotContain("at.jtphysio");
    }

    @Test
    void notFoundBodyExposesNoInternals() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/patients/9999").with(as("therapeut")))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error").value("NOT_FOUND"))
            .andExpect(jsonPath("$.trace").doesNotExist())
            .andExpect(jsonPath("$.stackTrace").doesNotExist())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("stackTrace");
    }

    @Test
    void unauthenticatedGenerateIsRejected() throws Exception {
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"x\"}"))
            .andExpect(status().isUnauthorized());
    }
}

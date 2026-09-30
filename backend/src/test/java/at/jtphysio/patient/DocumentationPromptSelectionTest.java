package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Auswahl des Master-Prompts bei der Dokumentations-Erstellung:
 * Therapeuten sehen nur Metadaten (nie Inhalte) und koennen pro Generierung
 * eine Version waehlen; ohne Wahl gilt die aktive Version.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:docprompt;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class DocumentationPromptSelectionTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor therapeut;
    private RequestPostProcessor mitarbeiter;
    private RequestPostProcessor admin;

    @BeforeEach
    void setUp() {
        therapeut = as("therapeut");
        mitarbeiter = as("mitarbeiter");
        admin = as("admin");
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private long createPrompt(String name) throws Exception {
        String body = objectMapper.writeValueAsString(
            java.util.Map.of("name", name, "content", "Du bist Testprompt " + name + ". Strukturiere die Eingabe."));
        MvcResult result = mockMvc.perform(post("/api/admin/prompts").with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isCreated())
            .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void optionsExposeMetadataOnlyAndDefaultToTherapist() throws Exception {
        mockMvc.perform(get("/api/admin/prompts/options").with(therapeut))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").exists())
            .andExpect(jsonPath("$[0].name").exists())
            .andExpect(jsonPath("$[0].version").exists())
            .andExpect(jsonPath("$[0].active").exists())
            .andExpect(jsonPath("$[0].label").exists())
            .andExpect(jsonPath("$[0].content").doesNotExist());
    }

    @Test
    void optionsAreForbiddenWithoutGeneratePermission() throws Exception {
        mockMvc.perform(get("/api/admin/prompts/options").with(mitarbeiter))
            .andExpect(status().isForbidden());
    }

    @Test
    void generateWithExplicitVersionUsesThatVersion() throws Exception {
        long arztbriefId = createPrompt("Arztbrief Kompakt");
        String body = objectMapper.writeValueAsString(java.util.Map.of(
            "sourceNotes", "Patient klagt ueber Schulterschmerzen.",
            "promptVersionId", arztbriefId));
        mockMvc.perform(post("/api/patients/1/documents/generate").with(therapeut)
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DRAFT"))
            .andExpect(jsonPath("$.promptVersion").value("Arztbrief Kompakt v1"));
    }

    @Test
    void generateWithUnknownVersionReturns404() throws Exception {
        String body = objectMapper.writeValueAsString(java.util.Map.of(
            "sourceNotes", "Patient klagt ueber Schulterschmerzen.",
            "promptVersionId", 999999));
        mockMvc.perform(post("/api/patients/1/documents/generate").with(therapeut)
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isNotFound());
    }

    @Test
    void generateWithoutVersionUsesActiveDefault() throws Exception {
        String body = objectMapper.writeValueAsString(java.util.Map.of(
            "sourceNotes", "Patient klagt ueber Schulterschmerzen."));
        mockMvc.perform(post("/api/patients/1/documents/generate").with(therapeut)
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promptVersion").value("Dokumentation Physiotherapie v1"));
    }
}

package at.jtphysio.ai;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:kilomodels;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "app.ai.provider=kilo"
})
class KiloModelValidationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void modelsEndpointListsOnlyFreeModelsWithoutSecrets() throws Exception {
        var result = mockMvc.perform(get("/api/ai/models").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.activeProvider").value("kilo"))
            .andExpect(jsonPath("$.defaultModel").isString())
            .andExpect(jsonPath("$.models").isArray())
            .andExpect(jsonPath("$.apiKey").doesNotExist())
            .andReturn();
        String body = result.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(body).doesNotContain("sk-");
        com.fasterxml.jackson.databind.JsonNode models =
            new com.fasterxml.jackson.databind.ObjectMapper().readTree(body).get("models");
        org.assertj.core.api.Assertions.assertThat(models.size()).isGreaterThanOrEqualTo(1);
        for (com.fasterxml.jackson.databind.JsonNode model : models) {
            org.assertj.core.api.Assertions.assertThat(KiloModelCatalog.isFree(model.asText()))
                .as("Nur Free-Modelle in der Auswahl: %s", model.asText())
                .isTrue();
        }
    }

    @Test
    void saveKiloModelPersistsSelection() throws Exception {
        mockMvc.perform(put("/api/ai/models")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"model\":\"openrouter/free\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.defaultModel").value("openrouter/free"));

        mockMvc.perform(get("/api/ai/models").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.defaultModel").value("openrouter/free"));
    }

    @Test
    void saveUnknownModelIsRejected() throws Exception {
        mockMvc.perform(put("/api/ai/models")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"model\":\"unbekannt/gibts-nicht\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void saveKiloModelRequiresAdmin() throws Exception {
        mockMvc.perform(put("/api/ai/models")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"model\":\"openrouter/free\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void unknownKiloModelIsRejectedWithBadRequest() throws Exception {
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Testnotiz.\",\"model\":\"unbekannt/gibts-nicht\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void modelsEndpointIsRestrictedToAdminAndTherapist() throws Exception {
        mockMvc.perform(get("/api/ai/models").with(as("mitarbeiter")))
            .andExpect(status().isForbidden());
    }
}

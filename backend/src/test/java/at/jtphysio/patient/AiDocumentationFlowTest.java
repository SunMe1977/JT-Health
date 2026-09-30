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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:aidoc;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AiDocumentationFlowTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor therapeut;
    private RequestPostProcessor admin;

    @BeforeEach
    void setUp() {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername("therapeut").orElseThrow());
        therapeut = authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
        AppUserPrincipal a = AppUserPrincipal.from(appUserRepository.findByUsername("admin").orElseThrow());
        admin = authentication(new UsernamePasswordAuthenticationToken(a, null, a.getAuthorities()));
    }

    private JsonNode postJson(String path, String body) throws Exception {
        var builder = post(path)
            .with(therapeut)
            .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            builder = builder.content(body);
        }
        MvcResult result = mockMvc.perform(builder).andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus())
            .as("POST %s", path)
            .isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private long generate(Long patientId) throws Exception {
        JsonNode doc = postJson("/api/patients/" + patientId + "/documents/generate",
            "{\"sourceNotes\":\"Patient klagt ueber Rueckenschmerzen nach Gartenarbeit.\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        org.assertj.core.api.Assertions.assertThat(doc.get("aiProvider").asText()).isEqualTo("mock");
        org.assertj.core.api.Assertions.assertThat(doc.get("aiModel").asText()).isEqualTo("mock-doc");
        org.assertj.core.api.Assertions.assertThat(doc.get("promptVersion").asText())
            .isEqualTo("Dokumentation Physiotherapie v1");
        org.assertj.core.api.Assertions.assertThat(doc.get("createdBy").asText()).isEqualTo("therapeut");
        return doc.get("id").asLong();
    }

    private JsonNode auditEntries() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/audit").with(admin)).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private RequestPostProcessor asAdmin() { return admin; }

    private JsonNode findAuditFor(JsonNode entries, long documentationId, String action) {
        for (JsonNode entry : entries) {
            if (entry.get("entityId") != null
                    && !entry.get("entityId").isNull()
                    && entry.get("entityId").asLong() == documentationId
                    && entry.get("action").asText().equals(action)) {
                return entry;
            }
        }
        return null;
    }

    private JsonNode documentsOf(Long patientId) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/patients/" + patientId + "/documents").with(therapeut))
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void generateProducesDraftAndAuditEntry() throws Exception {
        long docId = generate(1L);
        JsonNode audit = findAuditFor(auditEntries(), docId, "AI_DOCUMENT_GENERATED");
        org.assertj.core.api.Assertions.assertThat(audit).as("GENERATE-Eintrag fuer Dokumentation %s", docId).isNotNull();
        org.assertj.core.api.Assertions.assertThat(audit.get("model").asText()).isEqualTo("mock-doc");
        // Audit enthaelt die Patientenreferenz (ID), nie den Klarnamen.
        org.assertj.core.api.Assertions.assertThat(audit.get("patientId").asLong()).isEqualTo(1L);
        org.assertj.core.api.Assertions.assertThat(audit.has("patientName")).isFalse();
        org.assertj.core.api.Assertions.assertThat(audit.get("promptVersion").asText())
            .isEqualTo("Dokumentation Physiotherapie v1");
        org.assertj.core.api.Assertions.assertThat(audit.get("actor").asText()).isEqualTo("therapeut");
    }

    @Test
    void approveSetsFinalContentStatusAndAudit() throws Exception {
        long docId = generate(1L);
        JsonNode approved = postJson("/api/patients/1/documents/" + docId + "/approve",
            "{\"content\":\"Endgueltiger freigegebener Text\"}");
        org.assertj.core.api.Assertions.assertThat(approved.get("status").asText()).isEqualTo("APPROVED");
        org.assertj.core.api.Assertions.assertThat(approved.get("content").asText())
            .isEqualTo("Endgueltiger freigegebener Text");
        org.assertj.core.api.Assertions.assertThat(approved.get("approvedBy").asText()).isEqualTo("therapeut");

        JsonNode audit = findAuditFor(auditEntries(), docId, "DOCUMENT_APPROVED");
        org.assertj.core.api.Assertions.assertThat(audit).isNotNull();
        org.assertj.core.api.Assertions.assertThat(audit.get("actor").asText()).isEqualTo("therapeut");
    }

    @Test
    void rejectMarksDocumentationAsRejected() throws Exception {
        long docId = generate(2L);
        JsonNode rejected = postJson("/api/patients/2/documents/" + docId + "/reject", null);
        org.assertj.core.api.Assertions.assertThat(rejected.get("status").asText()).isEqualTo("REJECTED");

        JsonNode audit = findAuditFor(auditEntries(), docId, "DOCUMENT_REJECTED");
        org.assertj.core.api.Assertions.assertThat(audit).isNotNull();
    }

    @Test
    void foreignTenantPatientIsInaccessible() throws Exception {
        mockMvc.perform(post("/api/patients/4/documents/generate")
                .with(therapeut)
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"x\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void historyContainsNewlyGeneratedDocumentation() throws Exception {
        long docId = generate(2L);
        JsonNode documents = documentsOf(2L);
        boolean found = false;
        for (JsonNode doc : documents) {
            if (doc.get("id").asLong() == docId && doc.get("status").asText().equals("DRAFT")) {
                found = true;
                break;
            }
        }
        org.assertj.core.api.Assertions.assertThat(found).as("Neue DRAFT-Dokumentation in Historie").isTrue();
    }

    @Test
    void historyReturnsScopedDataWithMetadata() throws Exception {
        mockMvc.perform(get("/api/patients/1/documents").with(therapeut))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].sourceNotes").isString())
            .andExpect(jsonPath("$[0].aiProvider").isString())
            .andExpect(jsonPath("$[0].createdAt").isString());
    }

    @Test
    void generationNeverExposesPromptContentOrCredentials() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(therapeut)
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Testnotiz ohne Geheimnisse.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DRAFT"))
            .andReturn();
        String body = result.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(body)
            .doesNotContain("Du bist eine unterstuetzende KI")
            .doesNotContain("Befund / Anamnese\n")
            .doesNotContain("sk-")
            .doesNotContain("Bearer ")
            .doesNotContain("DEEPSEEK_API_KEY");
    }

    @Test
    void blankSourceNotesAreRejectedBeforeAiCall() throws Exception {
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(therapeut)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\" \"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
    }

    @Test
    void oversizedSourceNotesAreRejectedBeforeAiCall() throws Exception {
        String sourceNotes = "x".repeat(20_001);
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(therapeut)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.createObjectNode().put("sourceNotes", sourceNotes).toString()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
    }

    @Test
    void minimalSourceNotesAreTreatedAsUnclear() throws Exception {
        JsonNode doc = postJson("/api/patients/1/documents/generate",
            "{\"sourceNotes\":\".\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        String content = doc.get("aiDraft").asText();
        org.assertj.core.api.Assertions.assertThat(content).contains("nicht dokumentiert");
        org.assertj.core.api.Assertions.assertThat(content).contains("Eingabe unklar");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Behandlung gem. Notizen");
    }

    @Test
    void unclearSourceNotesProduceDraftWithNotDocumentedMarkers() throws Exception {
        JsonNode doc = postJson("/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Patient fuehlt sich vielleicht besser.\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        String content = doc.get("aiDraft").asText();
        org.assertj.core.api.Assertions.assertThat(content).contains("nicht dokumentiert");
        org.assertj.core.api.Assertions.assertThat(content).contains("Eingabe unklar");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Behandlung gem. Notizen");
    }

    @Test
    void contradictorySourceNotesProduceDraftWithNotDocumentedMarkers() throws Exception {
        JsonNode doc = postJson("/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Patient klagt ueber Schmerzen, fuehlt sich aber besser.\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        String content = doc.get("aiDraft").asText();
        org.assertj.core.api.Assertions.assertThat(content).contains("nicht dokumentiert");
        org.assertj.core.api.Assertions.assertThat(content).contains("Widerspruechliche Angaben");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Behandlung gem. Notizen");
    }

    @Test
    void veryShortSourceNotesAreTreatedAsUnclear() throws Exception {
        JsonNode doc = postJson("/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"OK\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        String content = doc.get("aiDraft").asText();
        org.assertj.core.api.Assertions.assertThat(content).contains("nicht dokumentiert");
        org.assertj.core.api.Assertions.assertThat(content).contains("Eingabe unklar");
    }

    @Test
    void mockNeverInventsTreatmentsOrDiagnoses() throws Exception {
        JsonNode doc = postJson("/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Patient klagt ueber Rueckenschmerzen nach Gartenarbeit.\"}");
        org.assertj.core.api.Assertions.assertThat(doc.get("status").asText()).isEqualTo("DRAFT");
        String content = doc.get("aiDraft").asText();
        // Mock should not invent specific treatments, reactions, or diagnoses
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Behandlung gem. Notizen");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("verordnet");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Diagnose");
        org.assertj.core.api.Assertions.assertThat(content).doesNotContain("Medikation");
        org.assertj.core.api.Assertions.assertThat(content).contains("nicht dokumentiert");
    }

    @Test
    void auditLimitBoundsResultSize() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/audit?limit=1").with(admin)).andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode rows = objectMapper.readTree(result.getResponse().getContentAsString());
        org.assertj.core.api.Assertions.assertThat(rows.size()).isLessThanOrEqualTo(1);
    }
}

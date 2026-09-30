package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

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

/**
 * Serverseitig gespeicherter Bearbeitungsstand fuer Dokumententwuerfe.
 *
 * Abgedeckt: Speichern ohne Freigabe, Wiederherstellung nach "Neuladen", Trennung vom
 * KI-Original, Versionspruefung bei paralleler Bearbeitung, Berechtigungen und
 * Status-DRAFT-Zwang.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:docdraft;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class DocumentDraftSaveTest {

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
            appUserRepository.save(new AppUser(org, "drAnders", "nur-fuer-draft-test", "Dr. Anders",
                AppUserRole.THERAPIST));
        }
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private MvcResult call(MockHttpServletRequestBuilder builder, String actor, String body)
            throws Exception {
        MockHttpServletRequestBuilder b = builder.with(as(actor)).contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            b = b.content(body);
        }
        return mockMvc.perform(b).andReturn();
    }

    private long generate(String actor) throws Exception {
        MvcResult result = call(post("/api/patients/1/documents/generate").header("Idempotency-Key", java.util.UUID.randomUUID().toString()), actor,
            "{\"sourceNotes\":\"Patient klagt ueber Kniebeschwerden.\"}");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private JsonNode putDraft(String actor, long documentId, String content, Long expectedVersion)
            throws Exception {
        String version = expectedVersion == null ? "null" : String.valueOf(expectedVersion);
        MvcResult result = call(put("/api/patients/1/documents/" + documentId + "/draft"), actor,
            "{\"content\":\"" + content + "\",\"expectedVersion\":" + version + "}");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode fetchDocument(String actor, long documentId) throws Exception {
        MvcResult result = call(get("/api/patients/1/documents"), actor, null);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        for (JsonNode doc : objectMapper.readTree(result.getResponse().getContentAsString())) {
            if (doc.get("id").asLong() == documentId) {
                return doc;
            }
        }
        throw new AssertionError("Dokument " + documentId + " nicht in der Historie gefunden");
    }

    @Test
    void savesWorkingCopyWithoutApprovalAndKeepsStatusDraft() throws Exception {
        long docId = generate("therapeut");
        JsonNode saved = putDraft("therapeut", docId, "Vom Therapeuten ueberarbeitet", 0L);

        assertThat(saved.get("status").asText()).isEqualTo("DRAFT");
        assertThat(saved.get("draftContent").asText()).isEqualTo("Vom Therapeuten ueberarbeitet");
        assertThat(saved.get("draftUpdatedBy").asText()).isEqualTo("therapeut");
        assertThat(saved.get("draftUpdatedAt").isNull()).isFalse();
        assertThat(saved.get("draftVersion").asLong()).isEqualTo(1L);
    }

    @Test
    void restoresWorkingCopyAfterReloadWithoutFreigabe() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Text vor dem Neuladen", 0L);

        // "Neuladen": alles kommt frisch vom Server, ohne lokale Kopie.
        JsonNode reloaded = fetchDocument("therapeut", docId);
        assertThat(reloaded.get("draftContent").asText()).isEqualTo("Text vor dem Neuladen");
        assertThat(reloaded.get("draftVersion").asLong()).isEqualTo(1L);
        assertThat(reloaded.get("status").asText()).isEqualTo("DRAFT");
    }

    @Test
    void keepsAiDraftSeparateFromWorkingCopy() throws Exception {
        long docId = generate("therapeut");
        JsonNode original = fetchDocument("therapeut", docId);
        String aiDraft = original.get("aiDraft").asText();

        putDraft("therapeut", docId, "Eigene Formulierung", 0L);
        JsonNode after = fetchDocument("therapeut", docId);

        // KI-Original unveraendert (Provenienz/Vergleich bleibt aussagekraeftig) ...
        assertThat(after.get("aiDraft").asText()).isEqualTo(aiDraft);
        // ... und getrennt vom bearbeiteten Werkstand.
        assertThat(after.get("draftContent").asText()).isEqualTo("Eigene Formulierung");
        assertThat(after.get("aiDraft").asText()).isNotEqualTo(after.get("draftContent").asText());
    }

    @Test
    void incrementsVersionOnEverySave() throws Exception {
        long docId = generate("therapeut");
        assertThat(putDraft("therapeut", docId, "Fassung 1", 0L).get("draftVersion").asLong()).isEqualTo(1L);
        assertThat(putDraft("therapeut", docId, "Fassung 2", 1L).get("draftVersion").asLong()).isEqualTo(2L);
        assertThat(putDraft("therapeut", docId, "Fassung 3", 2L).get("draftVersion").asLong()).isEqualTo(3L);
    }

    @Test
    void rejectsStaleVersionWithConflictAndServerState() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Fassung A", 0L);

        // Zweiter Bearbeiter (Admin, darf fremde Entwuerfe korrigieren) kennt Version 0
        // und ist damit veraltet — typisch für zwei offene Tabs.
        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "admin",
            "{\"content\":\"Fassung B\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.get("error").asText()).isEqualTo("DRAFT_CONFLICT");
        // Konflikt traegt den Serverstand, damit der Client entscheiden kann.
        assertThat(body.get("serverContent").asText()).isEqualTo("Fassung A");
        assertThat(body.get("serverVersion").asLong()).isEqualTo(1L);
        assertThat(body.get("serverUpdatedBy").asText()).isEqualTo("therapeut");
        assertThat(body.get("documentStatus").asText()).isEqualTo("DRAFT");

        // Nichts ueberschrieben: die veraltete Fassung B ist nicht gelandet.
        assertThat(fetchDocument("therapeut", docId).get("draftContent").asText()).isEqualTo("Fassung A");
    }

    @Test
    void allowsExplicitOverwriteAfterConflictWithCurrentVersion() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Fassung A", 0L);

        // Bewusste Aufloesung: gegen den aktuellen Serverstand neu speichern.
        JsonNode saved = putDraft("admin", docId, "Fassung B", 1L);

        assertThat(saved.get("draftContent").asText()).isEqualTo("Fassung B");
        assertThat(saved.get("draftUpdatedBy").asText()).isEqualTo("admin");
        assertThat(saved.get("draftVersion").asLong()).isEqualTo(2L);
    }

    @Test
    void forbidsSavingIntoApprovedDocumentForOwner() throws Exception {
        long docId = generate("therapeut");
        assertThat(call(post("/api/patients/1/documents/" + docId + "/approve"), "therapeut",
            "{\"content\":\"Freigabetext\"}").getResponse().getStatus()).isEqualTo(200);

        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "therapeut",
            "{\"content\":\"Nachtraeglich\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(fetchDocument("therapeut", docId).get("draftContent").isNull()).isTrue();
    }

    @Test
    void forbidsSavingIntoRejectedDocument() throws Exception {
        long docId = generate("therapeut");
        assertThat(call(post("/api/patients/1/documents/" + docId + "/reject"), "therapeut", null)
            .getResponse().getStatus()).isEqualTo(200);

        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "therapeut",
            "{\"content\":\"Nachtraeglich\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(fetchDocument("therapeut", docId).get("draftContent").isNull()).isTrue();
    }

    @Test
    void otherTherapistCannotSaveForeignDraft() throws Exception {
        long docId = generate("therapeut");
        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "drAnders",
            "{\"content\":\"Fremd\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(403);
        assertThat(fetchDocument("therapeut", docId).get("draftContent").isNull()).isTrue();
    }

    @Test
    void adminCanSaveForeignDraft() throws Exception {
        long docId = generate("therapeut");
        JsonNode saved = putDraft("admin", docId, "Admin-Korrektur", 0L);

        assertThat(saved.get("draftContent").asText()).isEqualTo("Admin-Korrektur");
        assertThat(saved.get("draftUpdatedBy").asText()).isEqualTo("admin");
    }

    @Test
    void mitarbeiterCannotSaveDraft() throws Exception {
        long docId = generate("therapeut");
        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "mitarbeiter",
            "{\"content\":\"Kein Recht\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(403);
        assertThat(fetchDocument("therapeut", docId).get("draftContent").isNull()).isTrue();
    }

    @Test
    void unknownDocumentIsNotFoundNotForbidden() throws Exception {
        MvcResult result = call(put("/api/patients/1/documents/99999/draft"), "therapeut",
            "{\"content\":\"x\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    void crossTenantDocumentIsNotFound() throws Exception {
        // Patient 4L gehoert zu Mandant B; Mandant A darf nichts ueber dessen Existenz erfahren.
        MvcResult result = call(put("/api/patients/4/documents/1/draft"), "therapeut",
            "{\"content\":\"x\",\"expectedVersion\":0}");

        assertThat(result.getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    void emptyWorkingCopyClearsDraftInsteadOfStoringEmptyText() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Zwischenstand", 0L);
        JsonNode cleared = putDraft("therapeut", docId, "   ", 1L);

        assertThat(cleared.get("draftContent").isNull()).isTrue();
        assertThat(cleared.get("draftVersion").asLong()).isEqualTo(2L);
        // Ohne Werkstand zeigt die Ansicht wieder das KI-Original.
        assertThat(cleared.get("aiDraft").asText()).isNotEmpty();
    }

    @Test
    void approvalKeepsWorkingCopySeparatedFromFinalContent() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Fachlich geprueft", 0L);

        MvcResult approve = call(post("/api/patients/1/documents/" + docId + "/approve"), "therapeut",
            "{\"content\":\"Fachlich geprueft\"}");
        assertThat(approve.getResponse().getStatus()).isEqualTo(200);

        JsonNode approved = objectMapper.readTree(approve.getResponse().getContentAsString());
        assertThat(approved.get("status").asText()).isEqualTo("APPROVED");
        assertThat(approved.get("content").asText()).isEqualTo("Fachlich geprueft");
        // Der Bearbeitungsstand bleibt nachvollziehbar erhalten.
        assertThat(approved.get("draftContent").asText()).isEqualTo("Fachlich geprueft");
    }
    @Test
    void requiresExpectedVersionInsteadOfOverwritingBlindly() throws Exception {
        long docId = generate("therapeut");
        putDraft("therapeut", docId, "Fassung A", 0L);

        // Ohne expectedVersion waere der Server gezwungen, den aktuellen Stand einzusetzen
        // und damit genau das stille Ueberschreiben zu erlauben, das verhindert werden soll.
        MvcResult result = call(put("/api/patients/1/documents/" + docId + "/draft"), "therapeut",
            "{\"content\":\"Fassung B\"}");

        assertThat(result.getResponse().getStatus()).isEqualTo(400);
        assertThat(fetchDocument("therapeut", docId).get("draftContent").asText()).isEqualTo("Fassung A");
        assertThat(fetchDocument("therapeut", docId).get("draftVersion").asLong()).isEqualTo(1L);
    }
}

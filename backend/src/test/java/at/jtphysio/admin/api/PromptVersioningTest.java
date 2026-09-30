package at.jtphysio.admin.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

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
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Unveraenderbarkeit von Prompt-Versionen: Eine Inhaltsaenderung an einer
 * bereits verwendeten Version legt eine neue Version an (die alte bleibt mit
 * ihrem Inhalt erhalten), ungenutzte Entwuerfe werden direkt korrigiert,
 * Aktivierung und Rueckkehr zu aelteren Versionen wirken in place. Parallele
 * Aenderungen erhalten eigene Versionsnummern; Fork und Aktivierung werden
 * auditiert (PROMPT_CREATED / PROMPT_UPDATED).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:promptversioning;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PromptVersioningTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private PromptVersionRepository promptVersionRepository;

    @Autowired
    private ObjectMapper objectMapper;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private Long orgId() {
        return appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();
    }

    private JsonNode bodyOf(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode promptDetail(long id) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/prompts/" + id).with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        return bodyOf(result);
    }

    private int maxVersion(String name) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/prompts").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        int max = 0;
        for (JsonNode entry : bodyOf(result)) {
            if (name.equals(entry.get("name").asText())) {
                max = Math.max(max, entry.get("version").asInt());
            }
        }
        return max;
    }

    private long createPrompt(String name, String content) throws Exception {
        MvcResult created = mockMvc.perform(post("/api/admin/prompts").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":" + objectMapper.writeValueAsString(name)
                    + ",\"content\":" + objectMapper.writeValueAsString(content) + "}"))
            .andExpect(status().isCreated())
            .andReturn();
        return bodyOf(created).get("id").asLong();
    }

    private MvcResult putPrompt(long id, String name, String content, Boolean active) throws Exception {
        String json = "{\"name\":" + objectMapper.writeValueAsString(name)
            + ",\"content\":" + objectMapper.writeValueAsString(content)
            + (active == null ? "" : ",\"active\":" + active) + "}";
        return mockMvc.perform(put("/api/admin/prompts/" + id).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andReturn();
    }

    /**
     * Stellt eine Verwendung her: Die Version gilt als von Dokumenten verwendet
     * und wird unveraenderbar. Entspricht dem, was die Dokumentenerstellung per
     * Event ausloest (siehe generatingDocumentMarksPromptVersionImmutable).
     */
    private void markUsedByDocumentation(long promptVersionId) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId).orElseThrow();
        version.setImmutable(true);
        promptVersionRepository.saveAndFlush(version);
    }

    @Test
    void generatingDocumentMarksPromptVersionImmutable() throws Exception {
        // End-to-End: Dokumentenerstellung (Mock-Provider) markiert die
        // verwendete Version per Event als unveraenderbar.
        MvcResult generated = mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Patient klagt ueber Knieschmerzen beim Treppensteigen.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promptVersion").value("Dokumentation Physiotherapie v1"))
            .andReturn();
        assertThat(bodyOf(generated).get("status").asText()).isEqualTo("DRAFT");

        assertThat(promptDetail(1L).get("immutable").asBoolean()).isTrue();
        assertThat(promptVersionRepository.findById(1L).orElseThrow().isImmutable()).isTrue();
    }

    @Test
    @Transactional
    void contentChangeOnUsedVersionForksNewVersion() throws Exception {
        // Seed-v1 wird von Demo-Dokumenten verwendet (prompt_version_id = 1).
        String oldContent = promptDetail(1L).get("content").asText();
        int oldVersion = promptDetail(1L).get("version").asInt();
        int maxBefore = maxVersion("Dokumentation Physiotherapie");

        MvcResult result = putPrompt(1L, "Dokumentation Physiotherapie", "Geaenderter Inhalt", true);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode fork = bodyOf(result);
        long forkId = fork.get("id").asLong();
        assertThat(forkId).isNotEqualTo(1L);
        assertThat(fork.get("version").asInt()).isEqualTo(maxBefore + 1);
        assertThat(fork.get("content").asText()).isEqualTo("Geaenderter Inhalt");
        assertThat(fork.get("active").asBoolean()).isTrue();
        assertThat(fork.get("immutable").asBoolean()).isFalse();

        // Alte Version: Inhalt unveraendert, durch exklusive Aktivierung abgeloest.
        JsonNode old = promptDetail(1L);
        assertThat(old.get("content").asText()).isEqualTo(oldContent);
        assertThat(old.get("version").asInt()).isEqualTo(oldVersion);
        assertThat(old.get("active").asBoolean()).isFalse();
        assertThat(old.get("immutable").asBoolean()).isTrue();

        // Audit: PROMPT_CREATED fuer die neue Version.
        assertThat(auditLogRepository.findByOrganisation(orgId()))
            .anyMatch(e -> "PROMPT_CREATED".equals(e.getAction())
                && Long.valueOf(forkId).equals(e.getEntityId())
                && e.getDetail() != null
                && e.getDetail().contains("Dokumentation Physiotherapie v" + oldVersion));
    }

    @Test
    @Transactional
    void unusedDraftEditsContentInPlace() throws Exception {
        long id = createPrompt("Versionierungs-Entwurf", "Basis-Inhalt");

        MvcResult result = putPrompt(id, "Versionierungs-Entwurf", "Basis-Inhalt korrigiert", false);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode updated = bodyOf(result);
        assertThat(updated.get("id").asLong()).isEqualTo(id);
        assertThat(updated.get("version").asInt()).isEqualTo(1);
        assertThat(updated.get("content").asText()).isEqualTo("Basis-Inhalt korrigiert");

        // Keine neue Version entstanden, Aenderung als PROMPT_UPDATED auditiert.
        assertThat(maxVersion("Versionierungs-Entwurf")).isEqualTo(1);
        assertThat(auditLogRepository.findByOrganisation(orgId()))
            .anyMatch(e -> "PROMPT_UPDATED".equals(e.getAction())
                && Long.valueOf(id).equals(e.getEntityId()));
    }

    @Test
    @Transactional
    void activationAndReturnToOlderVersionWithoutContentChange() throws Exception {
        String seedContent = promptDetail(1L).get("content").asText();
        long secondId = createPrompt("Dokumentation Physiotherapie", "Zweitversion Inhalt");
        int maxBefore = maxVersion("Dokumentation Physiotherapie");

        // Neuere Version aktivieren (Inhalt unveraendert -> in place, kein Fork).
        MvcResult activated = putPrompt(secondId, "Dokumentation Physiotherapie",
            "Zweitversion Inhalt", true);
        assertThat(activated.getResponse().getStatus()).isEqualTo(200);
        assertThat(bodyOf(activated).get("id").asLong()).isEqualTo(secondId);
        assertThat(promptDetail(1L).get("active").asBoolean()).isFalse();
        assertThat(promptDetail(1L).get("content").asText()).isEqualTo(seedContent);

        // Rueckkehr zur aelteren Version (ebenfalls in place).
        MvcResult returned = putPrompt(1L, "Dokumentation Physiotherapie", seedContent, true);
        assertThat(returned.getResponse().getStatus()).isEqualTo(200);
        assertThat(bodyOf(returned).get("id").asLong()).isEqualTo(1L);
        assertThat(promptDetail(secondId).get("active").asBoolean()).isFalse();

        // Keine einzige neue Version ist entstanden.
        assertThat(maxVersion("Dokumentation Physiotherapie")).isEqualTo(maxBefore);
    }

    @Test
    void parallelContentChangesForkDistinctVersions() throws Exception {
        String series = "Parallel-Prompt-" + UUID.randomUUID().toString().substring(0, 8);
        long baseId = createPrompt(series, "Basis-Inhalt");
        markUsedByDocumentation(baseId);

        int threads = 3;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            CountDownLatch ready = new CountDownLatch(threads);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<MvcResult>> futures = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                final int index = i;
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    if (!start.await(10, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Start-Signal blieb aus");
                    }
                    return putPrompt(baseId, series, "Paralleler Inhalt " + index, null);
                }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            Set<Long> ids = new HashSet<>();
            Set<Integer> versions = new HashSet<>();
            Set<String> contents = new HashSet<>();
            for (Future<MvcResult> future : futures) {
                MvcResult result = future.get(60, TimeUnit.SECONDS);
                assertThat(result.getResponse().getStatus()).isEqualTo(200);
                JsonNode fork = bodyOf(result);
                ids.add(fork.get("id").asLong());
                versions.add(fork.get("version").asInt());
                contents.add(fork.get("content").asText());
            }
            // Jede parallele Aenderung hat eine eigene Versionsnummer erhalten.
            assertThat(ids).hasSize(threads).doesNotContain(baseId);
            assertThat(versions).containsExactlyInAnyOrder(2, 3, 4);
            assertThat(contents).containsExactlyInAnyOrder(
                "Paralleler Inhalt 0", "Paralleler Inhalt 1", "Paralleler Inhalt 2");
        } finally {
            pool.shutdownNow();
        }

        // Ausgangsversion unveraendert und weiterhin als verwendet markiert.
        JsonNode base = promptDetail(baseId);
        assertThat(base.get("content").asText()).isEqualTo("Basis-Inhalt");
        assertThat(base.get("immutable").asBoolean()).isTrue();
        assertThat(promptVersionRepository.findById(baseId).orElseThrow().isImmutable()).isTrue();
    }

    @Test
    @Transactional
    void auditTrailCoversForkAndActivation() throws Exception {
        int oldVersion = promptDetail(1L).get("version").asInt();
        int maxBefore = maxVersion("Dokumentation Physiotherapie");
        int expectedVersion = maxBefore + 1;

        // Fork ohne Aktivierungswunsch: neue Version inaktiv, Vorgaenger bleibt aktiv.
        MvcResult forked = putPrompt(1L, "Dokumentation Physiotherapie", "Audit-Inhalt", null);
        assertThat(forked.getResponse().getStatus()).isEqualTo(200);
        long forkId = bodyOf(forked).get("id").asLong();
        assertThat(promptDetail(forkId).get("active").asBoolean()).isFalse();
        assertThat(promptDetail(1L).get("active").asBoolean()).isTrue();

        AuditLogEntry created = auditLogRepository.findByOrganisation(orgId()).stream()
            .filter(e -> "PROMPT_CREATED".equals(e.getAction())
                && Long.valueOf(forkId).equals(e.getEntityId()))
            .findFirst().orElseThrow();
        assertThat(created.getDetail())
            .contains("Dokumentation Physiotherapie v" + oldVersion)
            .contains("Dokumentation Physiotherapie v" + expectedVersion);

        // Aktivierung der neuen Version: PROMPT_UPDATED mit Exklusiv-Hinweis.
        MvcResult activated = putPrompt(forkId, "Dokumentation Physiotherapie", "Audit-Inhalt", true);
        assertThat(activated.getResponse().getStatus()).isEqualTo(200);
        assertThat(bodyOf(activated).get("id").asLong()).isEqualTo(forkId);

        assertThat(auditLogRepository.findByOrganisation(orgId()))
            .anyMatch(e -> "PROMPT_UPDATED".equals(e.getAction())
                && Long.valueOf(forkId).equals(e.getEntityId())
                && e.getDetail() != null
                && e.getDetail().contains("exklusiv aktiviert"));
    }
}

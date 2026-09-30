package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import java.util.stream.Collectors;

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
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.patient.application.DocumentationService;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.GenerationRequest;
import at.jtphysio.patient.domain.GenerationRequestRepository;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import jakarta.persistence.EntityManager;

/**
 * Idempotenz der KI-Dokumentgenerierung: Wiederholungen desselben Auftrags
 * (gleicher Key, gleicher Inhalt) erzeugen kein zweites Dokument; parallele
 * Requests serialisiert der Unique-Constraint; frische PROCESSING-Auftraege
 * melden 409; veraltete (Absturz/Neustart) werden sicher wiederaufgenommen;
 * gleicher Key mit anderem Inhalt meldet 409.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:genidem;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class GenerationIdempotencyTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private DocumentationRepository documentationRepository;

    @Autowired
    private GenerationRequestRepository generationRequestRepository;

    @Autowired
    private PatientRepository patientRepository;

    @Autowired
    private EntityManager entityManager;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private Long orgId() {
        return appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();
    }

    private MvcResult postGenerate(Long patientId, String username, String key, String body)
        throws Exception {
        MockHttpServletRequestBuilder builder = post("/api/patients/" + patientId + "/documents/generate")
            .with(as(username))
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
        if (key != null) {
            builder.header("Idempotency-Key", key);
        }
        return mockMvc.perform(builder).andReturn();
    }

    private long docIdOf(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void completedStatusIsScopedToPatientAndTenant() throws Exception {
        String key = UUID.randomUUID().toString();
        MvcResult created = postGenerate(1L, "therapeut", key, "{\"sourceNotes\":\"Synthetischer Status-Test\"}");
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
            .get("/api/patients/1/documents/generation/" + key).with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("COMPLETED"))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.documentId").value(docIdOf(created)));
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
            .get("/api/patients/2/documents/generation/" + key).with(as("therapeut")))
            .andExpect(status().isNotFound());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
            .get("/api/patients/1/documents/generation/" + UUID.randomUUID()).with(as("therapeut")))
            .andExpect(status().isNotFound());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
            .get("/api/patients/1/documents/generation/" + key))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void missingKeyIsRejectedWithBadRequest() throws Exception {
        MvcResult result = postGenerate(1L, "therapeut", null,
            "{\"sourceNotes\":\"Notizen ohne Key.\"}");
        assertThat(result.getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    void sameKeySameContentYieldsSingleDocument() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = "{\"sourceNotes\":\"Idempotente Notizen ueber Knieschmerzen.\"}";
        long docsBefore = documentationRepository.count();

        MvcResult first = postGenerate(1L, "therapeut", key, body);
        assertThat(first.getResponse().getStatus()).isEqualTo(200);
        long firstId = docIdOf(first);

        MvcResult second = postGenerate(1L, "therapeut", key, body);
        assertThat(second.getResponse().getStatus()).isEqualTo(200);
        assertThat(docIdOf(second)).isEqualTo(firstId);

        assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);
        // Stille Wiederholung: kein zweites Generierungs-Audit fuer dasselbe Dokument.
        long generateEvents = auditLogRepository.findByOrganisation(orgId()).stream()
            .filter(e -> "AI_DOCUMENT_GENERATED".equals(e.getAction())
                && Long.valueOf(firstId).equals(e.getEntityId()))
            .count();
        assertThat(generateEvents).isEqualTo(1);
    }

    @Test
    void sameKeyDifferentContentConflicts() throws Exception {
        String key = UUID.randomUUID().toString();
        long docsBefore = documentationRepository.count();

        MvcResult first = postGenerate(1L, "therapeut", key,
            "{\"sourceNotes\":\"Erste Notizen.\"}");
        assertThat(first.getResponse().getStatus()).isEqualTo(200);

        MvcResult conflict = postGenerate(1L, "therapeut", key,
            "{\"sourceNotes\":\"Veraenderte Notizen.\"}");
        assertThat(conflict.getResponse().getStatus()).isEqualTo(409);

        // Gleicher Key bei anderem Patient (Inhalt enthaelt Patient) ebenfalls Konflikt.
        MvcResult foreign = postGenerate(2L, "therapeut", key,
            "{\"sourceNotes\":\"Erste Notizen.\"}");
        assertThat(foreign.getResponse().getStatus()).isEqualTo(409);

        assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);
    }

    @Test
    void parallelSameKeyYieldsSingleDocument() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = "{\"sourceNotes\":\"Parallele Notizen ueber Rueckenschmerzen.\"}";
        long docsBefore = documentationRepository.count();

        int threads = 2;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            CountDownLatch ready = new CountDownLatch(threads);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<MvcResult>> futures = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    if (!start.await(10, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Start-Signal blieb aus");
                    }
                    return postGenerate(1L, "therapeut", key, body);
                }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            Set<Integer> statuses = futures.stream()
                .map(future -> {
                    try {
                        return future.get(60, TimeUnit.SECONDS).getResponse().getStatus();
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                })
                .collect(Collectors.toSet());
            assertThat(statuses).isSubsetOf(Set.of(200, 409));
            assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);

            List<Long> docIds = new ArrayList<>();
            for (Future<MvcResult> future : futures) {
                MvcResult result = future.get(60, TimeUnit.SECONDS);
                if (result.getResponse().getStatus() == 200) {
                    docIds.add(docIdOf(result));
                }
            }
            assertThat(docIds).isNotEmpty();
            assertThat(new HashSet<>(docIds)).hasSize(1);
        } finally {
            pool.shutdownNow();
        }
    }

    private GenerationRequest stuckRequest(String key, String notes) {
        var patient = patientRepository.findByIdAndOrganisationId(1L, orgId()).orElseThrow();
        GenerationRequest request = new GenerationRequest(patient.getOrganisation(), patient, key,
            DocumentationService.contentHash(1L, notes, null, 1L));
        return generationRequestRepository.saveAndFlush(request);
    }

    @Test
    @Transactional
    void freshProcessingRequestConflicts() throws Exception {
        String key = UUID.randomUUID().toString();
        String notes = "Notizen mit laufendem Auftrag.";
        stuckRequest(key, notes);

        MvcResult result = postGenerate(1L, "therapeut", key,
            objectMapper.writeValueAsString(java.util.Map.of("sourceNotes", notes)));
        assertThat(result.getResponse().getStatus()).isEqualTo(409);
        assertThat(result.getResponse().getContentAsString()).contains("bereits verarbeitet");
    }

    @Test
    @Transactional
    void staleProcessingRequestIsResumedAfterRestart() throws Exception {
        String key = UUID.randomUUID().toString();
        String notes = "Notizen eines abgestuerzten Auftrags.";
        GenerationRequest stuck = stuckRequest(key, notes);
        // Absturz/Neustart simulieren: PROCESSING, Heartbeat eine Stunde alt
        // (Zeit in Java berechnet, JPQL statt DB-Zeitfunktionen; Refresh, weil
        // die Zeile im gleichen Persistence-Context gemanagt ist).
        entityManager.createQuery(
                "UPDATE GenerationRequest r SET r.updatedAt = :stale WHERE r.id = :id")
            .setParameter("stale", java.time.LocalDateTime.now().minusHours(1))
            .setParameter("id", stuck.getId())
            .executeUpdate();
        entityManager.flush();
        entityManager.refresh(stuck);

        long docsBefore = documentationRepository.count();
        MvcResult result = postGenerate(1L, "therapeut", key,
            objectMapper.writeValueAsString(java.util.Map.of("sourceNotes", notes)));
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);

        GenerationRequest completed = generationRequestRepository
            .findByOrganisationIdAndIdempotencyKey(orgId(), key).orElseThrow();
        assertThat(completed.getStatus()).isEqualTo(GenerationRequest.Status.COMPLETED);
        assertThat(completed.getDocumentationId()).isEqualTo(docIdOf(result));
    }
}

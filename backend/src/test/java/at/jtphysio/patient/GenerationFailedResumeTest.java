package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.GenerationRequest;
import at.jtphysio.patient.domain.GenerationRequestRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Gescheiterte Auftraege (z. B. Provider-Timeout mit unklarem Ausgang) werden
 * als FAILED gespeichert und nur per expliziter Wiederaufnahme mit gleichem
 * Inhalt erneut ausgefuehrt – kein blindes Wiederholen: pro Request genau ein
 * Provider-Versuch, kein zweites Dokument bei Wiederholung.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:genfailed;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class GenerationFailedResumeTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private DocumentationRepository documentationRepository;

    @Autowired
    private GenerationRequestRepository generationRequestRepository;

    @MockBean
    private AiClientFactory aiClientFactory;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private Long orgId() {
        return appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();
    }

    private MvcResult postGenerate(String key, String notes) throws Exception {
        return mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(java.util.Map.of("sourceNotes", notes))))
            .andReturn();
    }

    private DocumentAiClient stubClient() {
        DocumentAiClient stub = Mockito.mock(DocumentAiClient.class);
        when(stub.name()).thenReturn("stub-extern");
        when(aiClientFactory.current()).thenReturn(stub);
        return stub;
    }

    @Test
    void failedRequestAllowsExplicitResumeWithoutSecondDocument() throws Exception {
        DocumentAiClient stub = stubClient();
        String goodContent = "1. Befund / Anamnese\nSchmerzen.\n\n2. Behandlung / Massnahmen\n"
            + "Training.\n\n3. Verlauf und Reaktion des Patienten\nGut.\n\n"
            + "4. Empfehlung / naechste Schritte\nFortsetzen.";
        when(stub.generate(any(AiRequest.class), any()))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Provider Timeout"))
            .thenAnswer(inv -> new AiResult("stub-extern", "stub-modell", goodContent, "stop"));

        String key = UUID.randomUUID().toString();
        String notes = "Notizen mit einmaligem Provider-Ausfall.";
        long docsBefore = documentationRepository.count();

        MvcResult failed = postGenerate(key, notes);
        assertThat(failed.getResponse().getStatus()).isEqualTo(502);
        GenerationRequest stored = generationRequestRepository
            .findByOrganisationIdAndIdempotencyKey(orgId(), key).orElseThrow();
        assertThat(stored.getStatus()).isEqualTo(GenerationRequest.Status.FAILED);

        MvcResult resumed = postGenerate(key, notes);
        assertThat(resumed.getResponse().getStatus()).isEqualTo(200);
        long resumedId = objectMapper.readTree(resumed.getResponse().getContentAsString())
            .get("id").asLong();
        assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);

        GenerationRequest completed = generationRequestRepository
            .findByOrganisationIdAndIdempotencyKey(orgId(), key).orElseThrow();
        assertThat(completed.getStatus()).isEqualTo(GenerationRequest.Status.COMPLETED);
        assertThat(completed.getDocumentationId()).isEqualTo(resumedId);

        // Dritte Wiederholung liefert das gespeicherte Dokument (kein drittes).
        MvcResult replay = postGenerate(key, notes);
        assertThat(replay.getResponse().getStatus()).isEqualTo(200);
        assertThat(objectMapper.readTree(replay.getResponse().getContentAsString())
            .get("id").asLong()).isEqualTo(resumedId);
        assertThat(documentationRepository.count()).isEqualTo(docsBefore + 1);
    }

    @Test
    void timeoutWithoutClearOutcomeIsNotRetriedBlindly() throws Exception {
        DocumentAiClient stub = stubClient();
        when(stub.generate(any(AiRequest.class), any()))
            .thenThrow(new ResourceAccessException("Read timed out"));

        String key = UUID.randomUUID().toString();
        long docsBefore = documentationRepository.count();

        MvcResult first = postGenerate(key, "Notizen mit unklarem Timeout-Ausgang.");
        assertThat(first.getResponse().getStatus()).isEqualTo(502);
        MvcResult second = postGenerate(key, "Notizen mit unklarem Timeout-Ausgang.");
        assertThat(second.getResponse().getStatus()).isEqualTo(502);

        // Genau ein Provider-Versuch pro Request, kein Dokument, Auftrag FAILED.
        verify(stub, times(2)).generate(any(AiRequest.class), any());
        assertThat(documentationRepository.count()).isEqualTo(docsBefore);
        assertThat(generationRequestRepository.findByOrganisationIdAndIdempotencyKey(orgId(), key)
            .orElseThrow().getStatus()).isEqualTo(GenerationRequest.Status.FAILED);
    }
}

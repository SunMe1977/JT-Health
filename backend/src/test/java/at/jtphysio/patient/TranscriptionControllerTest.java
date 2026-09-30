package at.jtphysio.patient;

import at.jtphysio.patient.api.TranscriptionController;
import at.jtphysio.patient.application.TranscriptionService;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.security.SecurityService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;
import java.net.InetSocketAddress;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class TranscriptionControllerTest {
    HttpServer server;
    PatientRepository patients;
    TranscriptionController controller;
    AtomicInteger requests;

    @BeforeEach void setup() throws Exception {
        requests = new AtomicInteger();
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/transcribe", exchange -> {
            requests.incrementAndGet();
            assertThat(exchange.getRequestBody().readAllBytes()).containsExactly(1, 2, 3);
            byte[] body = "{\"text\":\"Synthetisches Transkript\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body); exchange.close();
        });
        server.start();
        patients = mock(PatientRepository.class);
        when(patients.findByIdAndOrganisationId(1L, 10L)).thenReturn(Optional.of(mock(Patient.class)));
        SecurityService security = mock(SecurityService.class);
        when(security.organisationId()).thenReturn(10L);
        controller = new TranscriptionController(new TranscriptionService(patients, new ObjectMapper(), "http://127.0.0.1:" + server.getAddress().getPort()), security);
    }
    @AfterEach void stop() { server.stop(0); }
    MockHttpServletRequest audio(String type, byte[] bytes) {
        var request = new MockHttpServletRequest(); request.setContentType(type); request.setContent(bytes); return request;
    }
    @Test void forwardsAudioAndReturnsTranscript() throws Exception {
        assertThat(controller.transcribe(1L, audio("audio/webm;codecs=opus", new byte[]{1,2,3})))
            .containsEntry("text", "Synthetisches Transkript");
        assertThat(requests.get()).isEqualTo(1);
    }
    @Test void rejectsForeignPatientBeforeUploading() {
        assertThatThrownBy(() -> controller.transcribe(2L, audio("audio/webm", new byte[]{1,2,3})))
            .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode().value()).isEqualTo(404));
        assertThat(requests.get()).isZero();
    }
    @Test void rejectsUnsupportedContentType() {
        assertThatThrownBy(() -> controller.transcribe(1L, audio("text/html", new byte[]{1,2,3})))
            .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode().value()).isEqualTo(415));
        assertThat(requests.get()).isZero();
    }
    @Test void rejectsOversizedAndEmptyAudioAndReleasesCapacity() throws Exception {
        assertThatThrownBy(() -> controller.transcribe(1L, audio("audio/webm", new byte[10*1024*1024+1])))
            .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode().value()).isEqualTo(413));
        assertThatThrownBy(() -> controller.transcribe(1L, audio("audio/webm", new byte[0])))
            .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode().value()).isEqualTo(400));
        assertThat(requests.get()).isZero();
        assertThat(controller.transcribe(1L, audio("audio/webm", new byte[]{1,2,3}))).containsKey("text");
    }
}

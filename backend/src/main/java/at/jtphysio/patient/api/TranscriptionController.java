package at.jtphysio.patient.api;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/transcribe")
public class TranscriptionController {
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final Set<String> TYPES = Set.of("audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg");
    private final Semaphore capacity = new Semaphore(1);
    private final PatientRepository patients;
    private final SecurityService security;
    private final ObjectMapper mapper;
    private final String url;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public TranscriptionController(PatientRepository patients, SecurityService security, ObjectMapper mapper,
                                   @Value("${app.whisper.url:}") String url) {
        this.patients = patients; this.security = security; this.mapper = mapper; this.url = url;
    }

    @PostMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_CREATE)")
    public Map<String, String> transcribe(@PathVariable Long patientId, HttpServletRequest request) throws IOException {
        patients.findByIdAndOrganisationId(patientId, security.organisationId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
        if (url.isBlank()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Whisper ist auf diesem Server noch nicht aktiviert");
        String type = request.getContentType();
        if (type == null || !TYPES.contains(type.split(";")[0].trim()))
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Audioformat nicht unterstützt");
        if (!capacity.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Whisper ist beschäftigt. Bitte erneut versuchen.");
        try {
            byte[] audio = request.getInputStream().readNBytes(MAX_BYTES + 1);
            if (audio.length > MAX_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Aufnahme maximal 10 MB");
            if (audio.length == 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Aufnahme ist leer");
            HttpRequest upstream = HttpRequest.newBuilder(URI.create(url + "/transcribe"))
                .timeout(Duration.ofSeconds(110)).header("Content-Type", type)
                .POST(HttpRequest.BodyPublishers.ofByteArray(audio)).build();
            HttpResponse<String> response = client.send(upstream, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 400 || response.statusCode() == 413)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Aufnahme ungültig oder länger als zwei Minuten");
            if (response.statusCode() != 200)
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Whisper derzeit nicht verfügbar. Aufnahme bleibt im Browser.");
            String text = mapper.readTree(response.body()).path("text").asText("");
            return Map.of("text", text);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Transkription unterbrochen");
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "Whisper antwortet nicht. Aufnahme bleibt im Browser.");
        } finally { capacity.release(); }
    }
}

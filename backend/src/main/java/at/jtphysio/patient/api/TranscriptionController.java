package at.jtphysio.patient.api;

import java.io.IOException;
import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import at.jtphysio.patient.application.TranscriptionService;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/transcribe")
public class TranscriptionController {
    private final TranscriptionService transcription;
    private final SecurityService security;

    public TranscriptionController(TranscriptionService transcription, SecurityService security) {
        this.transcription = transcription;
        this.security = security;
    }

    @PostMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_CREATE)")
    public Map<String, String> transcribe(@PathVariable Long patientId, HttpServletRequest request) throws IOException {
        return transcription.transcribe(patientId, security.organisationId(), request.getContentType(), request.getInputStream());
    }
}

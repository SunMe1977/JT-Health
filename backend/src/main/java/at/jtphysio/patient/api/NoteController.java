package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import at.jtphysio.patient.application.NoteService;
import at.jtphysio.patient.application.PatientDtos.Note;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/notes")
public class NoteController {

    private final NoteService noteService;
    private final SecurityService securityService;

    public NoteController(NoteService noteService, SecurityService securityService) {
        this.noteService = noteService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_READ)")
    public List<Note> list(@PathVariable Long patientId) {
        return noteService.list(securityService.organisationId(), patientId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_CREATE)")
    public Note create(@PathVariable Long patientId, @Valid @RequestBody NoteRequest request,
                       @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return noteService.create(securityService.organisationId(), securityService.username(),
            patientId, request.body(), key);
    }

    public record NoteRequest(
        @NotBlank(message = "Notiz darf nicht leer sein")
        @Size(max = 10000, message = "Notiz ist zu lang")
        String body) {
    }
}

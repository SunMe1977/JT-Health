package at.jtphysio.patient.api;

import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import at.jtphysio.patient.application.WorkspaceDraftService;

@RestController
@RequestMapping("/api/workspace-drafts")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
public class WorkspaceDraftController {
    private final WorkspaceDraftService drafts;
    public WorkspaceDraftController(WorkspaceDraftService drafts) {
        this.drafts = drafts;
    }
    @GetMapping
    public ResponseEntity<List<WorkspaceDraftService.Entry>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(drafts.list());
    }
    @PutMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ) and "
        + "(@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_CREATE) or "
        + "@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_GENERATE_AI))")
    public ResponseEntity<WorkspaceDraftService.Entry> save(@Valid @RequestBody Save request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            drafts.save(request.key(), request.content(), request.expectedRevision()));
    }
    public record Save(@NotBlank @Size(max=800) String key, @Size(max=100000) String content,
                       @Size(max=36) String expectedRevision) {}
}

package at.jtphysio.patient.api;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import at.jtphysio.patient.application.PatientExportService;

@RestController
@RequestMapping("/api/patients")
public class PatientExportController {
    private final PatientExportService exports;
    public PatientExportController(PatientExportService exports) { this.exports=exports; }
    @GetMapping("/{patientId}/export")
    @PreAuthorize("hasRole('ADMIN') and @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ) "
        + "and @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).NOTE_READ) "
        + "and @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ) "
        + "and @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).APPOINTMENT_READ) "
        + "and @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).COMMUNICATION_READ)")
    public ResponseEntity<PatientExportService.Export> export(@PathVariable long patientId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .header("Content-Disposition","attachment; filename=\"patient-"+patientId+".json\"")
            .body(exports.export(patientId));
    }
}

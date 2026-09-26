package at.jtphysio.dashboard;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.patient.domain.AppointmentRepository;
import at.jtphysio.patient.domain.DocumentStatus;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final PatientRepository patientRepository;
    private final DocumentationRepository documentationRepository;
    private final AppointmentRepository appointmentRepository;
    private final AuditLogRepository auditLogRepository;
    private final SecurityService securityService;

    public DashboardController(PatientRepository patientRepository,
                               DocumentationRepository documentationRepository,
                               AppointmentRepository appointmentRepository,
                               AuditLogRepository auditLogRepository,
                               SecurityService securityService) {
        this.patientRepository = patientRepository;
        this.documentationRepository = documentationRepository;
        this.appointmentRepository = appointmentRepository;
        this.auditLogRepository = auditLogRepository;
        this.securityService = securityService;
    }

    @GetMapping("/summary")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
    public DashboardSummary summary() {
        Long orgId = securityService.organisationId();
        long open = documentationRepository.countByOrganisationIdAndStatus(orgId, DocumentStatus.DRAFT);
        long aiActivities = auditLogRepository.countByActions(orgId, List.of(AuditActions.AI_DOCUMENT_GENERATED, AuditActions.DOCUMENT_APPROVED, AuditActions.DOCUMENT_REJECTED));
        return new DashboardSummary(
            patientRepository.countByOrganisationId(orgId),
            open,
            open,
            aiActivities
        );
    }

    public record DashboardSummary(long patients, long openDocuments, long pendingApprovals,
                                   long aiActivities) {
    }

    /** Anstehende Termine der Organisation (ab heute 00:00, aufsteigend). Zr Demo-Dashboard und Termine-Seite. */
    @GetMapping("/appointments")
    @Transactional(readOnly = true)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).APPOINTMENT_READ)")
    public List<AppointmentEntry> appointments(
            @RequestParam(defaultValue = "30") int days) {
        Long orgId = securityService.organisationId();
        int window = Math.max(1, Math.min(days, 90));
        LocalDateTime from = LocalDate.now().atStartOfDay();
        LocalDateTime to = from.plusDays(window).plusSeconds(-1);
        return appointmentRepository
            .findByOrganisationIdAndOccursAtBetweenOrderByOccursAtAsc(orgId, from, to)
            .stream()
            .map(a -> new AppointmentEntry(a.getId(), a.getPatient().getId(),
                a.getPatient().getFirstName() + " " + a.getPatient().getLastName(),
                a.getOccursAt(), a.getReason()))
            .toList();
    }

    /** Offene KI-Entwuerfe (DRAFT) der Organisation, neueste zuerst. */
    @GetMapping("/open-documents")
    @Transactional(readOnly = true)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public List<OpenDocumentEntry> openDocuments() {
        Long orgId = securityService.organisationId();
        return documentationRepository
            .findTop20ByOrganisationIdAndStatusOrderByCreatedAtDesc(orgId, DocumentStatus.DRAFT)
            .stream()
            .map(d -> new OpenDocumentEntry(d.getId(), d.getPatient().getId(),
                d.getPatient().getFirstName() + " " + d.getPatient().getLastName(),
                d.getAiProvider(), d.getAiModel(), d.getStatus().name(), d.getCreatedAt()))
            .toList();
    }

    public record AppointmentEntry(Long id, Long patientId, String patientName,
                                   LocalDateTime occursAt, String reason) {
    }

    public record OpenDocumentEntry(Long id, Long patientId, String patientName,
                                    String aiProvider, String aiModel, String status,
                                    LocalDateTime createdAt) {
    }
}

package at.jtphysio.dashboard;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.audit.domain.AuditLogRepository;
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
    private final AuditLogRepository auditLogRepository;
    private final SecurityService securityService;

    public DashboardController(PatientRepository patientRepository,
                               DocumentationRepository documentationRepository,
                               AuditLogRepository auditLogRepository,
                               SecurityService securityService) {
        this.patientRepository = patientRepository;
        this.documentationRepository = documentationRepository;
        this.auditLogRepository = auditLogRepository;
        this.securityService = securityService;
    }

    @GetMapping("/summary")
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
}

package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.patient.application.PatientCommunicationService;
import at.jtphysio.patient.application.PatientDtos.Communication;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/communications")
public class PatientCommunicationController {

    private final PatientCommunicationService communicationService;
    private final SecurityService securityService;

    public PatientCommunicationController(PatientCommunicationService communicationService,
                                          SecurityService securityService) {
        this.communicationService = communicationService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).COMMUNICATION_READ)")
    public List<Communication> list(@PathVariable Long patientId) {
        return communicationService.list(securityService.organisationId(), patientId);
    }

    @PostMapping("/generate")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).COMMUNICATION_CREATE)")
    public Communication generate(@PathVariable Long patientId, @RequestBody GenerateRequest request) {
        return communicationService.generate(securityService.organisationId(),
            securityService.username(), patientId, request.documentationId());
    }

    @PostMapping("/{communicationId}/approve")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).COMMUNICATION_CREATE)"
        + " and @perm.isCommunicationOwner(#patientId, #communicationId)")
    public Communication approve(@PathVariable Long patientId, @PathVariable Long communicationId,
                                 @RequestBody ApproveRequest request) {
        return communicationService.approve(securityService.organisationId(),
            securityService.username(), patientId, communicationId, request.subject(), request.body());
    }

    @PostMapping("/{communicationId}/send")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).COMMUNICATION_SEND)"
        + " and @perm.isCommunicationOwner(#patientId, #communicationId)")
    public Communication send(@PathVariable Long patientId, @PathVariable Long communicationId) {
        return communicationService.send(securityService.organisationId(),
            securityService.username(), patientId, communicationId);
    }

    public record GenerateRequest(Long documentationId) {
    }

    public record ApproveRequest(String subject, String body) {
    }
}

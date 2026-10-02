package at.jtphysio.integration;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import at.jtphysio.security.SecurityService;
import jakarta.servlet.http.HttpServletResponse;
@RestController
@RequestMapping("/api/integrations/patients/{patient}")
public class PatientIntegrationController {
    private final PortalService portal;
    private final SecurityService security;
    private final FhirService fhir;
    public PatientIntegrationController(PortalService portal,SecurityService security,FhirService fhir) {this.portal=portal;this.security=security;this.fhir=fhir;}
    @ModelAttribute void noCache(HttpServletResponse response) {response.setHeader("Cache-Control","no-store");}
    public record Invitation(boolean identityVerified) {}
    @PostMapping("/invitation")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ) && @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).CONSENT_MANAGE)")
    public Object invite(@PathVariable long patient,@RequestBody Invitation request) {return portal.invite(security.organisationId(),security.username(),patient,request.identityVerified());}
    @DeleteMapping("/portal-access")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ) && @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).CONSENT_MANAGE)")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT) public void revoke(@PathVariable long patient) {portal.revoke(security.organisationId(),security.username(),patient);}
    @GetMapping("/reports")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public Object shared(@PathVariable long patient) {return portal.shared(security.organisationId(),patient,security.principal().getId(),security.username());}
    @GetMapping(value="/fhir",produces="application/fhir+json")
    @PreAuthorize("hasRole('ADMIN') && @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ) && @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public Object export(@PathVariable long patient) {return fhir.export(security.organisationId(),patient,security.username());}
}

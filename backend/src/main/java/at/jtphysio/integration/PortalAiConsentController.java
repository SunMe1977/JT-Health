package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/patient-portal/ai-consent")
public class PortalAiConsentController {
    private final PortalService portal;private final ClinicalSummaryService service;
    public PortalAiConsentController(PortalService portal,ClinicalSummaryService service){this.portal=portal;this.service=service;}
    public record Consent(boolean allowed){}
    @GetMapping public Object get(@RequestHeader(value="Authorization",required=false) String auth){return service.consent(portal.authenticate(auth));}
    @PostMapping public Object set(@RequestHeader(value="Authorization",required=false) String auth,@RequestBody Consent request){var identity=portal.authenticate(auth);service.consent(identity,request.allowed());return service.consent(identity);}
}

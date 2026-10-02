package at.jtphysio.integration;
import at.jtphysio.security.SecurityService;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.access.prepost.PreAuthorize;
import jakarta.servlet.http.HttpServletResponse;
@RestController
@RequestMapping("/api/integrations/patients/{patient}/reports/{report}/summaries")
public class ClinicalSummaryController {
    private final ClinicalSummaryService service;private final SecurityService security;
    public ClinicalSummaryController(ClinicalSummaryService service,SecurityService security){this.service=service;this.security=security;}
    @ModelAttribute void noCache(HttpServletResponse response){response.setHeader("Cache-Control","no-store");}
    public record Generate(boolean simulation){}
    public record Review(int revision,boolean approve,boolean checkedAgainstSource,String content){}
    @GetMapping @PreAuthorize("@permissionService.has(authentication,T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public Object list(@PathVariable long patient,@PathVariable String report){return service.list(security.organisationId(),patient,security.principal().getId(),security.username(),report);}
    @PostMapping @PreAuthorize("@permissionService.has(authentication,T(at.jtphysio.user.AppPermission).DOCUMENT_GENERATE_AI)")
    public Object generate(@PathVariable long patient,@PathVariable String report,@RequestHeader("Idempotency-Key") String key,@RequestBody Generate request){return service.generate(security.organisationId(),patient,security.principal().getId(),security.username(),report,key,request.simulation());}
    @PostMapping("/{id}/review") @PreAuthorize("@permissionService.has(authentication,T(at.jtphysio.user.AppPermission).DOCUMENT_APPROVE)")
    public Object review(@PathVariable long patient,@PathVariable String report,@PathVariable String id,@RequestBody Review request){return service.review(security.organisationId(),patient,security.principal().getId(),security.username(),report,id,request.revision(),request.approve(),request.checkedAgainstSource(),request.content());}
}

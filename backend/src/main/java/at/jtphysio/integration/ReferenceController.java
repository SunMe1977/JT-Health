package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import at.jtphysio.security.SecurityService;
@RestController
@RequestMapping("/api/integrations/reference")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).SETTINGS_MANAGE)")
public class ReferenceController {
    private final ReferenceGateway gateway;
    private final SecurityService security;
    public ReferenceController(ReferenceGateway gateway,SecurityService security){this.gateway=gateway;this.security=security;}
    public record Callback(String state,String code){}
    public record FailureTest(int failures){}
    @GetMapping public Object status(){return gateway.status(security.organisationId());}
    @PostMapping("/oauth/start") public Object start(){return gateway.start(security.organisationId(),security.principal().getId(),security.username());}
    @PostMapping("/oauth/finish") public Object finish(@RequestBody Callback request){return gateway.finish(security.organisationId(),security.principal().getId(),security.username(),request.state(),request.code());}
    @DeleteMapping @ResponseStatus(HttpStatus.NO_CONTENT) public void disconnect(){gateway.disconnect(security.organisationId(),security.username());}
    @GetMapping("/operations") public Object operations(){return gateway.operations(security.organisationId());}
    @PostMapping("/commands") public Object command(@RequestHeader("Idempotency-Key") String key,@RequestBody IntegrationService.Command command){return gateway.command(security.organisationId(),security.username(),key,command);}
    @GetMapping("/smart") public Object smart(){return gateway.smart(security.organisationId());}
    @PostMapping("/webhooks/subscribe") @ResponseStatus(HttpStatus.NO_CONTENT) public void subscribe(){gateway.subscribe(security.organisationId(),security.username());}
    @PostMapping("/webhooks/test") public Object test(@RequestBody FailureTest request){return gateway.testEvent(security.organisationId(),security.username(),request.failures());}
}

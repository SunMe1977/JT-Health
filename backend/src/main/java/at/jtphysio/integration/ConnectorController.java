package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
import jakarta.servlet.http.HttpServletResponse;
/** Opaque scoped client tokens only; staff sessions never grant connector access. */
@RestController
@RequestMapping("/api/connect")
public class ConnectorController {
    private final IntegrationService service;
    public ConnectorController(IntegrationService service) { this.service=service; }
    @ModelAttribute void noCache(HttpServletResponse response) { response.setHeader("Cache-Control","no-store"); }
    @GetMapping("/calendar/availability") public Object availability(@RequestHeader(value="Authorization",required=false) String auth,@RequestParam String resource,@RequestParam java.time.Instant from,@RequestParam java.time.Instant to) {
        var client=service.authenticate(auth,"calendar:read");return service.availability(client.organisationId(),resource,from,to);
    }
    @GetMapping("/operations") public Object operations(@RequestHeader(value="Authorization",required=false) String auth) {
        var client=service.authenticate(auth,"sandbox:read"); return service.list(client.organisationId());
    }
    @PostMapping("/commands") public Object command(@RequestHeader(value="Authorization",required=false) String auth,@RequestHeader("Idempotency-Key") String key,@RequestBody IntegrationService.Command command) {
        var client=service.authenticate(auth,command.kind()+":write");
        return service.command(client.organisationId(),"client:"+client.clientId(),key,command);
    }
}

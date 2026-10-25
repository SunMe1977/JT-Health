package at.jtphysio.integration;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import jakarta.servlet.http.HttpServletResponse;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/integrations/provider-events")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).SETTINGS_MANAGE)")
public class ProviderEventAdminController {
    private final ProviderEventService service;
    private final SecurityService security;
    public ProviderEventAdminController(ProviderEventService service,SecurityService security) { this.service=service;this.security=security; }
    @ModelAttribute void noCache(HttpServletResponse response) { response.setHeader("Cache-Control","no-store"); }
    @GetMapping("/connections") public Object connections() { return service.connections(security.organisationId()); }
    @PostMapping("/connections") @ResponseStatus(HttpStatus.CREATED)
    public Object create(@RequestBody ProviderEventService.Create request) { return service.create(security.organisationId(),security.username(),request); }
    @DeleteMapping("/connections/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void disable(@PathVariable String id) { service.disable(security.organisationId(),security.username(),id); }
    @GetMapping public Object events() { return service.events(security.organisationId()); }
}

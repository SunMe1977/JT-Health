package at.jtphysio.integration;

import java.util.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import at.jtphysio.security.SecurityService;
import jakarta.servlet.http.HttpServletResponse;

@RestController
@RequestMapping("/api/integrations")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).SETTINGS_MANAGE)")
public class IntegrationAdapterController {
    private final IntegrationService service;
    private final SecurityService security;
    public IntegrationAdapterController(IntegrationService service,SecurityService security) { this.service=service;this.security=security; }
    @ModelAttribute void noCache(HttpServletResponse response) { response.setHeader("Cache-Control","no-store"); }
    @GetMapping("/adapters") public List<Map<String,String>> adapters() {
        return List.of(
            adapter("csv-import","Patientenstamm importieren","ready","POST /api/patients/import/csv"),
            adapter("calendar","Verfügbarkeit, Reservierung, Bestätigung und Stornierung","sandbox","/api/connect/commands"),
            adapter("voice","Einwilligungsmarker, Rückruf und menschliche Übergabe","sandbox","/api/connect/commands"),
            adapter("payment","Autorisierung, Aufteilung, Erstattung und Abgleich","sandbox","/api/connect/commands"),
            adapter("transport","Angebot, Freigabe, Buchung, Änderung und Stornierung","sandbox","/api/connect/commands"),
            adapter("webhook","Mandantengetrennte Outbox mit Zustelltests","sandbox","/api/integrations/webhooks"),
            adapter("fhir","FHIR R4 Patient, freigegebene DocumentReference und Provenance","export","/api/integrations/patients/{id}/fhir"),
            adapter("smart","SMART App Launch benötigt Anbieterregistrierung und OAuth-Konfiguration","not-configured",""),
            adapter("patient-portal","Eigene Textberichte, Aufnahmebogen und widerrufbare Freigaben","pilot","/patient-portal")
        );
    }
    private Map<String,String> adapter(String name,String description,String status,String endpoint) { return Map.of("name",name,"description",description,"status",status,"endpoint",endpoint); }
    public record ClientRequest(String name,String purpose,List<String> scopes) {}
    @GetMapping("/clients") public Object clients() { return service.clients(security.organisationId()); }
    @PostMapping("/clients") public Object issue(@RequestBody ClientRequest request) { return service.issue(security.organisationId(),security.username(),request.name(),request.purpose(),request.scopes()); }
    @DeleteMapping("/clients/{id}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT) public void revoke(@PathVariable String id) { service.revoke(security.organisationId(),security.username(),id); }
    @GetMapping("/operations") public Object operations() { return service.list(security.organisationId()); }
    @DeleteMapping("/sandbox") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void reset() {service.reset(security.organisationId(),security.username());}
    @GetMapping("/calendar/availability") public Object availability(@RequestParam String resource,@RequestParam java.time.Instant from,@RequestParam java.time.Instant to) {return service.availability(security.organisationId(),resource,from,to);}
    @PostMapping("/commands") public Object command(@RequestHeader("Idempotency-Key") String key,@RequestBody IntegrationService.Command command) { return service.command(security.organisationId(),security.username(),key,command); }
    @GetMapping("/webhooks") public Object webhooks() { return service.webhooks(security.organisationId()); }
    @PostMapping("/webhooks/{id}/signature-example") public Object signature(@PathVariable String id) {return service.signedExample(security.organisationId(),id);}
    @PostMapping("/webhooks/{id}/test") public Object test(@PathVariable String id,@RequestParam(defaultValue="false") boolean failure) { return service.deliver(security.organisationId(),security.username(),id,failure); }
}

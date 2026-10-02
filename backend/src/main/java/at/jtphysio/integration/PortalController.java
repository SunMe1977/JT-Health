package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
@RestController
@RequestMapping("/api/patient-portal")
public class PortalController {
    private final PortalService portal;
    private final FhirService fhir;
    public PortalController(PortalService portal,FhirService fhir) {this.portal=portal;this.fhir=fhir;}
    @ModelAttribute void noCache(HttpServletResponse response) {response.setHeader("Cache-Control","no-store");}
    public record Activation(String invitation) {}
    public record Upload(String title,String content,String source) {}
    public record Grant(boolean allow) {}
    public record FhirImport(com.fasterxml.jackson.databind.JsonNode bundle,boolean confirmedOwnRecords) {}
    @PostMapping("/fhir/preview") public Object preview(@RequestHeader(value="Authorization",required=false) String auth,@RequestBody FhirImport request) {portal.authenticate(auth);return fhir.preview(request.bundle());}
    @PostMapping("/fhir/import") public Object importFhir(@RequestHeader(value="Authorization",required=false) String auth,@RequestBody FhirImport request) {
        var identity=portal.authenticate(auth);
        if(!request.confirmedOwnRecords()) throw IntegrationService.error(org.springframework.http.HttpStatus.BAD_REQUEST,"Zuordnung zu eigenen Unterlagen ausdrücklich bestätigen");
        var preview=fhir.preview(request.bundle());
        return portal.upload(identity,"FHIR-Import (ungeprüft)","Quelle SHA-256: "+preview.sourceHash()+"\n\n"+String.join("\n\n",preview.documents()),"FHIR_IMPORT");
    }
    @PostMapping("/activate") public Object activate(@RequestBody Activation request,HttpServletRequest http) { return portal.activate(request.invitation(),http.getRemoteAddr()); }
    @GetMapping public Object overview(@RequestHeader(value="Authorization",required=false) String auth) {return portal.overview(portal.authenticate(auth));}
    @PostMapping("/logout") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT) public void logout(@RequestHeader(value="Authorization",required=false) String auth) {portal.logout(portal.authenticate(auth));}
    @PostMapping("/reports") public Object upload(@RequestHeader(value="Authorization",required=false) String auth,@RequestBody Upload request) {
        var identity=portal.authenticate(auth);
        if(!"TEXT_UPLOAD".equals(request.source()) && !"INTAKE".equals(request.source())) throw IntegrationService.error(org.springframework.http.HttpStatus.BAD_REQUEST,"Quelle muss Textbericht oder Aufnahmebogen sein");
        return portal.upload(identity,request.title(),request.content(),request.source());
    }
    @DeleteMapping("/reports/{id}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT) public void delete(@RequestHeader(value="Authorization",required=false) String auth,@PathVariable String id) {portal.delete(portal.authenticate(auth),id);}
    @GetMapping("/reports/{id}/summary") public Object summary(@RequestHeader(value="Authorization",required=false) String auth,@PathVariable String id) {return portal.summary(portal.authenticate(auth),id);}
    @PutMapping("/grants/{user}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT) public void grant(@RequestHeader(value="Authorization",required=false) String auth,@PathVariable long user,@RequestBody Grant grant) {portal.grant(portal.authenticate(auth),user,grant.allow());}
}

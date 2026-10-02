package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
@RestController
@RequestMapping("/api/patient-portal")
public class PortalDocumentController {
    private final PortalService portal;
    private final PortalExtractionService extraction;
    public PortalDocumentController(PortalService portal,PortalExtractionService extraction) {this.portal=portal;this.extraction=extraction;}
    public record Confirmation(String title,String text,boolean reviewed) {}
    @PostMapping(value="/pdf/extract",consumes="application/pdf")
    public Object extract(@RequestHeader(value="Authorization",required=false) String auth,HttpServletRequest request) throws IOException {
        var identity=portal.authenticate(auth);
        return extraction.extract(identity,request.getInputStream().readNBytes(PortalExtractionService.MAX_BYTES+1));
    }
    @PostMapping("/pdf/{id}/confirm")
    public Object confirm(@RequestHeader(value="Authorization",required=false) String auth,@PathVariable String id,@RequestBody Confirmation request) {
        return extraction.confirm(portal.authenticate(auth),id,request.title(),request.text(),request.reviewed());
    }
    @GetMapping("/reports/{id}/original")
    public ResponseEntity<byte[]> original(@RequestHeader(value="Authorization",required=false) String auth,@PathVariable String id) {
        byte[] bytes=extraction.original(portal.authenticate(auth),id);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore()).header("Content-Disposition","attachment; filename=original.pdf").body(bytes);
    }
}

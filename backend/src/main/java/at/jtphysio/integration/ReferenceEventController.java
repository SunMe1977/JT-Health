package at.jtphysio.integration;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.io.IOException;
@RestController
public class ReferenceEventController {
    private final ReferenceGateway gateway;
    public ReferenceEventController(ReferenceGateway gateway){this.gateway=gateway;}
    @PostMapping("/api/reference-events") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void receive(@RequestHeader(value="X-JT-Timestamp",required=false) String timestamp,@RequestHeader(value="X-JT-Signature",required=false) String signature,HttpServletRequest request)throws IOException {
        byte[] bytes=request.getInputStream().readNBytes(64001);
        if(bytes.length>64000)throw IntegrationService.error(HttpStatus.PAYLOAD_TOO_LARGE,"Ereignis zu groß");
        gateway.inbound(timestamp,signature,new String(bytes,StandardCharsets.UTF_8));
    }
}

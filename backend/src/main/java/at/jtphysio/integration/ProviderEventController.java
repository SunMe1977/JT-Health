package at.jtphysio.integration;

import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import jakarta.servlet.http.HttpServletRequest;

@RestController
public class ProviderEventController {
    private final ProviderEventService service;
    public ProviderEventController(ProviderEventService service) { this.service=service; }
    @PostMapping("/api/provider-events/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void receive(@PathVariable String id, @RequestHeader HttpHeaders headers, HttpServletRequest request) throws IOException {
        byte[] body=request.getInputStream().readNBytes(262145);
        service.receive(id,body,headers);
    }
}

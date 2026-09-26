package at.jtphysio.integration;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/integrations")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).SETTINGS_MANAGE)")
public class IntegrationAdapterController {

    private final String webhookUrl;

    public IntegrationAdapterController(@Value("${app.webhook.url:}") String webhookUrl) {
        this.webhookUrl = webhookUrl;
    }

    @GetMapping("/adapters")
    public List<AdapterEntry> adapters() {
        return List.of(
            new AdapterEntry("csv-import", "CSV-Bulk-Import Patientenstamm", "ready",
                "POST /api/patients/import/csv"),
            new AdapterEntry("webhook", "Benachrichtigung bei freigegebener Dokumentation",
                webhookUrl == null || webhookUrl.isBlank() ? "deaktiviert" : "ready",
                "POST " + (webhookUrl == null ? "" : webhookUrl)),
            new AdapterEntry("fhir", "HL7/FHIR-Export", "planned", null)
        );
    }

    public record AdapterEntry(String name, String description, String status, String endpoint) {
    }
}

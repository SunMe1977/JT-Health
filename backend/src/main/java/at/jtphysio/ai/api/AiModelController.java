package at.jtphysio.ai.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.KiloModelCatalog;

/**
 * Konfigurierte Kilo-Modelle fuer die Auswahlboxen (Admin + Patientenseite).
 * Enthaelt keine Secrets, daher fuer THERAPIST und ADMIN lesbar.
 */
@RestController
@RequestMapping("/api/ai")
public class AiModelController {

    private final AiClientFactory aiClientFactory;
    private final KiloModelCatalog kiloModelCatalog;

    public AiModelController(AiClientFactory aiClientFactory, KiloModelCatalog kiloModelCatalog) {
        this.aiClientFactory = aiClientFactory;
        this.kiloModelCatalog = kiloModelCatalog;
    }

    @GetMapping("/models")
    @PreAuthorize("hasAnyRole('ADMIN','THERAPIST')")
    public AiModels models() {
        return new AiModels(aiClientFactory.activeProviderName(),
            kiloModelCatalog.defaultModel(), kiloModelCatalog.models());
    }

    public record AiModels(String activeProvider, String defaultModel, List<String> models) {
    }
}

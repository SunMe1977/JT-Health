package at.jtphysio.ai.api;

import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.KiloModelCatalog;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.security.SecurityService;

/**
 * Konfigurierte Kilo-Modelle fuer die Auswahlboxen (Admin + Patientenseite).
 * Enthaelt keine Secrets, daher fuer THERAPIST und ADMIN lesbar.
 */
@RestController
@RequestMapping("/api/ai")
public class AiModelController {

    private final AiClientFactory aiClientFactory;
    private final KiloModelCatalog kiloModelCatalog;
    private final SecurityService securityService;
    private final ApplicationEventPublisher eventPublisher;

    public AiModelController(AiClientFactory aiClientFactory, KiloModelCatalog kiloModelCatalog,
                             SecurityService securityService,
                             ApplicationEventPublisher eventPublisher) {
        this.aiClientFactory = aiClientFactory;
        this.kiloModelCatalog = kiloModelCatalog;
        this.securityService = securityService;
        this.eventPublisher = eventPublisher;
    }

    @GetMapping("/models")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_MODEL_READ)")
    public AiModels models() {
        return new AiModels(aiClientFactory.activeProviderName(),
            kiloModelCatalog.defaultModel(), kiloModelCatalog.models());
    }

    @PutMapping("/models")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROVIDER_MANAGE)")
    public AiModels save(@RequestBody SaveRequest request) {
        String saved = kiloModelCatalog.save(request == null ? null : request.model());
        eventPublisher.publishEvent(new AuditEvent(securityService.organisationId(),
            securityService.username(), AuditActions.AI_MODEL_CHANGED, "AI_MODEL", null, null,
            saved, null, "KI-Modell-Auswahl geaendert (" + saved + ")"));
        return new AiModels(aiClientFactory.activeProviderName(), saved, kiloModelCatalog.models());
    }

    public record AiModels(String activeProvider, String defaultModel, List<String> models) {
    }

    public record SaveRequest(String model) {
    }
}

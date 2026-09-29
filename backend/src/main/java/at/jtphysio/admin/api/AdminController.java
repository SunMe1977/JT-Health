package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.application.PromptAdminService;
import at.jtphysio.admin.application.PromptEvaluationService;
import at.jtphysio.admin.application.PromptOptimizeRunService;
import at.jtphysio.admin.domain.AiProvider;
import at.jtphysio.admin.domain.AiProviderRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.Pseudonymizer;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.security.SecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).SETTINGS_READ)")
public class AdminController {

    private final PromptVersionRepository promptVersionRepository;
    private final AiProviderRepository aiProviderRepository;
    private final OrganisationRepository organisationRepository;
    private final SecurityService securityService;
    private final PromptAdminService promptAdminService;
    private final PromptEvaluationService evaluationService;
    private final PromptOptimizeRunService optimizeRunService;
    private final Pseudonymizer pseudonymizer;
    private final String dataResidencyNote;
    private final AiClientFactory aiClientFactory;
    private final boolean deepseekCreditsExhausted;
    private final String deepseekCreditsWarning;
    private final ApplicationEventPublisher eventPublisher;

    public AdminController(PromptVersionRepository promptVersionRepository,
                           AiProviderRepository aiProviderRepository,
                           OrganisationRepository organisationRepository,
                           SecurityService securityService,
                           PromptAdminService promptAdminService,
                           PromptEvaluationService evaluationService,
                           PromptOptimizeRunService optimizeRunService,
                           Pseudonymizer pseudonymizer,
                           AiClientFactory aiClientFactory,
                           @org.springframework.beans.factory.annotation.Value("${app.data-residency.note}") String dataResidencyNote,
                           @org.springframework.beans.factory.annotation.Value("${app.ai.deepseek.credits-exhausted:false}") boolean deepseekCreditsExhausted,
                             @org.springframework.beans.factory.annotation.Value("${app.ai.deepseek.credits-warning:DeepSeek-Credits aufgebraucht – bitte Kilo-Provider verwenden}") String deepseekCreditsWarning,
                            ApplicationEventPublisher eventPublisher) {
        this.promptVersionRepository = promptVersionRepository;
        this.aiProviderRepository = aiProviderRepository;
        this.organisationRepository = organisationRepository;
        this.securityService = securityService;
        this.promptAdminService = promptAdminService;
        this.evaluationService = evaluationService;
        this.optimizeRunService = optimizeRunService;
        this.pseudonymizer = pseudonymizer;
        this.aiClientFactory = aiClientFactory;
        this.dataResidencyNote = dataResidencyNote;
        this.deepseekCreditsExhausted = deepseekCreditsExhausted;
        this.deepseekCreditsWarning = deepseekCreditsWarning;
        this.eventPublisher = eventPublisher;
    }

    @GetMapping("/prompts")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_READ)")
    public List<PromptEntry> prompts() {
        return promptVersionRepository
            .findByOrganisationIdOrderByIdAsc(securityService.organisationId()).stream()
            .map(p -> new PromptEntry(p.getId(), p.getName(), p.getVersion(), p.isActive(),
                p.isImmutable(), p.getCreatedAt()))
            .toList();
    }

    /**
     * Master-Prompt-Auswahl fuer die Dokumentations-Erstellung (Selectbox auf der
     * Patientenseite). Bewusst nur Metadaten — niemals Prompt-Inhalte: Therapeuten
     * duerfen die Vorlage waehlen (DOCUMENT_GENERATE_AI), aber nicht lesen
     * (dazu braucht es AI_PROMPT_READ). Aktive Version zuerst.
     */
    @GetMapping("/prompts/options")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_GENERATE_AI)")
    public List<PromptOption> promptOptions() {
        return promptVersionRepository
            .findByOrganisationIdOrderByIdAsc(securityService.organisationId()).stream()
            .map(p -> new PromptOption(p.getId(), p.getName(), p.getVersion(), p.isActive(), p.label()))
            .sorted((a, b) -> {
                if (a.active() != b.active()) {
                    return a.active() ? -1 : 1;
                }
                int byName = a.name().compareToIgnoreCase(b.name());
                return byName != 0 ? byName : Integer.compare(a.version(), b.version());
            })
            .toList();
    }

    @GetMapping("/prompts/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_READ)")
    public PromptDetailEntry prompt(@PathVariable Long id) {
        PromptVersion version = promptVersionRepository
            .findByIdAndOrganisationId(id, securityService.organisationId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
        return new PromptDetailEntry(version.getId(), version.getName(), version.getVersion(),
            version.isActive(), version.isImmutable(), version.getContent(), version.getCreatedAt());
    }

    @PostMapping("/prompts")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_MANAGE)")
    public PromptDetailEntry createPrompt(@Valid @RequestBody CreatePromptRequest request) {
        PromptVersion saved = promptAdminService.create(securityService.organisationId(),
            securityService.username(), request.name(), request.content());
        return new PromptDetailEntry(saved.getId(), saved.getName(), saved.getVersion(), saved.isActive(),
            saved.isImmutable(), saved.getContent(), saved.getCreatedAt());
    }

    /**
     * Aktualisiert eine Prompt-Version. Wurde der Inhalt einer bereits
     * verwendeten Version geaendert, legt der Service stattdessen eine neue
     * Version an - die Antwort enthaelt dann deren ID und Versionsnummer.
     */
    @PutMapping("/prompts/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_MANAGE)")
    public PromptDetailEntry updatePrompt(@PathVariable Long id, @RequestBody UpdatePromptRequest request) {
        PromptVersion saved = promptAdminService.update(securityService.organisationId(),
            securityService.username(), id, request.name(), request.content(), request.active());
        return new PromptDetailEntry(saved.getId(), saved.getName(), saved.getVersion(), saved.isActive(),
            saved.isImmutable(), saved.getContent(), saved.getCreatedAt());
    }

    @PostMapping("/prompts/{id}/optimize")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_MANAGE)")
    public OptimizeSuggestionResponse optimizePrompt(@PathVariable Long id,
                                                     @RequestBody(required = false) OptimizeRequest request) {
        PromptEvaluationService.OptimizeSuggestion suggestion = evaluationService.optimize(
            securityService.organisationId(), securityService.username(), id,
            request == null ? null : request.model());
        return new OptimizeSuggestionResponse(suggestion.suggestion(), suggestion.model(),
            suggestion.failuresConsidered());
    }

    /**
     * Asynchrone Variante (202 + Ticket): Optimierung kann je nach Provider
     * laenger dauern als Proxys Anfragen offen halten (502-Gefahr).
     * Status per {@code GET /prompts/optimize-runs/{runId}} abfragen.
     */
    @PostMapping("/prompts/{id}/optimize-async")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_MANAGE)")
    public PromptOptimizeRunService.RunTicket optimizePromptAsync(@PathVariable Long id,
            @RequestBody(required = false) OptimizeRequest request) {
        return optimizeRunService.start(securityService.organisationId(), securityService.username(),
            id, request == null ? null : request.model());
    }

    @GetMapping("/prompts/optimize-runs/{runId}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROMPT_MANAGE)")
    public PromptOptimizeRunService.RunState optimizeRunStatus(@PathVariable String runId) {
        return optimizeRunService.status(securityService.organisationId(), runId);
    }

    @GetMapping("/providers")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_PROVIDER_MANAGE)")
    public List<ProviderEntry> providers() {
        String current = aiClientFactory.activeProviderName();
        return aiProviderRepository.findAllByOrderByName().stream()
            .map(p -> new ProviderEntry(p.getId(), p.getName(), p.getModel(), p.getBaseUrl(), p.isActive(),
                p.getName().equals(current),
                warningFor(p.getName())))
            .toList();
    }

    private String warningFor(String providerName) {
        if ("deepseek".equals(providerName) && deepseekCreditsExhausted) {
            return deepseekCreditsWarning;
        }
        return null;
    }

    @GetMapping("/organisation/ai-consent")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).CONSENT_READ)")
    public AiConsent aiConsent() {
        Organisation organisation = requireOrganisation();
        return new AiConsent(organisation.isExternalAiConsent(), pseudonymizer.mode().name(), dataResidencyNote);
    }

    @PutMapping("/organisation/ai-consent")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).CONSENT_MANAGE)")
    public AiConsent updateAiConsent(@RequestBody AiConsentRequest request) {
        Organisation organisation = requireOrganisation();
        boolean before = organisation.isExternalAiConsent();
        organisation.setExternalAiConsent(request.externalAiConsent());
        organisationRepository.save(organisation);
        eventPublisher.publishEvent(new AuditEvent(securityService.organisationId(),
            securityService.username(), AuditActions.CONSENT_UPDATED, "ORGANISATION",
            organisation.getId(), null, null, null,
            "AI-Consent geändert (" + before + " -> " + request.externalAiConsent() + ")"));
        return new AiConsent(organisation.isExternalAiConsent(), pseudonymizer.mode().name(), dataResidencyNote);
    }

    private Organisation requireOrganisation() {
        return organisationRepository.findById(securityService.organisationId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
    }

    public record PromptEntry(Long id, String name, int version, boolean active,
                              boolean immutable, java.time.LocalDateTime createdAt) {
    }

    public record PromptOption(Long id, String name, int version, boolean active, String label) {
    }

    public record PromptDetailEntry(Long id, String name, int version, boolean active, boolean immutable,
                                    String content, java.time.LocalDateTime createdAt) {
    }

    public record UpdatePromptRequest(String name, String content, Boolean active) {
    }

    public record CreatePromptRequest(
        @NotBlank(message = "Name darf nicht leer sein")
        @Size(max = 200, message = "Name zu lang")
        String name,
        @NotBlank(message = "Inhalt darf nicht leer sein")
        String content) {
    }

    public record OptimizeRequest(String model) {
    }

    public record OptimizeSuggestionResponse(String suggestion, String model, int failuresConsidered) {
    }

    public record ProviderEntry(Long id, String name, String model, String baseUrl, boolean active,
                                boolean current, String warning) {
    }

    public record AiConsent(boolean externalAiConsent, String pseudonymizationMode, String dataResidencyNote) {
    }

    public record AiConsentRequest(boolean externalAiConsent) {
    }
}

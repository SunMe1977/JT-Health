package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.AiProvider;
import at.jtphysio.admin.domain.AiProviderRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.Pseudonymizer;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserRepository;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

    private final AppUserRepository appUserRepository;
    private final PromptVersionRepository promptVersionRepository;
    private final AiProviderRepository aiProviderRepository;
    private final OrganisationRepository organisationRepository;
    private final SecurityService securityService;
    private final Pseudonymizer pseudonymizer;
    private final String dataResidencyNote;
    private final AiClientFactory aiClientFactory;
    private final boolean deepseekCreditsExhausted;
    private final String deepseekCreditsWarning;

    public AdminController(AppUserRepository appUserRepository,
                           PromptVersionRepository promptVersionRepository,
                           AiProviderRepository aiProviderRepository,
                           OrganisationRepository organisationRepository,
                           SecurityService securityService,
                           Pseudonymizer pseudonymizer,
                           AiClientFactory aiClientFactory,
                           @org.springframework.beans.factory.annotation.Value("${app.data-residency.note}") String dataResidencyNote,
                           @org.springframework.beans.factory.annotation.Value("${app.ai.deepseek.credits-exhausted:false}") boolean deepseekCreditsExhausted,
                           @org.springframework.beans.factory.annotation.Value("${app.ai.deepseek.credits-warning:DeepSeek-Credits aufgebraucht – bitte Kilo-Provider verwenden}") String deepseekCreditsWarning) {
        this.appUserRepository = appUserRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiProviderRepository = aiProviderRepository;
        this.organisationRepository = organisationRepository;
        this.securityService = securityService;
        this.pseudonymizer = pseudonymizer;
        this.aiClientFactory = aiClientFactory;
        this.dataResidencyNote = dataResidencyNote;
        this.deepseekCreditsExhausted = deepseekCreditsExhausted;
        this.deepseekCreditsWarning = deepseekCreditsWarning;
    }

    @GetMapping("/users")
    public List<UserEntry> users() {
        return appUserRepository.findByOrganisationIdOrderByUsername(securityService.organisationId())
            .stream().map(this::toUser).toList();
    }

    @GetMapping("/prompts")
    public List<PromptEntry> prompts() {
        return promptVersionRepository.findAll().stream()
            .map(p -> new PromptEntry(p.getId(), p.getName(), p.getVersion(), p.isActive(), p.getCreatedAt()))
            .toList();
    }

    @GetMapping("/providers")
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
    public AiConsent aiConsent() {
        Organisation organisation = requireOrganisation();
        return new AiConsent(organisation.isExternalAiConsent(), pseudonymizer.mode().name(), dataResidencyNote);
    }

    @PutMapping("/organisation/ai-consent")
    public AiConsent updateAiConsent(@RequestBody AiConsentRequest request) {
        Organisation organisation = requireOrganisation();
        organisation.setExternalAiConsent(request.externalAiConsent());
        organisationRepository.save(organisation);
        return new AiConsent(organisation.isExternalAiConsent(), pseudonymizer.mode().name(), dataResidencyNote);
    }

    private Organisation requireOrganisation() {
        return organisationRepository.findById(securityService.organisationId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
    }

    private UserEntry toUser(AppUser user) {
        return new UserEntry(user.getId(), user.getUsername(), user.getDisplayName(),
            user.getRole().name(), user.getOrganisation().getName());
    }

    public record UserEntry(Long id, String username, String displayName, String role, String organisation) {
    }

    public record PromptEntry(Long id, String name, int version, boolean active,
                              java.time.LocalDateTime createdAt) {
    }

    public record ProviderEntry(Long id, String name, String model, String baseUrl, boolean active,
                                boolean current, String warning) {
    }

    public record AiConsent(boolean externalAiConsent, String pseudonymizationMode, String dataResidencyNote) {
    }

    public record AiConsentRequest(boolean externalAiConsent) {
    }
}

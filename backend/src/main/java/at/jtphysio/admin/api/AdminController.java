package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.admin.domain.AiProvider;
import at.jtphysio.admin.domain.AiProviderRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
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
    private final SecurityService securityService;

    public AdminController(AppUserRepository appUserRepository,
                           PromptVersionRepository promptVersionRepository,
                           AiProviderRepository aiProviderRepository,
                           SecurityService securityService) {
        this.appUserRepository = appUserRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiProviderRepository = aiProviderRepository;
        this.securityService = securityService;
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
        return aiProviderRepository.findAllByOrderByName().stream()
            .map(p -> new ProviderEntry(p.getId(), p.getName(), p.getModel(), p.getBaseUrl(), p.isActive()))
            .toList();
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

    public record ProviderEntry(Long id, String name, String model, String baseUrl, boolean active) {
    }
}

package at.jtphysio.admin.application;

import java.util.Optional;

import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.admin.api.PromptInfo;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;

@Service
public class PromptCatalogService implements PromptCatalog {

    private final PromptVersionRepository promptVersionRepository;

    public PromptCatalogService(PromptVersionRepository promptVersionRepository) {
        this.promptVersionRepository = promptVersionRepository;
    }

    @Override
    @Cacheable(cacheNames = "prompts", key = "'active:' + #organisationId")
    public Optional<PromptInfo> findActive(Long organisationId) {
        return promptVersionRepository.findTopByOrganisationIdAndActiveTrueOrderByIdDesc(organisationId)
            .map(this::toInfo);
    }

    @Override
    @Cacheable(cacheNames = "prompts", key = "#organisationId + ':' + #id")
    public Optional<PromptInfo> findById(Long organisationId, Long id) {
        if (id == null) {
            return Optional.empty();
        }
        return promptVersionRepository.findByIdAndOrganisationId(id, organisationId).map(this::toInfo);
    }

    private PromptInfo toInfo(PromptVersion version) {
        return new PromptInfo(version.getId(), version.getContent(), version.label());
    }
}

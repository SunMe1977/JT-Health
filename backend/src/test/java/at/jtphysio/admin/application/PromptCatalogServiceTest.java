package at.jtphysio.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;

import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;

class PromptCatalogServiceTest {

    @Test
    void mapsActivePromptToPublicInfo() {
        PromptVersion version = mock(PromptVersion.class);
        when(version.getId()).thenReturn(4L);
        when(version.getContent()).thenReturn("Prompt content");
        when(version.label()).thenReturn("Documentation v2");
        PromptVersionRepository repository = mock(PromptVersionRepository.class);
        when(repository.findTopByOrganisationIdAndActiveTrueOrderByIdDesc(7L))
            .thenReturn(Optional.of(version));

        var result = new PromptCatalogService(repository).findActive(7L);

        assertThat(result).contains(new at.jtphysio.admin.api.PromptInfo(4L, "Prompt content", "Documentation v2"));
    }

    @Test
    void nullPromptIdReturnsEmptyWithoutRepositoryLookup() {
        PromptVersionRepository repository = mock(PromptVersionRepository.class);

        assertThat(new PromptCatalogService(repository).findById(7L, null)).isEmpty();
    }

    @Test
    void foreignOrganisationPromptIsInvisible() {
        PromptVersionRepository repository = mock(PromptVersionRepository.class);
        when(repository.findByIdAndOrganisationId(4L, 7L)).thenReturn(Optional.empty());

        assertThat(new PromptCatalogService(repository).findById(7L, 4L)).isEmpty();
    }
}

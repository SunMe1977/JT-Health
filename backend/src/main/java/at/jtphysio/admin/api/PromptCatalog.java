package at.jtphysio.admin.api;

import java.util.Optional;

public interface PromptCatalog {

    Optional<PromptInfo> findActive();

    Optional<PromptInfo> findById(Long id);
}

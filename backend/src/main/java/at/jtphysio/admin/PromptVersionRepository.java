package at.jtphysio.admin;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PromptVersionRepository extends JpaRepository<PromptVersion, Long> {

    Optional<PromptVersion> findTopByActiveTrueOrderByIdDesc();
}

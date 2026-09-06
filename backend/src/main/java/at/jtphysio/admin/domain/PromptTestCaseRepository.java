package at.jtphysio.admin.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PromptTestCaseRepository extends JpaRepository<PromptTestCase, Long> {

    List<PromptTestCase> findAllByOrderById();
}

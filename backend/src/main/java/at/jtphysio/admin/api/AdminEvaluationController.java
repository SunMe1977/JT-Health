package at.jtphysio.admin.api;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.admin.application.PromptEvaluationService;
import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.admin.domain.PromptTestCase;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/admin/evaluations")
@PreAuthorize("hasRole('ADMIN')")
public class AdminEvaluationController {

    private final PromptEvaluationService evaluationService;
    private final SecurityService securityService;

    public AdminEvaluationController(PromptEvaluationService evaluationService,
                                     SecurityService securityService) {
        this.evaluationService = evaluationService;
        this.securityService = securityService;
    }

    @GetMapping("/test-cases")
    public List<TestCaseEntry> testCases() {
        return evaluationService.testCases().stream().map(this::toCase).toList();
    }

    @GetMapping
    public List<EvaluationEntry> list() {
        return evaluationService.listAll().stream().map(this::toEntry).toList();
    }

    @PostMapping("/run")
    public List<EvaluationEntry> run(@RequestBody RunRequest request) {
        return evaluationService.run(securityService.organisationId(),
            request.promptVersionId(), securityService.username())
            .stream().map(this::toEntry).toList();
    }

    @PostMapping("/run-current")
    public List<CurrentRunEntry> runCurrent() {
        java.util.Map<Long, TestCaseEntry> cases = new java.util.HashMap<>();
        evaluationService.testCases().forEach(c -> cases.put(c.getId(), toCase(c)));
        return evaluationService.runCurrent(securityService.organisationId(), securityService.username())
            .stream()
            .map(evaluation -> {
                boolean pass = "PASS".equals(evaluation.getRegressionStatus());
                TestCaseEntry testCase = cases.get(evaluation.getTestCaseId());
                return new CurrentRunEntry(
                    evaluation.getTestCaseId(),
                    testCase != null ? testCase.testKey() : String.valueOf(evaluation.getTestCaseId()),
                    testCase != null ? testCase.title() : null,
                    evaluation.getExpectedOutput(),
                    evaluation.getGeneratedOutput(),
                    pass,
                    pass ? 5 : 1);
            })
            .toList();
    }

    @PutMapping("/{evaluationId}/score")
    public EvaluationEntry score(@PathVariable Long evaluationId, @RequestBody ScoreRequest request) {
        return toEntry(evaluationService.score(evaluationId, request.manualScore(),
            request.reviewer() == null ? securityService.username() : request.reviewer(),
            request.note()));
    }

    private TestCaseEntry toCase(PromptTestCase testCase) {
        return new TestCaseEntry(testCase.getId(), testCase.getTestKey(), testCase.getTitle());
    }

    private EvaluationEntry toEntry(PromptEvaluation evaluation) {
        return new EvaluationEntry(evaluation.getId(), evaluation.getPromptVersionId(),
            evaluation.getTestCaseId(), evaluation.getModel(), evaluation.getGeneratedOutput(),
            evaluation.getRegressionStatus(), evaluation.getManualScore(), evaluation.getReviewer(),
            evaluation.getNote(), evaluation.getCreatedAt());
    }

    public record RunRequest(Long promptVersionId) {
    }

    public record ScoreRequest(Integer manualScore, String reviewer, String note) {
    }

    public record TestCaseEntry(Long id, String testKey, String title) {
    }

    public record EvaluationEntry(Long id, Long promptVersionId, Long testCaseId, String model,
                                  String generatedOutput, String regressionStatus, Integer manualScore,
                                  String reviewer, String note, LocalDateTime createdAt) {
    }

    public record CurrentRunEntry(Long testCaseId, String testKey, String title, String expectedOutput,
                                  String actualOutput, boolean pass, Integer score) {
    }
}

package at.jtphysio.admin.api;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.admin.application.EvaluationRunService;
import at.jtphysio.admin.application.PromptEvaluationService;
import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.admin.domain.PromptTestCase;
import at.jtphysio.admin.domain.PromptTestCaseRepository;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/admin/evaluations")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_EVALUATION_RUN)")
public class AdminEvaluationController {

    private final PromptEvaluationService evaluationService;
    private final SecurityService securityService;
    private final PromptTestCaseRepository testCaseRepository;
    private final EvaluationRunService runService;

    public AdminEvaluationController(PromptEvaluationService evaluationService,
                                     SecurityService securityService,
                                     PromptTestCaseRepository testCaseRepository,
                                     EvaluationRunService runService) {
        this.evaluationService = evaluationService;
        this.securityService = securityService;
        this.testCaseRepository = testCaseRepository;
        this.runService = runService;
    }

    @GetMapping("/test-cases")
    public List<TestCaseEntry> testCases() {
        return evaluationService.testCases(securityService.organisationId()).stream()
            .map(this::toCase).toList();
    }

    @PutMapping("/test-cases/{testCaseId}")
    public TestCaseEntry updateTestCase(@PathVariable Long testCaseId,
                                        @RequestBody UpdateTestCaseRequest request) {
        return toCase(evaluationService.updateTestCaseExpected(securityService.organisationId(),
            testCaseId, request == null ? null : request.expectedOutput()));
    }

    @GetMapping
    public List<EvaluationEntry> list() {
        java.util.Map<Long, PromptTestCase> cases = testCaseMap();
        return evaluationService.listAll(securityService.organisationId()).stream()
            .map(e -> toEntry(e, cases.get(e.getTestCaseId()))).toList();
    }

    @PostMapping("/run")
    @Deprecated(since = "2026-09", forRemoval = false)
    public List<EvaluationEntry> run(@RequestBody RunRequest request) {
        java.util.Map<Long, PromptTestCase> cases = testCaseMap();
        return evaluationService.run(securityService.organisationId(),
            request.promptVersionId(), securityService.username(), request.model())
            .stream().map(e -> toEntry(e, cases.get(e.getTestCaseId()))).toList();
    }

    /**
     * Startet einen Regressionslauf asynchron (202 + Ticket), weil KI-Aufrufe
     * laenger dauern koennen als Proxys Anfragen offen halten (502-Gefahr).
     * Status per {@code GET /runs/{runId}} abfragen.
     */
    @PostMapping("/run-async")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public EvaluationRunService.RunTicket runAsync(@RequestBody RunRequest request) {
        return runService.start(securityService.organisationId(), securityService.username(),
            request.promptVersionId(), request.model());
    }

    @GetMapping("/runs/{runId}")
    public EvaluationRunService.RunState runStatus(@PathVariable String runId) {
        return runService.status(securityService.organisationId(), runId);
    }

    @PostMapping("/run-current")
    public List<CurrentRunEntry> runCurrent() {
        java.util.Map<Long, TestCaseEntry> cases = new java.util.HashMap<>();
        evaluationService.testCases(securityService.organisationId())
            .forEach(c -> cases.put(c.getId(), toCase(c)));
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
        // Reviewer ist immer der ausführende Benutzer (kein spoofbares Feld).
        PromptEvaluation updated = evaluationService.score(securityService.organisationId(),
            evaluationId, request.manualScore(), securityService.username(), request.note());
        PromptTestCase testCase = testCaseRepository
            .findByIdAndOrganisationId(updated.getTestCaseId(), securityService.organisationId())
            .orElse(null);
        return toEntry(updated, testCase);
    }

    @PutMapping("/{evaluationId}/accept")
    public EvaluationEntry accept(@PathVariable Long evaluationId, @RequestBody AcceptRequest request) {
        PromptEvaluation updated = evaluationService.accept(securityService.organisationId(),
            evaluationId, securityService.username(), request == null ? null : request.note());
        PromptTestCase testCase = testCaseRepository
            .findByIdAndOrganisationId(updated.getTestCaseId(), securityService.organisationId())
            .orElse(null);
        return toEntry(updated, testCase);
    }

    @PostMapping("/ad-hoc")
    public AdHocEntry adHoc(@RequestBody AdHocRequest request) {
        PromptEvaluationService.AdHocResult result = evaluationService.adHoc(
            securityService.organisationId(), request.promptVersionId(), request.inputNotes(),
            request.model());
        return new AdHocEntry(result.output(), result.model(), result.missingMarkers());
    }

    @DeleteMapping("/history")
    public HistoryCleared clearHistory() {
        long deleted = evaluationService.clearHistory(securityService.organisationId(),
            securityService.username());
        return new HistoryCleared(deleted);
    }

    private java.util.Map<Long, PromptTestCase> testCaseMap() {
        java.util.Map<Long, PromptTestCase> cases = new java.util.HashMap<>();
        testCaseRepository.findByOrganisationIdOrderById(securityService.organisationId())
            .forEach(c -> cases.put(c.getId(), c));
        return cases;
    }

    private TestCaseEntry toCase(PromptTestCase testCase) {
        return new TestCaseEntry(testCase.getId(), testCase.getTestKey(), testCase.getTitle(),
            testCase.getInputNotes(), testCase.getExpectedOutput());
    }

    private EvaluationEntry toEntry(PromptEvaluation evaluation, PromptTestCase testCase) {
        String expected = evaluation.getExpectedOutput() != null ? evaluation.getExpectedOutput()
            : (testCase != null ? testCase.getExpectedOutput() : null);
        return new EvaluationEntry(evaluation.getId(), evaluation.getPromptVersionId(),
            evaluation.getTestCaseId(),
            testCase != null ? testCase.getTestKey() : null,
            testCase != null ? testCase.getTitle() : null,
            testCase != null ? testCase.getInputNotes() : null,
            evaluation.getModel(), evaluation.getGeneratedOutput(),
            expected,
            evaluation.getRegressionStatus(),
            PromptEvaluationService.missingMarkers(expected, evaluation.getGeneratedOutput()),
            evaluation.getManualScore(), evaluation.getReviewer(),
            evaluation.getNote(), evaluation.getCreatedAt());
    }

    public record RunRequest(Long promptVersionId, String model) {
    }

    public record ScoreRequest(Integer manualScore, String reviewer, String note) {
    }

    public record AcceptRequest(String note) {
    }

    public record UpdateTestCaseRequest(String expectedOutput) {
    }

    public record AdHocRequest(Long promptVersionId, String inputNotes, String model) {
    }

    public record AdHocEntry(String output, String model, java.util.List<String> missingMarkers) {
    }

    public record HistoryCleared(long deleted) {
    }

    public record TestCaseEntry(Long id, String testKey, String title, String inputNotes,
                                String expectedOutput) {
    }

    public record EvaluationEntry(Long id, Long promptVersionId, Long testCaseId, String testKey, String title,
                                  String inputNotes, String model,
                                  String generatedOutput, String expectedOutput, String regressionStatus,
                                  java.util.List<String> missingMarkers, Integer manualScore,
                                  String reviewer, String note, LocalDateTime createdAt) {
    }

    public record CurrentRunEntry(Long testCaseId, String testKey, String title, String expectedOutput,
                                  String actualOutput, boolean pass, Integer score) {
    }
}

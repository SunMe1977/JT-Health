package at.jtphysio.admin.application;

import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.admin.domain.PromptEvaluationRepository;
import at.jtphysio.admin.domain.PromptTestCase;
import at.jtphysio.admin.domain.PromptTestCaseRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

@Service
public class PromptEvaluationService {

    private static final String[] DEFAULT_SECTIONS = {"Befund", "Behandlung", "Empfehlung"};

    private final PromptEvaluationRepository evaluationRepository;
    private final PromptTestCaseRepository testCaseRepository;
    private final PromptVersionRepository promptVersionRepository;
    private final AiClientFactory aiClientFactory;
    private final OrganisationRepository organisationRepository;

    public PromptEvaluationService(PromptEvaluationRepository evaluationRepository,
                                   PromptTestCaseRepository testCaseRepository,
                                   PromptVersionRepository promptVersionRepository,
                                   AiClientFactory aiClientFactory,
                                   OrganisationRepository organisationRepository) {
        this.evaluationRepository = evaluationRepository;
        this.testCaseRepository = testCaseRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiClientFactory = aiClientFactory;
        this.organisationRepository = organisationRepository;
    }

    @Transactional(readOnly = true)
    public List<PromptTestCase> testCases() {
        return testCaseRepository.findAllByOrderById();
    }

    /**
     * Passt die erwarteten Struktur-Marker eines Testfalls an, z. B. nach Modellwechsel
     * mit neuer (gewollter) Output-Struktur. Leerer Wert = Standard-Marker.
     * Danach bestehen folgende Regressionslaeufe mit der angepassten Struktur.
     */
    @Transactional
    public PromptTestCase updateTestCaseExpected(Long testCaseId, String expectedOutput) {
        PromptTestCase testCase = testCaseRepository.findById(testCaseId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden"));
        testCase.setExpectedOutput(expectedOutput == null || expectedOutput.isBlank() ? null : expectedOutput.trim());
        return testCaseRepository.save(testCase);
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listAll() {
        return evaluationRepository.findAllByOrderByCreatedAtDesc();
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listForVersion(Long promptVersionId) {
        return evaluationRepository.findByPromptVersionIdOrderByCreatedAtDesc(promptVersionId);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer) {
        return run(organisationId, promptVersionId, reviewer, null);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer, String model) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Prompt-Version nicht gefunden"));
        return evaluate(version, organisationId, reviewer, model);
    }

    @Transactional
    public List<PromptEvaluation> runCurrent(Long organisationId, String reviewer) {
        PromptVersion active = promptVersionRepository.findTopByActiveTrueOrderByIdDesc()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Keine aktive Prompt-Version vorhanden"));
        return evaluate(active, organisationId, reviewer, null);
    }

    private List<PromptEvaluation> evaluate(PromptVersion version, Long organisationId, String reviewer,
                                            String model) {
        DocumentAiClient client = selectClient(organisationId);
        String patientRef = "Testperson (synthetischer Evaluierungsfall)";
        List<PromptEvaluation> batch = new ArrayList<>();

        for (PromptTestCase testCase : testCaseRepository.findAllByOrderById()) {
            AiResult result;
            try {
                if (client instanceof at.jtphysio.ai.KiloAiClient kilo) {
                    result = kilo.generate(new AiRequest(
                        patientRef, testCase.getInputNotes(), version.getContent()), model);
                } else {
                    result = client.generate(new AiRequest(
                        patientRef, testCase.getInputNotes(), version.getContent()));
                }
            } catch (RuntimeException e) {
                if (e instanceof ResponseStatusException rse && rse.getStatusCode().is4xxClientError()) {
                    throw rse;
                }
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter bei Evaluierung nicht verfuegbar");
            }
            String output = result.content();
            String status = regressionStatus(testCase.getExpectedOutput(), output);
            PromptEvaluation evaluation = new PromptEvaluation(version.getId(), testCase.getId(),
                result.model(), output, status, reviewer);
            evaluation.setExpectedOutput(testCase.getExpectedOutput());
            if ("FAIL".equals(status)) {
                carryForwardAcceptance(evaluation);
            }
            batch.add(evaluationRepository.save(evaluation));
        }
        return batch;
    }

    @Transactional
    public PromptEvaluation createManual(Long promptVersionId, Long testCaseId, Integer manualScore,
                                         String reviewer, String note) {
        if (!promptVersionRepository.existsById(promptVersionId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Prompt-Version nicht gefunden");
        }
        if (!testCaseRepository.existsById(testCaseId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden");
        }
        if (manualScore == null || manualScore < 1 || manualScore > 5) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Score muss zwischen 1 und 5 liegen");
        }
        PromptEvaluation evaluation = evaluationRepository.save(
            new PromptEvaluation(promptVersionId, testCaseId, null, null, "MANUAL", reviewer));
        evaluation.setManualScore(manualScore);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    @Transactional
    public PromptEvaluation score(Long evaluationId, Integer manualScore, String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findById(evaluationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evaluation nicht gefunden"));
        evaluation.setManualScore(manualScore);
        evaluation.setReviewer(reviewer);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    /**
     * Uebernimmt eine fehlgeschlagene Regression als gueltig, z. B. nach Modellwechsel
     * mit neuer (gewollter) Output-Struktur. Reviewer + Notiz dokumentieren die Freigabe.
     */
    @Transactional
    public PromptEvaluation accept(Long evaluationId, String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findById(evaluationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evaluation nicht gefunden"));
        if (!"FAIL".equals(evaluation.getRegressionStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur fehlgeschlagene Regressionen koennen als gueltig uebernommen werden");
        }
        evaluation.setRegressionStatus("ACCEPTED");
        evaluation.setReviewer(reviewer);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    private DocumentAiClient selectClient(Long organisationId) {
        Organisation organisation = organisationRepository.findById(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
        DocumentAiClient current = aiClientFactory.current();
        boolean external = !"mock".equals(current.name());
        if (external && !organisation.isExternalAiConsent()) {
            return aiClientFactory.byName("mock");
        }
        return current;
    }

    private String regressionStatus(String expectedOutput, String actualOutput) {
        return missingMarkers(expectedOutput, actualOutput).isEmpty() ? "PASS" : "FAIL";
    }

    /**
     * Uebertraegt eine fruehere ACCEPTED-Freigabe auf den neuen Lauf, wenn sich nichts
     * geaendert hat: gleicher Testfall, gleiche Prompt-Version, gleiches Modell und
     * identischer Output. Aendert sich etwas (z. B. nach KI-/Modellwechsel), bleibt FAIL
     * und braucht neues Review per "Als gueltig uebernehmen".
     */
    private void carryForwardAcceptance(PromptEvaluation evaluation) {
        if (evaluation.getGeneratedOutput() == null) {
            return;
        }
        evaluationRepository
            .findByPromptVersionIdAndRegressionStatusOrderByCreatedAtDesc(
                evaluation.getPromptVersionId(), "ACCEPTED")
            .stream()
            .filter(prior -> prior.getTestCaseId().equals(evaluation.getTestCaseId())
                && java.util.Objects.equals(prior.getModel(), evaluation.getModel())
                && evaluation.getGeneratedOutput().equals(prior.getGeneratedOutput()))
            .findFirst()
            .ifPresent(prior -> {
                evaluation.setRegressionStatus("ACCEPTED");
                evaluation.setReviewer(prior.getReviewer());
                String priorNote = prior.getNote() == null || prior.getNote().isBlank()
                    ? "" : prior.getNote() + " | ";
                evaluation.setNote(priorNote + "Automatisch uebernommen (identischer Output wie Evaluation #"
                    + prior.getId() + ")");
            });
    }

    /**
     * Erwartete Struktur-Marker (Semikolon-separiert), die im KI-Output fehlen.
     * Leere Liste = alle Marker gefunden (PASS). Dient auch der Fehleranzeige im UI.
     */
    public static List<String> missingMarkers(String expectedOutput, String actualOutput) {
        String[] sections = expectedOutput != null && !expectedOutput.isBlank()
            ? expectedOutput.split(";")
            : DEFAULT_SECTIONS;
        List<String> missing = new ArrayList<>();
        for (String section : sections) {
            String marker = section.trim();
            if (!marker.isEmpty() && (actualOutput == null || !actualOutput.contains(marker))) {
                missing.add(marker);
            }
        }
        return missing;
    }
}

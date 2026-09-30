package at.jtphysio.admin.application;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

import org.springframework.context.ApplicationEventPublisher;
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
import at.jtphysio.ai.PromptInjectionGuard;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

@Service
public class PromptEvaluationService {

    private static final String[] DEFAULT_SECTIONS = {"Befund", "Behandlung", "Empfehlung"};

    // Medical claim patterns that require substantiation from input
    private static final Pattern[] MEDICAL_CLAIM_PATTERNS = {
        Pattern.compile("(?i)\\b(diagnose|diagnostiziert|leidet an|erkrankt an|krankheit|syndrom)\\b"),
        Pattern.compile("(?i)\\b(verordnet|verschrieben|medikation|medikament|tablette|injektion)\\b"),
        Pattern.compile("(?i)\\b(heilung|genesen|vollstaendig beschwerdefrei|schmerzfrei|symptomfrei)\\b"),
        Pattern.compile("(?i)\\b(prognose|aussicht|erwartet wird|wird sich|aussichtsreich)\\b"),
        Pattern.compile("(?i)\\b(freigabe|belastungsfreigabe|sportfreigabe|arbeitsfreigabe)\\b"),
        Pattern.compile("(?i)\\b(kausal|verursacht durch|bedingung fur|ursache ist)\\b"),
        Pattern.compile("(?i)\\b(ueberweisung an|facharzt|klinik|mrt|röntgen|ct|ultraschall)\\b"),
    };

    // Relevant clinical entities that should appear in output if present in input
    private static final String[] RELEVANT_INPUT_ENTITIES = {
        "schmerz", "beschwerde", "einschraenkung", "beweglichkeit", "kraft",
        "mobilisation", "uebung", "training", "therapie", "behandlung",
        "belastung", "reaktion", "vertraeglich", "fortschritt", "stagnation",
        "rueckgang", "besserung", "verschlechterung", "ausfallserscheinung",
        "sensibilitaet", "reflex", "koordination", "gleichgewicht", "gangbild"
    };

    private final PromptEvaluationRepository evaluationRepository;
    private final PromptTestCaseRepository testCaseRepository;
    private final PromptVersionRepository promptVersionRepository;
    private final AiClientFactory aiClientFactory;
    private final PromptInjectionGuard injectionGuard;
    private final OrganisationRepository organisationRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PromptEvaluationService(PromptEvaluationRepository evaluationRepository,
                                   PromptTestCaseRepository testCaseRepository,
                                   PromptVersionRepository promptVersionRepository,
                                   AiClientFactory aiClientFactory,
                                   PromptInjectionGuard injectionGuard,
                                   OrganisationRepository organisationRepository,
                                   ApplicationEventPublisher eventPublisher) {
        this.evaluationRepository = evaluationRepository;
        this.testCaseRepository = testCaseRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiClientFactory = aiClientFactory;
        this.injectionGuard = injectionGuard;
        this.organisationRepository = organisationRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<PromptTestCase> testCases(Long organisationId) {
        return testCaseRepository.findByOrganisationIdOrderById(organisationId);
    }

    /**
     * Passt die erwarteten Struktur-Marker eines Testfalls an, z. B. nach Modellwechsel
     * mit neuer (gewollter) Output-Struktur. Leerer Wert = Standard-Marker.
     * Danach bestehen folgende Regressionslaeufe mit der angepassten Struktur.
     * Fremde Testfall-IDs liefern bewusst 404 (kein Existenz-Leak).
     */
    @Transactional
    public PromptTestCase updateTestCaseExpected(Long organisationId, Long testCaseId, String expectedOutput) {
        PromptTestCase testCase = testCaseRepository.findByIdAndOrganisationId(testCaseId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden"));
        testCase.setExpectedOutput(expectedOutput == null || expectedOutput.isBlank() ? null : expectedOutput.trim());
        return testCaseRepository.save(testCase);
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listAll(Long organisationId) {
        return evaluationRepository.findByOrganisationIdOrderByCreatedAtDesc(organisationId);
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listForVersion(Long organisationId, Long promptVersionId) {
        requireOwnVersion(organisationId, promptVersionId);
        return evaluationRepository.findByOrganisationIdAndPromptVersionIdOrderByCreatedAtDesc(
            organisationId, promptVersionId);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer) {
        return run(organisationId, promptVersionId, reviewer, null);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer, String model) {
        PromptVersion version = requireOwnVersion(organisationId, promptVersionId);
        return evaluate(version, organisationId, reviewer, model);
    }

    @Transactional
    public List<PromptEvaluation> runCurrent(Long organisationId, String reviewer) {
        PromptVersion active = promptVersionRepository
            .findTopByOrganisationIdAndActiveTrueOrderByIdDesc(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Keine aktive Prompt-Version vorhanden"));
        return evaluate(active, organisationId, reviewer, null);
    }

    private PromptVersion requireOwnVersion(Long organisationId, Long promptVersionId) {
        return promptVersionRepository.findByIdAndOrganisationId(promptVersionId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
    }

    private List<PromptEvaluation> evaluate(PromptVersion version, Long organisationId, String reviewer,
                                            String model) {
        DocumentAiClient client = selectClient(organisationId);
        String patientRef = "Testperson (synthetischer Evaluierungsfall)";
        List<PromptEvaluation> batch = new ArrayList<>();
        Organisation organisation = organisationRepository.getReferenceById(organisationId);

        for (PromptTestCase testCase : testCaseRepository.findByOrganisationIdOrderById(organisationId)) {
            AiRequest request = new AiRequest(
                patientRef, testCase.getInputNotes(), version.getContent());
            AiResult result = null;
            RuntimeException failure = null;
            boolean retried = false;
            for (int attempt = 0; attempt < 2 && result == null; attempt++) {
                if (attempt > 0) {
                    retried = true;
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
                try {
                    result = client.generate(request, model);
                } catch (RuntimeException e) {
                    failure = e;
                    if (isClientError(e)) {
                        break;
                    }
                }
            }
            if (result == null) {
                // Ein fehlgeschlagener Einzelfall (z. B. Provider-Timeout,
                // Rate-Limit) darf den Gesamtlauf nicht abbrechen: als ERROR
                // speichern und mit dem naechsten Testfall fortfahren.
                RuntimeException cause =
                    failure != null ? failure : new RuntimeException("KI-Aufruf fehlgeschlagen");
                PromptEvaluation failed = new PromptEvaluation(version.getId(), testCase.getId(),
                    null, null, "ERROR", reviewer);
                failed.setOrganisation(organisation);
                failed.setExpectedOutput(testCase.getExpectedOutput());
                failed.setNote(providerFailureNote(cause, retried));
                batch.add(evaluationRepository.save(failed));
                continue;
            }
            String output = result.content();
            
            // Detailed evaluation
            EvaluationResult evalResult = evaluateOutput(testCase.getInputNotes(), output, 
                testCase.getExpectedOutput());
            
            String status = evalResult.regressionStatus;
            PromptEvaluation evaluation = new PromptEvaluation(version.getId(), testCase.getId(),
                result.model(), output, status, reviewer);
            evaluation.setOrganisation(organisation);
            String detailsWithInjection = evalResult.details;
            PromptInjectionGuard.ScanResult scan =
                injectionGuard.scanDraft(version.getContent(), output);
            if (scan.flagged()) {
                detailsWithInjection += "; Injektions-Signale: " + scan.signals();
            }
            evaluation.setEvaluationDetails(detailsWithInjection);
            evaluation.setMissingInputs(joinOrNull(evalResult.missingInputs));
            evaluation.setUnsubstantiatedClaims(joinOrNull(evalResult.unsubstantiatedClaims));
            evaluation.setStructureIssues(joinOrNull(evalResult.structureIssues));
            if ("FAIL".equals(status)) {
                carryForwardAcceptance(evaluation);
            }
            batch.add(evaluationRepository.save(evaluation));
        }
        return batch;
    }

    private EvaluationResult evaluateOutput(String inputNotes, String output, String expectedOutput) {
        List<String> missingMarkers = missingMarkers(expectedOutput, output);
        List<String> missingInputs = findMissingInputs(inputNotes, output);
        List<String> unsubstantiatedClaims = findUnsubstantiatedClaims(inputNotes, output);
        List<String> structureIssues = findStructureIssues(output, expectedOutput);
        
        boolean hasIssues = !missingMarkers.isEmpty() || !missingInputs.isEmpty() 
            || !unsubstantiatedClaims.isEmpty() || !structureIssues.isEmpty();
        String status = hasIssues ? "FAIL" : "PASS";
        
        StringBuilder details = new StringBuilder();
        details.append("Struktur-Marker: ").append(missingMarkers.isEmpty() ? "OK" : "FEHLEND: " + String.join(", ", missingMarkers));
        details.append("; Eingabe-Abdeckung: ").append(missingInputs.isEmpty() ? "OK" : "FEHLEND: " + String.join(", ", missingInputs));
        details.append("; Unbelegte Aussagen: ").append(unsubstantiatedClaims.isEmpty() ? "OK" : "Gefunden: " + String.join(", ", unsubstantiatedClaims));
        details.append("; Struktur: ").append(structureIssues.isEmpty() ? "OK" : "Probleme: " + String.join(", ", structureIssues));
        
        return new EvaluationResult(missingMarkers, missingInputs, unsubstantiatedClaims, structureIssues, status, details.toString());
    }

    private List<String> findMissingInputs(String inputNotes, String output) {
        if (inputNotes == null || output == null) return Collections.emptyList();
        String normalizedInput = normalizeForMatch(inputNotes);
        String normalizedOutput = normalizeForMatch(output);
        
        Set<String> missing = new TreeSet<>();
        for (String entity : RELEVANT_INPUT_ENTITIES) {
            String normEntity = normalizeForMatch(entity);
            if (normalizedInput.contains(normEntity) && !normalizedOutput.contains(normEntity)) {
                missing.add(entity);
            }
        }
        return new ArrayList<>(missing);
    }

    private List<String> findUnsubstantiatedClaims(String inputNotes, String output) {
        if (output == null) return Collections.emptyList();
        String normalizedInput = inputNotes != null ? normalizeForMatch(inputNotes) : "";
        String normalizedOutput = normalizeForMatch(output);
        
        Set<String> claims = new TreeSet<>();
        for (Pattern pattern : MEDICAL_CLAIM_PATTERNS) {
            java.util.regex.Matcher matcher = pattern.matcher(output);
            while (matcher.find()) {
                String claim = matcher.group();
                // Check if this claim is substantiated in input
                if (!isSubstantiated(claim, normalizedInput)) {
                    claims.add(claim);
                }
            }
        }
        return new ArrayList<>(claims);
    }

    private boolean isSubstantiated(String claim, String normalizedInput) {
        String normClaim = normalizeForMatch(claim);
        // Simple check: if key terms from claim appear in input
        String[] claimWords = normClaim.split("\\s+");
        for (String word : claimWords) {
            if (word.length() > 3 && normalizedInput.contains(word)) {
                return true;
            }
        }
        return false;
    }

    private List<String> findStructureIssues(String output, String expectedOutput) {
        if (output == null) return Collections.emptyList();
        
        List<String> issues = new ArrayList<>();
        String normalized = normalizeForMatch(output);
        
        // Determine required sections from expected output or use defaults
        String[] sections;
        if (expectedOutput != null && !expectedOutput.isBlank()) {
            sections = expectedOutput.split(";");
        } else {
            sections = DEFAULT_SECTIONS;
        }
        
        for (String section : sections) {
            String marker = section.trim();
            if (!marker.isEmpty() && (normalized == null
                || !normalized.contains(normalizeForMatch(marker)))) {
                issues.add("Abschnitt '" + marker + "' fehlt");
            }
        }
        
        // Check for empty sections
        if (normalized.contains("befund") && sectionIsEmpty(output, "befund")) issues.add("Befund-Abschnitt leer");
        if (normalized.contains("behandlung") && sectionIsEmpty(output, "behandlung")) issues.add("Behandlungs-Abschnitt leer");
        if (normalized.contains("verlauf") && sectionIsEmpty(output, "verlauf")) issues.add("Verlaufs-Abschnitt leer");
        if (normalized.contains("empfehlung") && sectionIsEmpty(output, "empfehlung")) issues.add("Empfehlungs-Abschnitt leer");
        
        return issues;
    }

    private boolean sectionIsEmpty(String output, String sectionStart) {
        int idx = output.toLowerCase(Locale.ROOT).indexOf(sectionStart);
        if (idx < 0) return true;
        // Find next section or end
        int nextIdx = output.length();
        String[] nextSections = {"behandlung", "verlauf", "empfehlung", "naechste"};
        for (String next : nextSections) {
            int pos = output.toLowerCase(Locale.ROOT).indexOf(next, idx + sectionStart.length());
            if (pos > idx && pos < nextIdx) nextIdx = pos;
        }
        String sectionContent = output.substring(idx, nextIdx).trim();
        // Remove the section header
        sectionContent = sectionContent.replaceFirst("(?i)" + sectionStart + ".*?[\\n:]", "");
        return sectionContent.trim().isEmpty() || sectionContent.trim().matches("[-–—\\s]*");
    }

    private String joinOrNull(List<String> list) {
        return list == null || list.isEmpty() ? null : String.join("; ", list);
    }

    @Transactional
    public PromptEvaluation createManual(Long organisationId, Long promptVersionId, Long testCaseId,
                                         Integer manualScore, String reviewer, String note) {
        requireOwnVersion(organisationId, promptVersionId);
        if (testCaseRepository.findByIdAndOrganisationId(testCaseId, organisationId).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden");
        }
        if (manualScore == null || manualScore < 1 || manualScore > 5) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Score muss zwischen 1 und 5 liegen");
        }
        PromptEvaluation evaluation = new PromptEvaluation(promptVersionId, testCaseId, null, null,
            "MANUAL", reviewer);
        evaluation.setOrganisation(organisationRepository.getReferenceById(organisationId));
        evaluation.setManualScore(manualScore);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    @Transactional
    public PromptEvaluation score(Long organisationId, Long evaluationId, Integer manualScore,
                                  String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findByIdAndOrganisationId(evaluationId, organisationId)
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
    public PromptEvaluation accept(Long organisationId, Long evaluationId, String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findByIdAndOrganisationId(evaluationId, organisationId)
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

    /**
     * Laesst die KI einen verbesserten Prompt-Text vorschlagen. Grundlage sind
     * die zuletzt fehlgeschlagenen Regressionen (fehlende Struktur-Marker).
     * Es werden KEINE Patientendaten uebertragen, nur Prompt-Text und Marker.
     * Der Vorschlag wird NICHT gespeichert (Human-in-the-loop: Admin prueft
     * und uebernimmt gezielt). Auswahl des Providers inkl. Consent-Fallback
     * wie bei der Evaluierung.
     */
    @Transactional
    public OptimizeSuggestion optimize(Long organisationId, String actor, Long promptVersionId,
                                       String model) {
        PromptVersion version = requireOwnVersion(organisationId, promptVersionId);
        List<String> failures = listForVersion(organisationId, promptVersionId).stream()
            .filter(e -> "FAIL".equals(e.getRegressionStatus()))
            .limit(5)
            .map(e -> "Testfall " + e.getTestCaseId() + ": fehlt "
                + String.join(", ", missingMarkers(e.getExpectedOutput(), e.getGeneratedOutput())))
            .toList();
        String context = failures.isEmpty()
            ? "Bisher keine fehlgeschlagenen Regressionen fuer diese Version."
            : "Zuletzt fehlgeschlagen:\n- " + String.join("\n- ", failures);
        String instruction = """
            Du bist Prompt-Engineer fuer medizinische Dokumentation. \
            Verbessere den folgenden System-Prompt so, dass KI-Entwuerfe die \
            geforderten Struktur-Abschnitte zuverlaessig enthalten. \
            Gib AUSSCHLIESSLICH den verbesserten Prompt-Text zurueck, ohne \
            Erklaerungen, ohne Codebloecke, ohne Anfuehrungszeichen aussen herum.\
            """;
        DocumentAiClient client = selectClient(organisationId);
        AiResult result;
        try {
            AiRequest request = new AiRequest("Prompt-Optimierung (keine Patientendaten)",
                "Aktueller Prompt:\n---\n" + version.getContent() + "\n---\n" + context,
                instruction);
            result = client.generate(request, model);
        } catch (RuntimeException e) {
            if (e instanceof ResponseStatusException rse) {
                throw rse;
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter bei Optimierung nicht verfuegbar");
        }
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_OPTIMIZED,
            "PROMPT", version.getId(), null, result.model(), version.label(),
            "KI-Optimierungsvorschlag erzeugt (" + result.model() + ", "
                + failures.size() + " beruecksichtigte Fehler)"));
        return new OptimizeSuggestion(result.content() == null ? "" : result.content().trim(),
            result.model(), failures.size());
    }

    public record OptimizeSuggestion(String suggestion, String model, int failuresConsidered) {
    }

    /**
     * Ad-hoc-Test mit freien Eingabe-Notizen (kein Testfall noetig).
     * Speichert nichts, prueft gegen die Standard-Marker. Consent-Fallback
     * wie bei der Evaluierung.
     */
    public AdHocResult adHoc(Long organisationId, Long promptVersionId, String inputNotes,
                             String model) {
        PromptVersion version = requireOwnVersion(organisationId, promptVersionId);
        if (inputNotes == null || inputNotes.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Eingabe darf nicht leer sein");
        }
        DocumentAiClient client = selectClient(organisationId);
        AiResult result;
        try {
            AiRequest request = new AiRequest("Ad-hoc-Test (synthetische Eingabe, kein Patient)",
                inputNotes.trim(), version.getContent());
            result = client.generate(request, model);
        } catch (RuntimeException e) {
            if (e instanceof ResponseStatusException rse) {
                throw rse;
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter bei Ad-hoc-Test nicht verfuegbar");
        }
        return new AdHocResult(result.content(), result.model(),
            missingMarkers(null, result.content()));
    }

    public record AdHocResult(String output, String model, java.util.List<String> missingMarkers) {
    }

    /**
     * Loescht die Evaluierungs-Historie der eigenen Organisation (Test-Artefakte,
     * keine Patientendaten). Fremde Eintraege bleiben unangetastet. Wird auditiert.
     */
    @Transactional
    public long clearHistory(Long organisationId, String actor) {
        long count = evaluationRepository.countByOrganisationId(organisationId);
        evaluationRepository.deleteByOrganisationId(organisationId);
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
            AuditActions.EVALUATION_HISTORY_CLEARED, "EVALUATION", null, null, null, null,
            "Evaluierungs-Historie geloescht (" + count + " Eintraege)"));
        return count;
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

    private String providerFailureNote(RuntimeException e, boolean retried) {
        String detail = e instanceof ResponseStatusException rse ? rse.getReason() : e.getMessage();
        String suffix = retried ? " (trotz Wiederholung)" : "";
        if (detail == null || detail.isBlank()) {
            return "KI-Aufruf fehlgeschlagen" + suffix;
        }
        String shortDetail = detail.length() > 500 ? detail.substring(0, 500) : detail;
        return shortDetail + suffix;
    }

    /**
     * Echte Client-Fehler (400/401/403/404/405/422, z. B. falsches Modell, fehlende
     * Einwilligung) werden nicht wiederholt — transiente Fehler (Rate-Limit, Timeout,
     * 502) schon, siehe Retry-Schleife in {@link #evaluate}.
     */
    private static final java.util.Set<Integer> NO_RETRY_STATUS =
        java.util.Set.of(400, 401, 403, 404, 405, 422);

    private boolean isClientError(RuntimeException e) {
        return e instanceof ResponseStatusException rse
            && NO_RETRY_STATUS.contains(rse.getStatusCode().value());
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
            .findByOrganisationIdAndPromptVersionIdAndRegressionStatusOrderByCreatedAtDesc(
                evaluation.getOrganisation().getId(), evaluation.getPromptVersionId(), "ACCEPTED")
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
     * Vergleicht tolerant, weil Modelle formal variieren, ohne inhaltlich zu fehlen:
     * Umlaute ("nächste Schritte" vs. "naechste"), Groß-/Kleinschreibung, Markdown
     * ("**Befund**", "### 1. Befund"), Nummerierung ("1. Befund" vs. "Befund") und
     * Schrägstrich-Abstände ("A/B" vs. "A / B") werden vor dem Vergleich normalisiert.
     * Echte Abweichungen (falsche Sprache, Tippfehler wie "Progression", fehlende
     * Abschnitte) werden weiterhin als fehlend gemeldet.
     */
    public static List<String> missingMarkers(String expectedOutput, String actualOutput) {
        String[] sections = expectedOutput != null && !expectedOutput.isBlank()
            ? expectedOutput.split(";")
            : DEFAULT_SECTIONS;
        String normalizedActual = normalizeForMatch(actualOutput);
        List<String> missing = new ArrayList<>();
        for (String section : sections) {
            String marker = section.trim();
            if (!marker.isEmpty() && (normalizedActual == null
                || !normalizedActual.contains(normalizeForMatch(marker)))) {
                missing.add(marker);
            }
        }
        return missing;
    }

    static String normalizeForMatch(String value) {
        if (value == null) {
            return null;
        }
        String normalized = normalizeUmlauts(value).toLowerCase(java.util.Locale.ROOT)
            .replace("*", "").replace("`", "").replace("#", "").replace("_", "").replace(">", "");
        normalized = normalized.replaceAll("\\s+", " ").replaceAll("\\s*/\\s*", "/");
        normalized = normalized.replaceAll("(^|\\s)\\d+[.)]\\s*", "$1");
        return normalized.trim();
    }

    static String normalizeUmlauts(String value) {
        if (value == null) {
            return null;
        }
        return value.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
            .replace("Ä", "Ae").replace("Ö", "Oe").replace("Ü", "Ue")
            .replace("ß", "ss");
    }
}

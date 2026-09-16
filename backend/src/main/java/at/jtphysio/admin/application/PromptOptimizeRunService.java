package at.jtphysio.admin.application;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.application.PromptEvaluationService.OptimizeSuggestion;
import jakarta.annotation.PreDestroy;

/**
 * KI-Optimierungsvorschlaege laufen im Hintergrund: je nach Provider dauern
 * sie laenger als Reverse-Proxys Anfragen offen halten (typ. 100 s -> 502).
 * Der Controller antwortet sofort mit 202 + Ticket, das Frontend fragt ab.
 * Tickets leben nur im Speicher (Admin-Werkzeug, kein Neustart-Schutz).
 */
@Service
public class PromptOptimizeRunService {

    private static final Logger log = LoggerFactory.getLogger(PromptOptimizeRunService.class);

    private final PromptEvaluationService evaluationService;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "prompt-optimize-run");
        thread.setDaemon(true);
        return thread;
    });
    private final Map<String, RunState> runs = new ConcurrentHashMap<>();

    public PromptOptimizeRunService(PromptEvaluationService evaluationService) {
        this.evaluationService = evaluationService;
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    public RunTicket start(Long organisationId, String actor, Long promptVersionId, String model) {
        String runId = UUID.randomUUID().toString();
        runs.put(runId, new RunState(runId, organisationId, "RUNNING", null, null, 0, null));
        executor.submit(() -> execute(runId, organisationId, actor, promptVersionId, model));
        return new RunTicket(runId, "RUNNING");
    }

    public RunState status(Long organisationId, String runId) {
        RunState state = runs.get(runId);
        if (state == null || !state.organisationId().equals(organisationId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Optimierungslauf nicht gefunden");
        }
        return state;
    }

    private void execute(String runId, Long organisationId, String actor, Long promptVersionId,
                         String model) {
        try {
            OptimizeSuggestion suggestion =
                evaluationService.optimize(organisationId, actor, promptVersionId, model);
            runs.put(runId, new RunState(runId, organisationId, "DONE", suggestion.suggestion(),
                suggestion.model(), suggestion.failuresConsidered(), null));
        } catch (RuntimeException e) {
            log.warn("Optimierungslauf {} fehlgeschlagen: {}", runId, e.getMessage());
            runs.put(runId, new RunState(runId, organisationId, "FAILED", null, null, 0,
                e instanceof ResponseStatusException rse
                    ? rse.getReason() : "Optimierung fehlgeschlagen"));
        }
    }

    public record RunTicket(String runId, String status) {
    }

    public record RunState(String runId, Long organisationId, String status, String suggestion,
                           String model, int failuresConsidered, String error) {
    }
}

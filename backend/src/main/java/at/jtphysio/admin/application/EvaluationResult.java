package at.jtphysio.admin.application;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

public class EvaluationResult {
    public final List<String> missingMarkers;
    public final List<String> missingInputs;
    public final List<String> unsubstantiatedClaims;
    public final List<String> structureIssues;
    public final String regressionStatus; // "PASS", "FAIL", "ACCEPTED", "ERROR", "MANUAL"
    public final String details;

    public EvaluationResult(List<String> missingMarkers, List<String> missingInputs,
                            List<String> unsubstantiatedClaims, List<String> structureIssues,
                            String regressionStatus, String details) {
        this.missingMarkers = missingMarkers != null ? Collections.unmodifiableList(missingMarkers) : Collections.emptyList();
        this.missingInputs = missingInputs != null ? Collections.unmodifiableList(missingInputs) : Collections.emptyList();
        this.unsubstantiatedClaims = unsubstantiatedClaims != null ? Collections.unmodifiableList(unsubstantiatedClaims) : Collections.emptyList();
        this.structureIssues = structureIssues != null ? Collections.unmodifiableList(structureIssues) : Collections.emptyList();
        this.regressionStatus = regressionStatus;
        this.details = details;
    }

    public boolean hasAnyIssue() {
        return !missingMarkers.isEmpty() || !missingInputs.isEmpty() ||
               !unsubstantiatedClaims.isEmpty() || !structureIssues.isEmpty();
    }
}
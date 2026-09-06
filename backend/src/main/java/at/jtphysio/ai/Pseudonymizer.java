package at.jtphysio.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class Pseudonymizer {

    public static final String ANONYMOUS_PATIENT = "anonymisierte Person";

    public enum Mode {
        ANONYMIZE,
        IDENTIFIABLE
    }

    private final Mode mode;

    public Pseudonymizer(@Value("${app.ai.pseudonymization.mode}") Mode mode) {
        this.mode = mode;
    }

    public String patientReference(String realName, boolean externalAiConsent) {
        if (mode == Mode.ANONYMIZE) {
            return ANONYMOUS_PATIENT;
        }
        if (externalAiConsent) {
            return realName;
        }
        return ANONYMOUS_PATIENT;
    }

    public Mode mode() {
        return mode;
    }
}

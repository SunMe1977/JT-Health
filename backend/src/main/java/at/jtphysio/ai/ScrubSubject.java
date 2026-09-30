package at.jtphysio.ai;

/**
 * Identifizierende Angaben einer Person fuer die Freitextbereinigung
 * ({@link Pseudonymizer}). Neutraler Datentraeger ohne Abhaengigkeit zum
 * Patienten-Modul (kein Modulzyklus). Null-Felder werden ignoriert.
 */
public record ScrubSubject(String firstName, String lastName, String street, String zipCode,
                           String city, String phone, String email,
                           String emergencyContactName, String emergencyContactPhone) {

    public static ScrubSubject namesOnly(String firstName, String lastName) {
        return new ScrubSubject(firstName, lastName, null, null, null, null, null, null, null);
    }
}

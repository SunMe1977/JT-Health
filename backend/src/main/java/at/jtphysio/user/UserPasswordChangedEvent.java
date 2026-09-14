package at.jtphysio.user;

/**
 * Signalisiert, dass sich das Passwort eines Benutzers geaendert hat
 * (eigene Aenderung oder Admin-Reset). Security beendet daraufhin
 * alle Refresh-Sitzungen des Benutzers.
 */
public record UserPasswordChangedEvent(Long userId) {
}

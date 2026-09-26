package at.jtphysio.user;

import java.util.Arrays;
import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Zentraler Permission-Katalog: Single Source of Truth für Anzeige
 * (Kategorie, Label, Beschreibung) und Sensibilität (dangerous).
 *
 * <p>Die UI ({@code /api/admin/permissions/catalog}) rendert ausschließlich aus
 * diesem Katalog — keine doppelte Permission-Logik im Frontend. Die
 * sicherheitsrelevante Auswertung bleibt bei
 * {@link at.jtphysio.security.PermissionService} + {@link RolePermissions}.
 */
public final class PermissionCatalog {

    public enum Category {
        PATIENTS("Patients"),
        DOCUMENTATION("Documentation"),
        NOTES("Notes"),
        APPOINTMENTS("Appointments"),
        COMMUNICATION("Communication"),
        AI("AI"),
        USERS("Users"),
        AUDIT("Audit"),
        CONSENT("Consent"),
        SETTINGS("Settings");

        private final String displayName;

        Category(String displayName) {
            this.displayName = displayName;
        }

        public String displayName() {
            return displayName;
        }
    }

    public record PermissionMeta(AppPermission key, Category category, String label,
                                 String description, boolean dangerous) {
    }

    /**
     * Besonders sensible Rechte: UI zeigt Bestätigungsdialog, Backend verlangt
     * für deren Vergabe/Entzug zusätzlich {@code USER_ROLE_ASSIGN}.
     */
    public static final Set<AppPermission> DANGEROUS = Collections.unmodifiableSet(EnumSet.of(
        AppPermission.USER_ROLE_ASSIGN,
        AppPermission.USER_DISABLE,
        AppPermission.AUDIT_READ,
        AppPermission.AI_PROVIDER_MANAGE,
        AppPermission.AI_PROMPT_MANAGE,
        AppPermission.SETTINGS_MANAGE));

    private static final Map<AppPermission, PermissionMeta> METAS;

    static {
        Map<AppPermission, PermissionMeta> m = new EnumMap<>(AppPermission.class);
        // Patients
        meta(m, AppPermission.PATIENT_READ, Category.PATIENTS, "Patient lesen",
            "Patientenliste und -details einsehen.");
        meta(m, AppPermission.PATIENT_CREATE, Category.PATIENTS, "Patient erstellen",
            "Neue Patienten anlegen (auch CSV-Import mit PATIENT_ARCHIVE).");
        meta(m, AppPermission.PATIENT_UPDATE, Category.PATIENTS, "Patient bearbeiten",
            "Kontakt- und Stammdaten ändern.");
        meta(m, AppPermission.PATIENT_ARCHIVE, Category.PATIENTS, "Patient archivieren",
            "Patientendaten löschen/archivieren und CSV importieren.");
        // Documentation
        meta(m, AppPermission.DOCUMENT_READ, Category.DOCUMENTATION, "Dokumentation lesen",
            "Dokumentationsverlauf einsehen.");
        meta(m, AppPermission.DOCUMENT_GENERATE_AI, Category.DOCUMENTATION, "AI-Dokumentation generieren",
            "KI-Entwürfe aus Behandlungsnotizen erstellen.");
        meta(m, AppPermission.AI_DOCUMENT_GENERATE, Category.DOCUMENTATION, "AI-Dokumentation generieren (Alias)",
            "Alias für DOCUMENT_GENERATE_AI (Kompatibilität).");
        meta(m, AppPermission.DOCUMENT_APPROVE, Category.DOCUMENTATION, "Dokumentation freigeben",
            "Eigene DRAFTs freigeben (ADMIN: alle). Zusätzlich Owner-Prüfung.");
        meta(m, AppPermission.DOCUMENT_REJECT, Category.DOCUMENTATION, "Dokumentation ablehnen",
            "Eigene DRAFTs ablehnen (ADMIN: alle). Zusätzlich Owner-Prüfung.");
        meta(m, AppPermission.DOCUMENT_UPDATE, Category.DOCUMENTATION, "Dokumentation bearbeiten",
            "Reserviert: derzeit kein Endpunkt.");
        meta(m, AppPermission.DOCUMENT_DELETE, Category.DOCUMENTATION, "Dokumentation löschen",
            "Reserviert: derzeit kein Endpunkt.");
        // Notes
        meta(m, AppPermission.NOTE_READ, Category.NOTES, "Notizen lesen",
            "Behandlungsnotizen einsehen.");
        meta(m, AppPermission.NOTE_CREATE, Category.NOTES, "Notiz erstellen",
            "Neue Behandlungsnotizen anlegen.");
        meta(m, AppPermission.NOTE_UPDATE, Category.NOTES, "Notiz bearbeiten",
            "Reserviert: derzeit kein Endpunkt.");
        meta(m, AppPermission.NOTE_DELETE, Category.NOTES, "Notiz löschen",
            "Reserviert: derzeit kein Endpunkt.");
        // Appointments
        meta(m, AppPermission.APPOINTMENT_READ, Category.APPOINTMENTS, "Termine anzeigen",
            "Termine und Dashboard-Termine einsehen.");
        meta(m, AppPermission.APPOINTMENT_CREATE, Category.APPOINTMENTS, "Termin anlegen",
            "Neue Termine erstellen.");
        meta(m, AppPermission.APPOINTMENT_UPDATE, Category.APPOINTMENTS, "Termin bearbeiten",
            "Reserviert: derzeit kein Endpunkt.");
        meta(m, AppPermission.APPOINTMENT_DELETE, Category.APPOINTMENTS, "Termin löschen",
            "Reserviert: derzeit kein Endpunkt.");
        // Communication
        meta(m, AppPermission.COMMUNICATION_READ, Category.COMMUNICATION, "Kommunikation lesen",
            "Patienteninformationen einsehen.");
        meta(m, AppPermission.COMMUNICATION_CREATE, Category.COMMUNICATION, "Kommunikation erstellen",
            "Entwürfe erzeugen und freigeben.");
        meta(m, AppPermission.COMMUNICATION_SEND, Category.COMMUNICATION, "Kommunikation versenden",
            "Freigegebene Informationen versenden (Demo).");
        // AI
        meta(m, AppPermission.AI_MODEL_READ, Category.AI, "AI-Modelle anzeigen",
            "Verfügbare KI-Modelle für Auswahlboxen lesen.");
        meta(m, AppPermission.AI_PROVIDER_MANAGE, Category.AI, "AI Provider verwalten",
            "KI-Modellauswahl und Provider-Konfiguration ändern.");
        meta(m, AppPermission.AI_PROMPT_READ, Category.AI, "Prompts anzeigen",
            "Prompt-Versionen einsehen.");
        meta(m, AppPermission.AI_PROMPT_MANAGE, Category.AI, "Prompts verwalten",
            "Prompts erstellen, ändern und optimieren.");
        meta(m, AppPermission.AI_EVALUATION_RUN, Category.AI, "Evaluationen ausführen",
            "Regression-Tests und Ad-hoc-Evaluationen starten.");
        // Users
        meta(m, AppPermission.USER_READ, Category.USERS, "Benutzer anzeigen",
            "Benutzerverwaltung einsehen.");
        meta(m, AppPermission.USER_CREATE, Category.USERS, "Benutzer erstellen",
            "Neue Benutzer anlegen.");
        meta(m, AppPermission.USER_UPDATE, Category.USERS, "Benutzer bearbeiten",
            "Name, Rolle und Status ändern (eigene Sperren beachten).");
        meta(m, AppPermission.USER_DISABLE, Category.USERS, "Benutzer deaktivieren",
            "Konten aktivieren/deaktivieren (letzter ADMIN geschützt).");
        meta(m, AppPermission.USER_PASSWORD_RESET, Category.USERS, "Passwort zurücksetzen",
            "Fremde Passwörter zurücksetzen (beendet Sitzungen).");
        meta(m, AppPermission.USER_ROLE_ASSIGN, Category.USERS, "Rollen vergeben",
            "Rollen ändern und sensible Permissions vergeben.");
        // Audit
        meta(m, AppPermission.ACTIVITY_READ_SELF, Category.AUDIT, "Eigene Aktivitäten",
            "Eigene Aktionen (Logins, Entwürfe, Freigaben) einsehen.");
        meta(m, AppPermission.ACTIVITY_READ_ORGANISATION, Category.AUDIT, "Organisations-Aktivitäten",
            "Reserviert: derzeit kein Endpunkt.");
        meta(m, AppPermission.AUDIT_READ, Category.AUDIT, "Organisations-Audit",
            "Vollständigen organisationsweiten Audit-Log lesen.");
        // Consent
        meta(m, AppPermission.CONSENT_READ, Category.CONSENT, "Datenschutz anzeigen",
            "AI-Consent-Status der Organisation einsehen.");
        meta(m, AppPermission.CONSENT_MANAGE, Category.CONSENT, "Datenschutz verwalten",
            "AI-Consent-Status der Organisation ändern.");
        // Settings
        meta(m, AppPermission.SETTINGS_READ, Category.SETTINGS, "Einstellungen",
            "Einstellungs- und Integrationsübersicht einsehen.");
        meta(m, AppPermission.SETTINGS_MANAGE, Category.SETTINGS, "Einstellungen verwalten",
            "Integrationen und Einstellungen verwalten.");
        METAS = Collections.unmodifiableMap(m);
    }

    private PermissionCatalog() {
    }

    private static void meta(Map<AppPermission, PermissionMeta> m, AppPermission key,
                             Category category, String label, String description) {
        m.put(key, new PermissionMeta(key, category, label, description,
            DANGEROUS.contains(key)));
    }

    public static PermissionMeta metaOf(AppPermission permission) {
        return METAS.get(permission);
    }

    /** Alle Metas in stabiler Reihenfolge (Enum-Reihenfolge). */
    public static List<PermissionMeta> all() {
        return Arrays.stream(AppPermission.values())
            .map(METAS::get)
            .toList();
    }

    public static boolean isDangerous(AppPermission permission) {
        return DANGEROUS.contains(permission);
    }
}

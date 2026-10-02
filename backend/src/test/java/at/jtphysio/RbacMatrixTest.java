package at.jtphysio;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:rbac;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class RbacMatrixTest {

    private record Case(String label, String role, String method, String path,
                        String body, int expected) {
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor principal(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    // Termin-Zeitpunkte muessen dynamisch in der Zukunft liegen: Der Endpoint
    // validiert @FutureOrPresent, hartcodierte Daten faulen mit der Zeit
    // (z. B. 2026-10-01 war ab 02.10.2026 Vergangenheit -> 400 statt 201).
    private static String futureAppointment(int daysAhead, int hour) {
        return java.time.LocalDateTime.now().plusDays(daysAhead)
            .withHour(hour).withMinute(0).withSecond(0).withNano(0)
            .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"));
    }

    private final List<Case> cases = List.of(
        new Case("Patientenliste sichtbar", "admin", "GET", "/api/patients", null, 200),
        new Case("Patientenliste sichtbar", "therapeut", "GET", "/api/patients", null, 200),
        new Case("Patientenliste sichtbar", "mitarbeiter", "GET", "/api/patients", null, 200),

        // PATIENT_CREATE / PATIENT_UPDATE: THERAPIST+ADMIN erlaubt, MITARBEITER 403
        // (Backend-Lücke geschlossen — Frontend versteckte diese Aktionen bereits).
        new Case("Patient anlegen (THERAPIST)", "therapeut", "POST", "/api/patients",
            "{\"firstName\":\"Matrix\",\"lastName\":\"Therapeut\"}", 201),
        new Case("Patient anlegen (ADMIN)", "admin", "POST", "/api/patients",
            "{\"firstName\":\"Matrix\",\"lastName\":\"Admin\"}", 201),
        new Case("Patient anlegen fuer MITARBEITER gesperrt", "mitarbeiter", "POST", "/api/patients",
            "{\"firstName\":\"Matrix\",\"lastName\":\"Mitarbeiter\"}", 403),
        new Case("Patient aktualisieren (THERAPIST)", "therapeut", "PATCH", "/api/patients/1",
            "{\"expectedVersion\":0,\"contact\":{\"phone\":\"+43 660 111222\"}}", 200),
        new Case("Patient aktualisieren fuer MITARBEITER gesperrt", "mitarbeiter", "PATCH", "/api/patients/1",
            "{\"expectedVersion\":0,\"contact\":{\"phone\":\"+43 660 111222\"}}", 403),

        new Case("Dashboard sichtbar", "admin", "GET", "/api/dashboard/summary", null, 200),
        new Case("Dashboard sichtbar", "therapeut", "GET", "/api/dashboard/summary", null, 200),
        new Case("Dashboard sichtbar", "mitarbeiter", "GET", "/api/dashboard/summary", null, 200),
        new Case("Dashboard-Termine sichtbar", "admin", "GET", "/api/dashboard/appointments", null, 200),
        new Case("Dashboard-Termine sichtbar", "therapeut", "GET", "/api/dashboard/appointments", null, 200),
        new Case("Dashboard-Termine sichtbar", "mitarbeiter", "GET", "/api/dashboard/appointments", null, 200),
        new Case("Offene Entwuerfe sichtbar", "admin", "GET", "/api/dashboard/open-documents", null, 200),
        new Case("Offene Entwuerfe sichtbar", "therapeut", "GET", "/api/dashboard/open-documents", null, 200),
        new Case("Offene Entwuerfe sichtbar", "mitarbeiter", "GET", "/api/dashboard/open-documents", null, 200),

        new Case("Audit-Log lesbar fuer ADMIN", "admin", "GET", "/api/audit", null, 200),
        new Case("Audit-Log fuer THERAPIST gesperrt", "therapeut", "GET", "/api/audit", null, 403),
        new Case("Audit-Log fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/audit", null, 403),
        new Case("Eigene Aktivitaeten lesbar fuer THERAPIST", "therapeut", "GET", "/api/audit/my-activity", null, 200),
        new Case("Eigene Aktivitaeten lesbar fuer MITARBEITER", "mitarbeiter", "GET", "/api/audit/my-activity", null, 200),
        new Case("Eigene Aktivitaeten fuer ADMIN gesperrt", "admin", "GET", "/api/audit/my-activity", null, 403),

        new Case("Admin-Benutzerverwaltung", "admin", "GET", "/api/admin/users", null, 200),
        new Case("Benutzer anlegen (ADMIN)", "admin", "POST", "/api/admin/users",
            "{\"username\":\"matrix-benutzer\",\"displayName\":\"Matrix Benutzer\",\"role\":\"MITARBEITER\",\"password\":\"mindestens-8-zeichen\"}", 201),
        new Case("Benutzer anlegen fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/users",
            "{\"username\":\"matrix-benutzer-x\",\"displayName\":\"Matrix\",\"role\":\"MITARBEITER\",\"password\":\"mindestens-8-zeichen\"}", 403),
        new Case("Benutzer anlegen fuer MITARBEITER gesperrt", "mitarbeiter", "POST", "/api/admin/users",
            "{\"username\":\"matrix-benutzer-y\",\"displayName\":\"Matrix\",\"role\":\"MITARBEITER\",\"password\":\"mindestens-8-zeichen\"}", 403),
        new Case("Admin-Prompt-Versionen", "admin", "GET", "/api/admin/prompts", null, 200),
        new Case("Prompt anlegen fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/prompts",
            "{\"name\":\"X\",\"content\":\"Y\"}", 403),
        new Case("Prompt aendern fuer THERAPIST gesperrt", "therapeut", "PUT", "/api/admin/prompts/1",
            "{\"name\":\"X\",\"content\":\"Y\"}", 403),
        new Case("Prompt-Optimize fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/prompts/1/optimize-async",
            "{}", 403),
        new Case("Eval-Async fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/evaluations/run-async",
            "{\"promptVersionId\":1}", 403),
        new Case("Eval-Adhoc fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/evaluations/ad-hoc",
            "{\"promptVersionId\":1,\"inputNotes\":\"Test\"}", 403),
        new Case("Eval-History loeschen fuer THERAPIST gesperrt", "therapeut", "DELETE", "/api/admin/evaluations/history",
            null, 403),        new Case("Admin-AI-Provider", "admin", "GET", "/api/admin/providers", null, 200),
        new Case("Admin fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/users", null, 403),
        new Case("Admin fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/users", null, 403),

        new Case("Termin anlegen (alle Rollen)", "admin", "POST", "/api/patients/1/appointments",
            "{\"occursAt\":\"" + futureAppointment(1, 9) + "\",\"reason\":\"Test\"}", 201),
        new Case("Termin anlegen (alle Rollen)", "therapeut", "POST", "/api/patients/1/appointments",
            "{\"occursAt\":\"" + futureAppointment(2, 10) + "\",\"reason\":\"Test\"}", 201),
        new Case("Termin anlegen (alle Rollen)", "mitarbeiter", "POST", "/api/patients/1/appointments",
            "{\"occursAt\":\"" + futureAppointment(3, 11) + "\",\"reason\":\"Test\"}", 201),

        new Case("Notiz anlegen fuer THERAPIST", "therapeut", "POST", "/api/patients/1/notes",
            "{\"body\":\"Testnotiz\"}", 201),
        new Case("Notiz anlegen fuer ADMIN", "admin", "POST", "/api/patients/1/notes",
            "{\"body\":\"Testnotiz\"}", 201),
        new Case("Notiz anlegen fuer MITARBEITER gesperrt", "mitarbeiter", "POST", "/api/patients/1/notes",
            "{\"body\":\"Testnotiz\"}", 403),

        new Case("KI-Entwurf fuer THERAPIST", "therapeut", "POST", "/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Testnotiz\"}", 200),
        new Case("KI-Entwurf fuer ADMIN", "admin", "POST", "/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Testnotiz\"}", 200),
        new Case("KI-Entwurf fuer MITARBEITER gesperrt", "mitarbeiter", "POST", "/api/patients/1/documents/generate",
            "{\"sourceNotes\":\"Testnotiz\"}", 403),

        new Case("KI-Modelle fuer ADMIN", "admin", "GET", "/api/ai/models", null, 200),
        new Case("KI-Modelle fuer THERAPIST", "therapeut", "GET", "/api/ai/models", null, 200),
        new Case("KI-Modelle fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/ai/models", null, 403),
        new Case("KI-Modell wechseln fuer THERAPIST gesperrt", "therapeut", "PUT", "/api/ai/models",
            "{\"model\":\"test-model\"}", 403),
        new Case("KI-Modell wechseln fuer MITARBEITER gesperrt", "mitarbeiter", "PUT", "/api/ai/models",
            "{\"model\":\"test-model\"}", 403),

        // Granulare Admin-Permissions: THERAPIST/MITARBEITER überall 403.
        new Case("Admin-Provider fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/providers", null, 403),
        new Case("Admin-Provider fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/providers", null, 403),
        new Case("Prompt-Liste fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/prompts", null, 403),
        new Case("Prompt-Liste fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/prompts", null, 403),
        new Case("Consent lesen fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/organisation/ai-consent", null, 403),
        new Case("Integrationen fuer THERAPIST gesperrt", "therapeut", "GET", "/api/integrations/adapters", null, 403),
        new Case("Integrationen fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/integrations/adapters", null, 403),
        new Case("Integrationen lesbar fuer ADMIN", "admin", "GET", "/api/integrations/adapters", null, 200),
        new Case("Passwort-Reset fuer THERAPIST gesperrt", "therapeut", "POST", "/api/admin/users/1/password",
            "{\"password\":\"mindestens-8-zeichen\"}", 403),
        new Case("User-Update fuer THERAPIST gesperrt", "therapeut", "PATCH", "/api/admin/users/1",
            "{\"displayName\":\"X\"}", 403),
        new Case("User-Update fuer MITARBEITER gesperrt", "mitarbeiter", "PATCH", "/api/admin/users/1",
            "{\"displayName\":\"X\"}", 403),

        // Kommunikation: THERAPIST+ADMIN erlaubt, MITARBEITER 403 (lesen: alle).        new Case("Kommunikation lesen (alle)", "mitarbeiter", "GET", "/api/patients/1/communications", null, 200),
        new Case("Kommunikation erzeugen fuer MITARBEITER gesperrt", "mitarbeiter", "POST", "/api/patients/1/communications/generate",
            "{\"documentationId\":1}", 403),

        // Notizen lesen: alle; erzenzeugen: nur THERAPIST+ADMIN.
        new Case("Notizen lesen (MITARBEITER)", "mitarbeiter", "GET", "/api/patients/1/notes", null, 200),
        new Case("Dokumente lesen (MITARBEITER)", "mitarbeiter", "GET", "/api/patients/1/documents", null, 200),

        // Permissions-Admin-Interface: nur USER_READ (ADMIN).
        new Case("Permission-Katalog lesbar fuer ADMIN", "admin", "GET", "/api/admin/permissions/catalog", null, 200),
        new Case("Permission-Katalog fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/permissions/catalog", null, 403),
        new Case("Permission-Katalog fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/permissions/catalog", null, 403),
        new Case("Rollen lesbar fuer ADMIN", "admin", "GET", "/api/admin/permissions/roles", null, 200),
        new Case("Rollen fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/permissions/roles", null, 403),
        new Case("Overview lesbar fuer ADMIN", "admin", "GET", "/api/admin/permissions/overview", null, 200),
        new Case("Overview fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/permissions/overview", null, 403),
        new Case("User-Permissions lesbar fuer ADMIN", "admin", "GET", "/api/admin/users/1/permissions", null, 200),
        new Case("User-Permissions fuer THERAPIST gesperrt", "therapeut", "GET", "/api/admin/users/1/permissions", null, 403),
        new Case("User-Permissions fuer MITARBEITER gesperrt", "mitarbeiter", "GET", "/api/admin/users/1/permissions", null, 403),
        new Case("Overrides setzen fuer THERAPIST gesperrt", "therapeut", "PUT", "/api/admin/users/2/permissions",
            "{\"overrides\":{}}", 403),
        new Case("Overrides setzen fuer MITARBEITER gesperrt", "mitarbeiter", "PUT", "/api/admin/users/2/permissions",
            "{\"overrides\":{}}", 403),

        new Case("Fremdmandant-Patient fuer alle gesperrt", "admin", "GET", "/api/patients/4", null, 404),
        new Case("Fremdmandant-Patient fuer alle gesperrt", "therapeut", "GET", "/api/patients/4", null, 404),
        new Case("Fremdmandant-Patient fuer alle gesperrt", "mitarbeiter", "GET", "/api/patients/4", null, 404),
        new Case("Unbekannter Patient fuer alle 404", "admin", "GET", "/api/patients/9999", null, 404)
    );

    @Test
    void roleBasedAccessControlMatrix() throws Exception {
        for (Case c : cases) {
            MockHttpServletRequestBuilder builder = switch (c.method) {
                case "GET" -> get(c.path);
                case "PUT" -> put(c.path);
                case "PATCH" -> patch(c.path);
                case "DELETE" -> delete(c.path);
                default -> post(c.path);
            };
            if (c.body != null) {
                builder.contentType(MediaType.APPLICATION_JSON).content(c.body);
            }
            if (c.path.endsWith("/documents/generate") && c.expected == 200) {
                builder.header("Idempotency-Key", java.util.UUID.randomUUID().toString());
            }
            builder.with(principal(c.role));

            int actual = mockMvc.perform(builder).andReturn().getResponse().getStatus();
            org.assertj.core.api.Assertions.assertThat(actual)
                .as("%s [%s] %s %s", c.label, c.role, c.method, c.path)
                .isEqualTo(c.expected);
        }
    }
}

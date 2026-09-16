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

    private final List<Case> cases = List.of(
        new Case("Patientenliste sichtbar", "admin", "GET", "/api/patients", null, 200),
        new Case("Patientenliste sichtbar", "therapeut", "GET", "/api/patients", null, 200),
        new Case("Patientenliste sichtbar", "mitarbeiter", "GET", "/api/patients", null, 200),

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
            "{\"occursAt\":\"2026-10-01T09:00:00\",\"reason\":\"Test\"}", 201),
        new Case("Termin anlegen (alle Rollen)", "therapeut", "POST", "/api/patients/1/appointments",
            "{\"occursAt\":\"2026-10-02T10:00:00\",\"reason\":\"Test\"}", 201),
        new Case("Termin anlegen (alle Rollen)", "mitarbeiter", "POST", "/api/patients/1/appointments",
            "{\"occursAt\":\"2026-10-03T11:00:00\",\"reason\":\"Test\"}", 201),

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
            builder.with(principal(c.role));

            int actual = mockMvc.perform(builder).andReturn().getResponse().getStatus();
            org.assertj.core.api.Assertions.assertThat(actual)
                .as("%s [%s] %s %s", c.label, c.role, c.method, c.path)
                .isEqualTo(c.expected);
        }
    }
}

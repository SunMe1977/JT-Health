package at.jtphysio.user;

import static org.hamcrest.Matchers.contains;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

/**
 * Individuelle Permission-Overrides: Effektivität, Guards, Audit.
 * Jede Methode läuft transaktional (Rollback) — Overrides beeinflussen
 * keine anderen Tests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:permoverride;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@Transactional
class UserPermissionOverrideTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private UserPermissionOverrideRepository overrideRepository;

    /**
     * Baut den Principal wie der echte Request-Flow (UserDetailsService):
     * Rolle + frisch geladene Overrides aus der DB.
     */
    private RequestPostProcessor principal(String username) {
        AppUser user = appUserRepository.findByUsername(username).orElseThrow();
        java.util.Map<AppPermission, Boolean> overrides = new java.util.EnumMap<>(AppPermission.class);
        overrideRepository.findByUserId(user.getId())
            .forEach(o -> overrides.put(o.getPermission(), o.isGranted()));
        AppUserPrincipal p = AppUserPrincipal.from(user, overrides);
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private Long userId(String username) {
        return appUserRepository.findByUsername(username).orElseThrow().getId();
    }

    @Test
    void grantMachtEndpointErreichbarUndWirdAuditiert() throws Exception {
        Long therapeutId = userId("therapeut");

        // THERAPIST darf User-Verwaltung zunächst nicht lesen.
        mockMvc.perform(get("/api/admin/users").with(principal("therapeut")))
            .andExpect(status().isForbidden());

        // ADMIN gewährt USER_READ per Override.
        mockMvc.perform(put("/api/admin/users/" + therapeutId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"USER_READ\":true}}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.permissions[?(@.key=='USER_READ')].override").value(contains(true)))
            .andExpect(jsonPath("$.permissions[?(@.key=='USER_READ')].source").value(contains("OVERRIDE_GRANTED")))
            .andExpect(jsonPath("$.permissions[?(@.key=='USER_READ')].effective").value(contains(true)));

        // Override wirkt sofort in @PreAuthorize (kein Re-Login nötig).
        mockMvc.perform(get("/api/admin/users").with(principal("therapeut")))
            .andExpect(status().isOk());

        // Audit: GRANTED-Event mit Actor, Ziel, Permission, Zuständen (neuestes zuerst).
        mockMvc.perform(get("/api/audit").with(principal("admin"))
                .param("action", "USER_PERMISSION_GRANTED"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].action").value("USER_PERMISSION_GRANTED"))
            .andExpect(jsonPath("$.content[0].detail").value(org.hamcrest.Matchers.containsString("USER_READ")));
    }

    @Test
    void denyEntziehtAuchAdminDefault() throws Exception {
        Long therapeutId = userId("therapeut");

        mockMvc.perform(put("/api/admin/users/" + therapeutId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"PATIENT_CREATE\":false}}"))
            .andExpect(status().isOk());

        mockMvc.perform(post("/api/patients").with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Override\",\"lastName\":\"Deny\"}"))
            .andExpect(status().isForbidden());

        // Override entfernen → Vererbung greift wieder.
        mockMvc.perform(put("/api/admin/users/" + therapeutId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{}}"))
            .andExpect(status().isOk());

        mockMvc.perform(post("/api/patients").with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Override\",\"lastName\":\"Restore\"}"))
            .andExpect(status().isCreated());
    }

    @Test
    void eigeneOverridesSindGesperrt() throws Exception {
        Long adminId = userId("admin");
        mockMvc.perform(put("/api/admin/users/" + adminId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"AUDIT_READ\":false}}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void fremdmandantUeberIdIstUnsichtbar() throws Exception {
        Long therapeutBId = userId("therapeutB");
        mockMvc.perform(get("/api/admin/users/" + therapeutBId + "/permissions").with(principal("admin")))
            .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/users/" + therapeutBId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"PATIENT_READ\":false}}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void sensiblePermissionsBrauchenRoleAssign() throws Exception {
        Long therapeutId = userId("therapeut");
        Long mitarbeiterId = userId("mitarbeiter");

        // THERAPIST erhält USER_UPDATE (nicht sensibel) — danach darf er editieren ...
        mockMvc.perform(put("/api/admin/users/" + therapeutId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"USER_UPDATE\":true}}"))
            .andExpect(status().isOk());

        // ... aber keine sensible Permission vergeben (USER_ROLE_ASSIGN fehlt).
        mockMvc.perform(put("/api/admin/users/" + mitarbeiterId + "/permissions").with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"AUDIT_READ\":true}}"))
            .andExpect(status().isForbidden());

        // Nicht-sensible Änderung ist erlaubt (Anzeigename ändern geht auch).
        mockMvc.perform(put("/api/admin/users/" + mitarbeiterId + "/permissions").with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"APPOINTMENT_DELETE\":true}}"))
            .andExpect(status().isOk());

        // Rollenwechsel braucht USER_ROLE_ASSIGN auch mit USER_UPDATE.
        mockMvc.perform(patch("/api/admin/users/" + mitarbeiterId).with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"THERAPIST\"}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/admin/users/" + mitarbeiterId).with(principal("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\":\"Peter Neu\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void unbekanntePermissionIst400() throws Exception {
        Long therapeutId = userId("therapeut");
        mockMvc.perform(put("/api/admin/users/" + therapeutId + "/permissions").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"GIBT_ES_NICHT\":true}}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void letzterAdminVerliertKeineVerwaltungsrechte() throws Exception {
        // Zweiten Admin anlegen, ersten deaktivieren → zweiter ist letzter aktiver ADMIN.
        mockMvc.perform(post("/api/admin/users").with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin2\",\"displayName\":\"Admin Zwei\","
                    + "\"role\":\"ADMIN\",\"password\":\"mindestens-8-zeichen\"}"))
            .andExpect(status().isCreated());
        Long adminId = userId("admin");
        Long admin2Id = userId("admin2");

        mockMvc.perform(patch("/api/admin/users/" + adminId).with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"enabled\":false}"))
            .andExpect(status().isBadRequest()); // Selbst-Deaktivierung verboten
        mockMvc.perform(patch("/api/admin/users/" + admin2Id).with(principal("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"enabled\":false}"))
            .andExpect(status().isOk());

        // admin bleibt letzter aktiver ADMIN: Entzug aller Verwaltungsrechte → 400.
        mockMvc.perform(put("/api/admin/users/" + adminId + "/permissions").with(principal("admin2"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{"
                    + "\"USER_READ\":false,\"USER_UPDATE\":false,\"USER_ROLE_ASSIGN\":false}}"))
            .andExpect(status().isBadRequest());

        // Einzelner Entzug (bleibt handlungsfähig) ist erlaubt.
        mockMvc.perform(put("/api/admin/users/" + adminId + "/permissions").with(principal("admin2"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"overrides\":{\"AUDIT_READ\":false}}"))
            .andExpect(status().isOk());
    }
}

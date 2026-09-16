package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:usermgmt;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class UserManagementTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void adminCreatesUserWithContactFields() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"e2e-kontakt","displayName":"E2E Kontakt","role":"MITARBEITER",\
                    "password":"mindestens-8-zeichen",\
                    "contact":{"firstName":"E2E","lastName":"Kontakt",\
                    "email":"e2e.kontakt@example.com","phone":"+43 660 123456",\
                    "street":"Musterstrasse 12","zipCode":"1010","city":"Wien","country":"Oesterreich"}}"""))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.firstName").value("E2E"))
            .andExpect(jsonPath("$.lastName").value("Kontakt"))
            .andExpect(jsonPath("$.email").value("e2e.kontakt@example.com"))
            .andExpect(jsonPath("$.phone").value("+43 660 123456"))
            .andExpect(jsonPath("$.street").value("Musterstrasse 12"))
            .andExpect(jsonPath("$.zipCode").value("1010"))
            .andExpect(jsonPath("$.city").value("Wien"))
            .andExpect(jsonPath("$.country").value("Oesterreich"));
    }

    @Test
    void adminUpdatesUserContactFields() throws Exception {
        String id = userId("therapeut");
        mockMvc.perform(patch("/api/admin/users/" + id).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"contact":{"firstName":"Hannah","lastName":"Therapeut",\
                    "email":"hannah.therapeut@example.com","phone":"+43 660 999000"}}"""))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value("hannah.therapeut@example.com"));

        MvcResult result = mockMvc.perform(get("/api/admin/users").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .contains("hannah.therapeut@example.com");
    }

    @Test
    void invalidContactEmailIsRejected() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"e2e-mail","displayName":"E2E Mail","role":"MITARBEITER",\
                    "password":"mindestens-8-zeichen","contact":{"email":"keine-mail"}}"""))
            .andExpect(status().isBadRequest());
    }

    private String userId(String username) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/users").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        String body = result.getResponse().getContentAsString();
        java.util.List<?> ids = com.jayway.jsonpath.JsonPath.read(
            body, "$[?(@.username == '" + username + "')].id");
        org.assertj.core.api.Assertions.assertThat(ids).hasSize(1);
        return String.valueOf(ids.get(0));
    }

    @Test
    void adminCreatesUserAndHashNeverLeaks() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"e2e-neu","displayName":"E2E Neu","role":"THERAPIST","password":"mindestens-8-zeichen"}"""))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.username").value("e2e-neu"))
            .andExpect(jsonPath("$.role").value("THERAPIST"))
            .andExpect(jsonPath("$.enabled").value(true))
            .andExpect(jsonPath("$.passwordHash").doesNotExist());

        MvcResult result = mockMvc.perform(get("/api/admin/users").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .contains("e2e-neu")
            .doesNotContain("$2a$");
    }

    @Test
    void duplicateUsernameIsConflict() throws Exception {
        String body = """
            {"username":"doppelter-benutzer","displayName":"Doppelt","role":"MITARBEITER","password":"mindestens-8-zeichen"}""";
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isConflict());
    }

    @Test
    void weakPasswordIsRejected() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"schwaches-passwort","displayName":"Schwach","role":"MITARBEITER","password":"kurz"}"""))
            .andExpect(status().isBadRequest());
    }

    @Test
    void nonAdminCannotManageUsers() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"unerlaubt","displayName":"Unerlaubt","role":"MITARBEITER","password":"mindestens-8-zeichen"}"""))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/users").with(as("mitarbeiter")))
            .andExpect(status().isForbidden());
    }

    @Test
    void deactivatedUserCannotLogin() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"wird-deaktiviert","displayName":"Wird Deaktiviert","role":"MITARBEITER","password":"mindestens-8-zeichen"}"""))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"wird-deaktiviert","password":"mindestens-8-zeichen"}"""))
            .andExpect(status().isOk());

        String id = userId("wird-deaktiviert");
        mockMvc.perform(patch("/api/admin/users/" + id).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"enabled":false}"""))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enabled").value(false));

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"wird-deaktiviert","password":"mindestens-8-zeichen"}"""))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void selfDeactivationAndSelfDemotionAreRejected() throws Exception {
        String adminId = userId("admin");
        mockMvc.perform(patch("/api/admin/users/" + adminId).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"enabled":false}"""))
            .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/admin/users/" + adminId).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"role":"THERAPIST"}"""))
            .andExpect(status().isBadRequest());
    }

    @Test
    void adminResetsPasswordAndOldPasswordStopsWorking() throws Exception {
        mockMvc.perform(post("/api/admin/users").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"reset-benutzer","displayName":"Reset Benutzer","role":"MITARBEITER","password":"altes-passwort-1"}"""))
            .andExpect(status().isCreated());

        String id = userId("reset-benutzer");
        mockMvc.perform(post("/api/admin/users/" + id + "/password").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"password":"neues-passwort-2"}"""))
            .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"reset-benutzer","password":"altes-passwort-1"}"""))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"reset-benutzer","password":"neues-passwort-2"}"""))
            .andExpect(status().isOk());
    }

    @Test
    void changePasswordRequiresCurrentPassword() throws Exception {
        // Mock-Auth statt Cookies (analog zu AdminApiSecurityTest/RbacMatrixTest);
        // der Cookie-Pfad ist via E2E (users.spec.ts) abgedeckt.
        mockMvc.perform(post("/api/auth/password").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"currentPassword":"falsch","newPassword":"neues-passwort-3"}"""))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/auth/password").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"currentPassword":"fz=yyXBVTQgikjfBE=","newPassword":"kurz"}"""))
            .andExpect(status().isBadRequest());
    }
}

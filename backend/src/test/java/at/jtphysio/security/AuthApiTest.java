package at.jtphysio.security;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:auth;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AuthApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    private MvcResult login(String body) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andReturn();
    }

    @Test
    void successfulLoginSetsHttpOnlyCookiesAndReturnsUser() throws Exception {
        MvcResult result = login("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}");
        String json = result.getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(json);
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getStatus()).isEqualTo(200);
        org.assertj.core.api.Assertions.assertThat(node.has("token")).isFalse();
        org.assertj.core.api.Assertions.assertThat(node.get("username").asText()).isEqualTo("therapeut");
        org.assertj.core.api.Assertions.assertThat(node.get("role").asText()).isEqualTo("THERAPIST");
        org.assertj.core.api.Assertions.assertThat(node.get("organisation").asText())
            .isEqualTo("Physio Praxis JT Demo");

        String access = cookieHeader(result, AuthCookies.ACCESS_COOKIE);
        String refresh = cookieHeader(result, AuthCookies.REFRESH_COOKIE);
        org.assertj.core.api.Assertions.assertThat(access)
            .contains("HttpOnly").contains("Secure").contains("SameSite=Strict").contains("Path=/");
        org.assertj.core.api.Assertions.assertThat(refresh)
            .contains("HttpOnly").contains("Secure").contains("SameSite=Strict").contains("Path=/api/auth");
    }

    private String cookieHeader(MvcResult result, String name) {
        return result.getResponse().getHeaders("Set-Cookie").stream()
            .filter(c -> c.startsWith(name + "="))
            .findFirst()
            .orElseThrow(() -> new AssertionError("Set-Cookie " + name + " fehlt"));
    }

    @Test
    void wrongPasswordReturns401Uniform() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.status").value(401))
            .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));
    }

    @Test
    void unknownUserReturnsSameBodyAsWrongPassword() throws Exception {
        JsonNode wrong = objectMapper.readTree(
            login("{\"username\":\"therapeut\",\"password\":\"falsch\"}")
                .getResponse().getContentAsString());
        JsonNode unknown = objectMapper.readTree(
            login("{\"username\":\"existiertnicht\",\"password\":\"egal123\"}")
                .getResponse().getContentAsString());
        org.assertj.core.api.Assertions.assertThat(unknown.get("status").asInt()).isEqualTo(401);
        org.assertj.core.api.Assertions.assertThat(unknown.get("error").asText())
            .isEqualTo(wrong.get("error").asText());
        org.assertj.core.api.Assertions.assertThat(unknown.get("message").asText())
            .isEqualTo(wrong.get("message").asText());
    }

    @Test
    void blankCredentialsReturnValidationErrors() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"\",\"password\":\"\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"))
            .andExpect(jsonPath("$.violations.username").value("Benutzername darf nicht leer sein"))
            .andExpect(jsonPath("$.violations.password").value("Passwort darf nicht leer sein"));
    }

    @Test
    void oversizedUsernameIsRejected() throws Exception {
        String longName = "a".repeat(101);
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + longName + "\",\"password\":\"geheim\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.violations.username").exists());
    }

    @Test
    void malformedJsonReturns400Malformed() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\": "))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("MALFORMED_JSON"));
    }

    @Test
    void unsupportedMediaTypeReturns415() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.TEXT_PLAIN)
                .content("username=therapeut"))
            .andExpect(status().isUnsupportedMediaType());
    }

    @Test
    void failedLoginForKnownUserCreatesLoginFailedAuditEvent() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}"))
            .andExpect(status().isUnauthorized());

        // LOGIN_FAILED ist organisationsweit für ADMIN sichtbar (AUDIT_READ).
        mockMvc.perform(get("/api/audit").param("action", "LOGIN_FAILED").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[?(@.action=='LOGIN_FAILED' && @.actor=='therapeut')]").exists());
    }

    @Test
    void failedLoginForUnknownUserCreatesNoAuditEvent() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"existiertnicht-xyz\",\"password\":\"egal123\"}"))
            .andExpect(status().isUnauthorized());

        // Unbekannte Benutzernamen sind keiner Organisation zuordenbar → kein Event.
        mockMvc.perform(get("/api/audit").param("action", "LOGIN_FAILED").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[?(@.actor=='existiertnicht-xyz')]").doesNotExist());
    }
}

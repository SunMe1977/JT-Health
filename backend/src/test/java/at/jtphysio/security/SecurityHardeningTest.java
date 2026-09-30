package at.jtphysio.security;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.Cookie;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Regressionstests fuer die Haertungen vor der QME-Uebergabe:
 * Origin-Pruefung (CSRF), Cookie-only-JWT, Refresh-Reuse-Erkennung,
 * Audit-PII-Minimierung und Purge-Reihenfolge (FK).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:sechard;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class SecurityHardeningTest {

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

    @Test
    void mismatchedOriginOnStateChangingRequestIsRejected() throws Exception {
        mockMvc.perform(post("/api/auth/logout")
                .header("Origin", "https://evil.example.com"))
            .andExpect(status().isForbidden());
    }

    @Test
    void requestWithoutOriginPassesOriginCheck() throws Exception {
        // Kein Origin-Header (z. B. gleicher Origin via Proxy, API-Client):
        // Origin-Filter laesst durch, Logout ohne Cookie -> 204.
        mockMvc.perform(post("/api/auth/logout"))
            .andExpect(status().isNoContent());
    }

    @Test
    void bearerHeaderAloneDoesNotAuthenticate() throws Exception {
        mockMvc.perform(get("/api/patients")
                .header("Authorization", "Bearer irgendwas"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshTokenReuseRevokesWholeSessionChain() throws Exception {
        MvcResult login = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
            .andExpect(status().isOk())
            .andReturn();
        String firstRefresh = refreshCookieValue(login);

        MvcResult rotated = mockMvc.perform(post("/api/auth/refresh")
                .cookie(new Cookie(AuthCookies.REFRESH_COOKIE, firstRefresh)))
            .andExpect(status().isOk())
            .andReturn();
        String secondRefresh = refreshCookieValue(rotated);

        // Reuse des bereits rotierten Tokens -> 401 ...
        mockMvc.perform(post("/api/auth/refresh")
                .cookie(new Cookie(AuthCookies.REFRESH_COOKIE, firstRefresh)))
            .andExpect(status().isUnauthorized());

        // ... und die Kette ist tot: auch das rotierte Token ist ungueltig.
        mockMvc.perform(post("/api/auth/refresh")
                .cookie(new Cookie(AuthCookies.REFRESH_COOKIE, secondRefresh)))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void auditContainsNoPatientClearNames() throws Exception {
        String first = "Aurelia";
        String last = "Mustermannson";
        MvcResult created = mockMvc.perform(post("/api/patients")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"" + first + "\",\"lastName\":\"" + last + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        long patientId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/patients/" + patientId + "/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Behandlung Ruecken, Ueberweisung.\"}"))
            .andExpect(status().isOk());

        String audit = mockMvc.perform(get("/api/audit").with(as("admin")))
            .andReturn().getResponse().getContentAsString();
        List<String> details = new java.util.ArrayList<>();
        for (JsonNode node : objectMapper.readTree(audit)) {
            // Weder ein Namensfeld noch ein rehydrierter Name darf existieren;
            // die Referenz laeuft ausschliesslich ueber patientId.
            org.assertj.core.api.Assertions.assertThat(node.has("patientName")).isFalse();
            JsonNode d = node.get("detail");
            if (d != null && !d.isNull()) {
                details.add(d.asText());
            }
        }
        org.assertj.core.api.Assertions.assertThat(details).isNotEmpty();
        org.assertj.core.api.Assertions.assertThat(String.join("\n", details))
            .doesNotContain(first)
            .doesNotContain(last);
        org.assertj.core.api.Assertions.assertThat(audit)
            .doesNotContain(first)
            .doesNotContain(last);
    }

    @Test
    void purgeWithExistingCommunicationSucceeds() throws Exception {
        // Patient 1 (Seed) hat freigegebene Doku 1 -> Kommunikation erzeugen,
        // freigeben, versenden, dann purgen (FK-Reihenfolge).
        MvcResult gen = mockMvc.perform(post("/api/patients/1/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andExpect(status().isOk())
            .andReturn();
        long communicationId = objectMapper.readTree(gen.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/approve")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"Info\",\"body\":\"Text\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/send")
                .with(as("therapeut")))
            .andExpect(status().isOk());

        mockMvc.perform(delete("/api/patients/1")
                .with(as("therapeut")))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/patients/1").with(as("therapeut")))
            .andExpect(status().isNotFound());
    }

    private String refreshCookieValue(MvcResult result) {
        List<String> setCookies = result.getResponse().getHeaders("Set-Cookie");
        String header = setCookies.stream()
            .filter(c -> c.startsWith(AuthCookies.REFRESH_COOKIE + "="))
            .findFirst()
            .orElseThrow(() -> new AssertionError("Refresh-Cookie fehlt"));
        String pair = header.split(";", 2)[0];
        return pair.substring((AuthCookies.REFRESH_COOKIE + "=").length());
    }
}

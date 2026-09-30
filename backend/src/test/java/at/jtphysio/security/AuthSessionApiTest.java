package at.jtphysio.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import jakarta.servlet.http.Cookie;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:authsession;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AuthSessionApiTest {

    private static final String THERAPEUT_CREDENTIALS = "{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}";

    @Autowired
    private MockMvc mockMvc;

    @Test
    void refreshRotatesSessionAndRevokesOldRefreshToken() throws Exception {
        Map<String, String> first = loginCookies();

        MvcResult refreshResult = mockMvc.perform(refreshRequest(cookie(AuthCookies.REFRESH_COOKIE, first.get(AuthCookies.REFRESH_COOKIE))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("therapeut"))
            .andReturn();
        Map<String, String> rotated = cookies(refreshResult);

        mockMvc.perform(refreshRequest(cookie(AuthCookies.REFRESH_COOKIE, first.get(AuthCookies.REFRESH_COOKIE))))
            .andExpect(status().isUnauthorized());

        // Reuse-Erkennung: nach Wiederverwendung eines rotierten Tokens wird die
        // gesamte Kette widerrufen — auch das rotierte Token ist ungueltig.
        mockMvc.perform(refreshRequest(cookie(AuthCookies.REFRESH_COOKIE, rotated.get(AuthCookies.REFRESH_COOKIE))))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void logoutRevokesRefreshTokenAndClearsCookies() throws Exception {
        Map<String, String> session = loginCookies();

        MvcResult logoutResult = mockMvc.perform(post("/api/auth/logout")
                .cookie(cookie(AuthCookies.ACCESS_COOKIE, session.get(AuthCookies.ACCESS_COOKIE)))
                .cookie(cookie(AuthCookies.REFRESH_COOKIE, session.get(AuthCookies.REFRESH_COOKIE))))
            .andExpect(status().isNoContent())
            .andReturn();

        mockMvc.perform(refreshRequest(cookie(AuthCookies.REFRESH_COOKIE, session.get(AuthCookies.REFRESH_COOKIE))))
            .andExpect(status().isUnauthorized());

        String clearingCookies = String.join("\n", logoutResult.getResponse().getHeaders("Set-Cookie"));
        org.assertj.core.api.Assertions.assertThat(clearingCookies)
            .contains(AuthCookies.ACCESS_COOKIE + "=;")
            .contains(AuthCookies.REFRESH_COOKIE + "=;")
            .contains("Max-Age=0");
    }

    @Test
    void meReturnsUserWithValidAccessCookieAnd401Without() throws Exception {
        Map<String, String> session = loginCookies();

        mockMvc.perform(get("/api/auth/me")
                .cookie(cookie(AuthCookies.ACCESS_COOKIE, session.get(AuthCookies.ACCESS_COOKIE))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("therapeut"))
            .andExpect(jsonPath("$.role").value("THERAPIST"));

        mockMvc.perform(get("/api/auth/me"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshWithoutRefreshCookieIsRejected() throws Exception {
        mockMvc.perform(post("/api/auth/refresh"))
            .andExpect(status().isUnauthorized());
    }

    private Map<String, String> loginCookies() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(THERAPEUT_CREDENTIALS))
            .andExpect(status().isOk())
            .andReturn();
        return cookies(result);
    }

    private MockHttpServletRequestBuilder refreshRequest(Cookie refreshCookie) {
        return post("/api/auth/refresh").cookie(refreshCookie);
    }

    private Map<String, String> cookies(MvcResult result) {
        Map<String, String> values = new HashMap<>();
        for (String header : result.getResponse().getHeaders("Set-Cookie")) {
            if (header.contains("Max-Age=0")) continue; // expired legacy-path cookie
            String nameValue = header.split(";", 2)[0];
            int eq = nameValue.indexOf('=');
            values.put(nameValue.substring(0, eq), nameValue.substring(eq + 1));
        }
        return values;
    }

    private Cookie cookie(String name, String value) {
        return new Cookie(name, value);
    }
}

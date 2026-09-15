package at.jtphysio.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:ratelimit;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "app.ratelimit.login.capacity=2",
    "app.ratelimit.login.refill-per-minute=1"
})
class RateLimitApiTest {

    @Autowired
    private MockMvc mockMvc;

    private void attempt(String xff) throws Exception {
        var builder = post("/api/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}");
        if (xff != null) {
            builder = builder.header("X-Forwarded-For", xff);
        }
        mockMvc.perform(builder).andReturn();
    }

    @Test
    void blocksLoginAfterCapacityIsExceeded() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(header().exists("X-RateLimit-Remaining"));

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"therapeut\",\"password\":\"falsch\"}"))
            .andExpect(status().is(429))
            .andExpect(header().string("Retry-After", org.hamcrest.Matchers.matchesPattern("\\d+")))
            .andExpect(header().string("X-RateLimit-Remaining", "0"))
            .andExpect(jsonPath("$.error").value("RATE_LIMITED"))
            .andExpect(jsonPath("$.message").value(
                "Zu viele Anmeldeversuche. Bitte warte eine Minute und versuche es erneut."));
    }

    @Test
    void rateLimitIgnoresSpoofedForwardedHeaders() throws Exception {
        // X-Forwarded-For / CF-Connecting-IP sind client-faelschbar und duerfen
        // das Limit nicht umgehen: alle Anfragen teilen sich denselben Bucket.
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Forwarded-For", "192.168.1.10")
                .content("{\"username\":\"a\",\"password\":\"b\"}"))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Forwarded-For", "192.168.1.99")
                .content("{\"username\":\"a\",\"password\":\"b\"}"))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .header("CF-Connecting-IP", "10.0.0.7")
                .content("{\"username\":\"a\",\"password\":\"b\"}"))
            .andExpect(status().is(429));
    }
}

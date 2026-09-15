package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import jakarta.servlet.FilterChain;

class AuthRateLimitFilterTest {

    private AuthRateLimitFilter filter;
    private MockHttpServletResponse response;

    @BeforeEach
    void setUp() {
        filter = new AuthRateLimitFilter(true, new InMemoryLoginAttemptStore(2, 1));
        response = new MockHttpServletResponse();
    }

    private boolean execute(MockHttpServletRequest request) throws Exception {
        final boolean[] chained = {false};
        FilterChain chain = (req, res) -> chained[0] = true;
        filter.doFilter(request, response, chain);
        return chained[0];
    }

    private MockHttpServletRequest loginPost(String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    @Test
    void allowsRequestsUpToCapacityThenReturns429() throws Exception {
        assertThat(execute(loginPost("127.0.0.1"))).isTrue();
        assertThat(response.getStatus()).isNotEqualTo(429);
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("1");

        assertThat(execute(loginPost("127.0.0.1"))).isTrue();
        assertThat(response.getStatus()).isNotEqualTo(429);
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("0");

        assertThat(execute(loginPost("127.0.0.1"))).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
        assertThat(response.getHeader("Retry-After")).isNotBlank();
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("0");
        assertThat(response.getContentAsString()).contains("RATE_LIMITED");
        assertThat(response.getContentAsString()).contains("Zu viele Versuche");
    }

    @Test
    void limitsRefreshAndPasswordEndpointsSeparately() throws Exception {
        // Refresh-Bucket vollmachen (Kapazitaet 2): dritter Refresh -> 429.
        MockHttpServletRequest refresh = new MockHttpServletRequest("POST", "/api/auth/refresh");
        refresh.setRemoteAddr("127.0.0.1");
        assertThat(execute(refresh)).isTrue();
        assertThat(execute(refresh)).isTrue();
        assertThat(execute(refresh)).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);

        // Login-Bucket derselben IP ist unabhaengig und noch frei.
        assertThat(execute(loginPost("127.0.0.1"))).isTrue();

        // Passwortwechsel wird ebenfalls gedrosselt.
        MockHttpServletRequest password = new MockHttpServletRequest("POST", "/api/auth/password");
        password.setRemoteAddr("10.9.9.9");
        assertThat(execute(password)).isTrue();
        assertThat(execute(password)).isTrue();
        assertThat(execute(password)).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void doesNotLimitLogoutOrMeEndpoints() throws Exception {
        MockHttpServletRequest logout = new MockHttpServletRequest("POST", "/api/auth/logout");
        logout.setRemoteAddr("127.0.0.1");
        for (int i = 0; i < 5; i++) {
            assertThat(execute(logout)).isTrue();
        }
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void doesNotLimitNonLoginEndpoints() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/patients/1/notes");
        request.setRemoteAddr("127.0.0.1");
        assertThat(execute(request)).isTrue();
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void doesNotLimitGetRequestsOnLoginEndpoint() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/auth/login");
        request.setRemoteAddr("127.0.0.1");
        assertThat(execute(request)).isTrue();
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void bucketsAreSeparatedPerClientIp() throws Exception {
        assertThat(execute(loginPost("10.0.0.1"))).isTrue();
        assertThat(execute(loginPost("10.0.0.1"))).isTrue();
        assertThat(execute(loginPost("10.0.0.2"))).isTrue();
        assertThat(execute(loginPost("10.0.0.1"))).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void ignoresSpoofableXForwardedForHeader() throws Exception {
        // X-Forwarded-For ist client-faelschbar und wird ignoriert: alle
        // Anfragen teilen sich den Bucket der echten RemoteAddr.
        MockHttpServletRequest request = loginPost("10.0.0.1");
        request.addHeader("X-Forwarded-For", "203.0.113.7, 10.0.0.1");
        assertThat(execute(request)).isTrue();

        MockHttpServletRequest request2 = loginPost("10.0.0.1");
        request2.addHeader("X-Forwarded-For", "203.0.113.99");
        assertThat(execute(request2)).isTrue();

        // Andere (gefaelschte) IP, selber Bucket -> gedrosselt.
        MockHttpServletRequest request3 = loginPost("10.0.0.1");
        request3.addHeader("X-Forwarded-For", "198.51.100.23");
        assertThat(execute(request3)).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void ignoresSpoofableCfConnectingIpHeader() throws Exception {
        MockHttpServletRequest request = loginPost("10.0.0.1");
        request.addHeader("CF-Connecting-IP", "198.51.100.9");
        assertThat(execute(request)).isTrue();

        MockHttpServletRequest request2 = loginPost("10.0.0.1");
        request2.addHeader("CF-Connecting-IP", "198.51.100.10");
        assertThat(execute(request2)).isTrue();

        MockHttpServletRequest request3 = loginPost("10.0.0.1");
        request3.addHeader("CF-Connecting-IP", "198.51.100.11");
        assertThat(execute(request3)).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void disabledFilterNeverBlocks() throws Exception {
        AuthRateLimitFilter disabled = new AuthRateLimitFilter(false, new InMemoryLoginAttemptStore(1, 1));
        for (int i = 0; i < 10; i++) {
            MockHttpServletRequest request = loginPost("127.0.0.1");
            boolean chained = executeWith(disabled, request);
            assertThat(chained).isTrue();
        }
    }

    private boolean executeWith(AuthRateLimitFilter target, MockHttpServletRequest request) throws Exception {
        final boolean[] chained = {false};
        FilterChain chain = (req, res) -> chained[0] = true;
        target.doFilter(request, new MockHttpServletResponse(), chain);
        return chained[0];
    }

    @Test
    void disabledFilterDoesNotSetRateLimitHeaders() throws Exception {
        AuthRateLimitFilter disabled = new AuthRateLimitFilter(false, new InMemoryLoginAttemptStore(1, 1));
        disabled.doFilter(loginPost("127.0.0.1"), response, (req, res) -> { });
        assertThat(response.getHeader("X-RateLimit-Remaining")).isNull();
    }
}

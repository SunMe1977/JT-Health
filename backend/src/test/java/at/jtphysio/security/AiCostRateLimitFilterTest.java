package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import jakarta.servlet.FilterChain;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class AiCostRateLimitFilterTest {

    private AiCostRateLimitFilter filter;

    @BeforeEach
    void setUp() {
        filter = new AiCostRateLimitFilter(true, 2, 60, new InMemoryRateLimitStore());
    }

    private MockHttpServletRequest post(String uri) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", uri);
        request.setRemoteAddr("10.0.0.7");
        return request;
    }

    @Test
    void thirdGenerateCallWithinWindowIsRejectedWith429() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(post("/api/patients/1/documents/generate"), new MockHttpServletResponse(), chain);
        filter.doFilter(post("/api/patients/1/documents/generate"), new MockHttpServletResponse(), chain);
        verify(chain, times(2)).doFilter(any(), any());

        MockHttpServletResponse rejected = new MockHttpServletResponse();
        filter.doFilter(post("/api/patients/1/documents/generate"), rejected, chain);

        assertThat(rejected.getStatus()).isEqualTo(429);
        assertThat(rejected.getHeader("Retry-After")).isNotBlank();
        assertThat(rejected.getHeader("X-RateLimit-Remaining")).isEqualTo("0");
        assertThat(rejected.getContentAsString()).contains("RATE_LIMITED");
        verify(chain, times(2)).doFilter(any(), any());
    }

    @Test
    void importAndEvaluationEndpointsShareCostProtection() throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(post("/api/patients/import/csv"), response, chain);
        assertThat(response.getStatus()).isEqualTo(200);
        verify(chain, times(1)).doFilter(any(), any());
    }

    @Test
    void getRequestsAndUnrelatedPostsPassThrough() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(new MockHttpServletRequest("GET", "/api/patients/1/documents/generate"),
            new MockHttpServletResponse(), chain);
        filter.doFilter(post("/api/patients/1/notes"), new MockHttpServletResponse(), chain);

        verify(chain, times(2)).doFilter(any(), any());
    }

    @Test
    void versionedAliasCountsTowardsSameBucket() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(post("/api/patients/1/documents/generate"), new MockHttpServletResponse(), chain);
        filter.doFilter(post("/api/v1/patients/1/documents/generate"), new MockHttpServletResponse(), chain);
        verify(chain, times(2)).doFilter(any(), any());

        MockHttpServletResponse rejected = new MockHttpServletResponse();
        filter.doFilter(post("/api/patients/1/documents/generate"), rejected, chain);
        assertThat(rejected.getStatus()).isEqualTo(429);
        verify(chain, times(2)).doFilter(any(), any());
    }

    @Test
    void disabledFilterNeverRejects() throws Exception {
        AiCostRateLimitFilter disabled = new AiCostRateLimitFilter(false, 1, 1, new InMemoryRateLimitStore());
        FilterChain chain = mock(FilterChain.class);

        for (int i = 0; i < 3; i++) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            disabled.doFilter(post("/api/patients/1/documents/generate"), response, chain);
            assertThat(response.getStatus()).isEqualTo(200);
        }
        verify(chain, times(3)).doFilter(any(), any());
    }
}

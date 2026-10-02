package at.jtphysio.security;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;
import static org.assertj.core.api.Assertions.*;
class PilotStartupFilterTest {
 @Test void apiRemainsClosedUntilAllStartupGuardsCompleted() throws Exception {
  var filter=new PilotStartupFilter(true);
  var request=new MockHttpServletRequest("POST","/api/v1/auth/login");
  var response=new MockHttpServletResponse();var chain=new MockFilterChain();
  filter.doFilter(request,response,chain);
  assertThat(response.getStatus()).isEqualTo(503);assertThat(chain.getRequest()).isNull();
  filter.ready();response=new MockHttpServletResponse();
  filter.doFilter(request,response,chain);
  assertThat(chain.getRequest()).isNotNull();
 }
}

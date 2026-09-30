package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AuthCookiesTest {

    @Test
    void loginCookiesHaveSeparatePathsAndSecurityAttributes() {
        AuthCookies cookies = new AuthCookies(20, 7, true, "Strict");

        var values = cookies.forLogin("access", "refresh");

        assertThat(values).hasSize(3);
        assertThat(values.get(0)).contains("jthealth_access=access", "HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=1200");
        assertThat(values.get(2)).contains("Path=/api/auth", "Max-Age=0");
        assertThat(values.get(1)).contains("jthealth_refresh=refresh", "HttpOnly", "Secure", "SameSite=Strict", "Path=/api", "Max-Age=604800");
    }

    @Test
    void clearCookiesExpireBothCookies() {
        AuthCookies cookies = new AuthCookies(20, 7, false, "Lax");

        assertThat(cookies.clear()).allSatisfy(value -> assertThat(value)
            .contains("HttpOnly", "SameSite=Lax", "Max-Age=0"));
    }
}

package at.jtphysio.security;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

@Component
public class AuthCookies {

    public static final String ACCESS_COOKIE = "jthealth_access";
    public static final String REFRESH_COOKIE = "jthealth_refresh";

    private final long accessMinutes;
    private final long refreshDays;
    private final boolean secure;
    private final String sameSite;

    public AuthCookies(@Value("${app.jwt.expires-in-minutes}") long accessMinutes,
                       @Value("${app.jwt.refresh-days}") long refreshDays,
                       @Value("${app.auth.cookie.secure}") boolean secure,
                       @Value("${app.auth.cookie.same-site}") String sameSite) {
        this.accessMinutes = accessMinutes;
        this.refreshDays = refreshDays;
        this.secure = secure;
        this.sameSite = sameSite;
    }

    public List<String> forLogin(String accessToken, String refreshToken) {
        return List.of(
            ResponseCookie.from(ACCESS_COOKIE, accessToken)
                .httpOnly(true).secure(secure).sameSite(sameSite)
                .path("/").maxAge(accessMinutes * 60).build().toString(),
            ResponseCookie.from(REFRESH_COOKIE, refreshToken)
                .httpOnly(true).secure(secure).sameSite(sameSite)
                .path("/api").maxAge(refreshDays * 24 * 60 * 60).build().toString(),
            expiredLegacyRefresh()
        );
    }

    private String expiredLegacyRefresh() {
        return ResponseCookie.from(REFRESH_COOKIE, "").httpOnly(true).secure(secure)
            .sameSite(sameSite).path("/api/auth").maxAge(0).build().toString();
    }

    public List<String> clear() {
        return List.of(
            ResponseCookie.from(ACCESS_COOKIE, "").httpOnly(true).secure(secure)
                .sameSite(sameSite).path("/").maxAge(0).build().toString(),
            ResponseCookie.from(REFRESH_COOKIE, "").httpOnly(true).secure(secure)
                .sameSite(sameSite).path("/api").maxAge(0).build().toString(),
            expiredLegacyRefresh()
        );
    }
}

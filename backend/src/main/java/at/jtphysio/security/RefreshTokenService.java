package at.jtphysio.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import jakarta.servlet.http.HttpServletRequest;

@Service
public class RefreshTokenService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserSessionRepository sessionRepository;
    private final AppUserRepository appUserRepository;
    private final long refreshDays;

    public RefreshTokenService(UserSessionRepository sessionRepository,
                               AppUserRepository appUserRepository,
                               @Value("${app.jwt.refresh-days}") long refreshDays) {
        this.sessionRepository = sessionRepository;
        this.appUserRepository = appUserRepository;
        this.refreshDays = refreshDays;
    }

    @Transactional
    public SessionIssue issue(AppUserPrincipal principal, HttpServletRequest request) {
        AppUser user = appUserRepository.findById(principal.getId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer nicht gefunden"));
        String raw = randomToken();
        sessionRepository.save(new UserSession(user, hash(raw), userAgent(request),
            LocalDateTime.now().plusDays(refreshDays)));
        return new SessionIssue(raw, user);
    }

    @Transactional
    public SessionIssue rotate(String rawRefreshToken, HttpServletRequest request) {
        UserSession session = sessionRepository.findByRefreshTokenHash(hash(rawRefreshToken))
            .filter(s -> s.isActive(LocalDateTime.now()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                "Sitzung ungueltig oder abgelaufen"));
        session.revoke();
        sessionRepository.save(session);

        AppUser user = appUserRepository.findById(session.getAppUser().getId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer nicht gefunden"));
        if (!user.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer deaktiviert");
        }
        String raw = randomToken();
        sessionRepository.save(new UserSession(user, hash(raw), userAgent(request),
            LocalDateTime.now().plusDays(refreshDays)));
        return new SessionIssue(raw, user);
    }

    @Transactional
    public void revoke(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        sessionRepository.findByRefreshTokenHash(hash(rawRefreshToken))
            .ifPresent(session -> {
                session.revoke();
                sessionRepository.save(session);
            });
    }

    public AppUserPrincipal toPrincipal(AppUser user) {
        return AppUserPrincipal.from(user);
    }

    private String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        StringBuilder sb = new StringBuilder();
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private String hash(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : bytes) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 nicht verfuegbar", e);
        }
    }

    private String userAgent(HttpServletRequest request) {
        String userAgent = request.getHeader("User-Agent");
        return userAgent == null || userAgent.isBlank() ? null
            : (userAgent.length() > 300 ? userAgent.substring(0, 300) : userAgent);
    }

    public record SessionIssue(String rawRefreshToken, AppUser user) {
    }
}

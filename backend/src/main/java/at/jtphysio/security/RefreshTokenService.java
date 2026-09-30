package at.jtphysio.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.DefaultTransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.UserPermissionOverrideRepository;
import jakarta.servlet.http.HttpServletRequest;

@Service
public class RefreshTokenService {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserSessionRepository sessionRepository;
    private final AppUserRepository appUserRepository;
    private final UserPermissionOverrideRepository overrideRepository;
    private final MfaService mfa;
    private final long refreshDays;
    private final boolean pilot;
    private final TransactionTemplate requiresNewTx;

    public RefreshTokenService(UserSessionRepository sessionRepository,
                               AppUserRepository appUserRepository,
                               UserPermissionOverrideRepository overrideRepository,
                               @Value("${app.jwt.refresh-days}") long refreshDays,
                               PlatformTransactionManager transactionManager, MfaService mfa,
                               @Value("${app.pilot.enabled:false}") boolean pilot) {
        this.mfa = mfa;
        this.pilot = pilot;
        this.sessionRepository = sessionRepository;
        this.appUserRepository = appUserRepository;
        this.overrideRepository = overrideRepository;
        this.refreshDays = refreshDays;
        DefaultTransactionDefinition def = new DefaultTransactionDefinition();
        def.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.requiresNewTx = new TransactionTemplate(transactionManager, def);
    }

    @Transactional
    public SessionIssue issue(AppUserPrincipal principal, HttpServletRequest request) {
        return issue(principal, request, null);
    }

    @Transactional
    public SessionIssue issue(AppUserPrincipal principal, HttpServletRequest request, String mfaKeyId) {
        AppUser user = appUserRepository.findById(principal.getId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer nicht gefunden"));
        String raw = randomToken();
        UserSession created = new UserSession(user, hash(raw), userAgent(request), sessionExpiry());
        created.setMfaKeyId(mfaKeyId);
        sessionRepository.save(created);
        return new SessionIssue(raw, user, mfaKeyId);
    }

    @Transactional
    public SessionIssue rotate(String rawRefreshToken, HttpServletRequest request) {
        String hashed = hash(rawRefreshToken);
        UserSession presented = sessionRepository.findByRefreshTokenHash(hashed).orElse(null);
        if (presented == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                "Sitzung ungueltig oder abgelaufen");
        }
        if (!presented.isActive(LocalDateTime.now())) {
            // Reuse eines bereits rotierten/abgelaufenen Refresh-Tokens deutet auf
            // Token-Diebstahl hin: sicherheitshalber alle aktiven Sitzungen des
            // betroffenen Benutzers widerrufen (keine stillen Wiederholungen).
            // Eigene REQUIRES_NEW-Transaktion: die anschliessende 401-Exception
            // rollt die aeussere Transaktion zurueck, der Widerruf muss bleiben.
            Long userId = presented.getAppUser().getId();
            requiresNewTx.executeWithoutResult(s -> revokeAllActiveSessions(userId));
            log.warn("Refresh-Token-Reuse erkannt, alle Sitzungen widerrufen (userId={})", userId);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                "Sitzung ungueltig oder abgelaufen");
        }
        UserSession session = presented;
        session.revoke();
        sessionRepository.save(session);

        AppUser user = appUserRepository.findById(session.getAppUser().getId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer nicht gefunden"));
        if (!user.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Benutzer deaktiviert");
        }
        if (!mfa.acceptsSession(user.getUsername(), user.getRole().name(), session.getMfaKeyId()))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Erneute Anmeldung mit Sicherheitscode erforderlich");
        String raw = randomToken();
        UserSession created = new UserSession(user, hash(raw), userAgent(request), sessionExpiry());
        created.setMfaKeyId(session.getMfaKeyId());
        sessionRepository.save(created);
        return new SessionIssue(raw, user, session.getMfaKeyId());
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

    private void revokeAllActiveSessions(Long appUserId) {
        sessionRepository.findByAppUserIdAndRevokedAtIsNullAndExpiresAtAfter(appUserId, LocalDateTime.now())
            .forEach(session -> {
                session.revoke();
                sessionRepository.save(session);
            });
    }

    public AppUserPrincipal toPrincipal(AppUser user) {
        java.util.Map<AppPermission, Boolean> overrides = new java.util.EnumMap<>(AppPermission.class);
        overrideRepository.findByUserId(user.getId())
            .forEach(o -> overrides.put(o.getPermission(), o.isGranted()));
        return AppUserPrincipal.from(user, overrides);
    }

    private LocalDateTime sessionExpiry() {
        return pilot ? LocalDateTime.now().plusMinutes(15) : LocalDateTime.now().plusDays(refreshDays);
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

    public record SessionIssue(String rawRefreshToken, AppUser user, String mfaKeyId) {
    }
}

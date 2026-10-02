package at.jtphysio.security;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.UserManagementService;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final MfaService mfa;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final AuthCookies authCookies;
    private final SecurityService securityService;
    private final ApplicationEventPublisher eventPublisher;
    private final UserManagementService userManagementService;
    private final RevokedJwtStore revokedJwtStore;
    private final PermissionService permissionService;
    private final AppUserRepository appUserRepository;

    public AuthController(AuthenticationManager authenticationManager,
                            JwtService jwtService,
                            RefreshTokenService refreshTokenService,
                            AuthCookies authCookies,
                            SecurityService securityService,
                            ApplicationEventPublisher eventPublisher,
                            UserManagementService userManagementService,
                            RevokedJwtStore revokedJwtStore,
                            PermissionService permissionService,
                            AppUserRepository appUserRepository, MfaService mfa) {
        this.mfa = mfa;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
        this.refreshTokenService = refreshTokenService;
        this.authCookies = authCookies;
        this.securityService = securityService;
        this.eventPublisher = eventPublisher;
        this.userManagementService = userManagementService;
        this.revokedJwtStore = revokedJwtStore;
        this.permissionService = permissionService;
        this.appUserRepository = appUserRepository;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest httpRequest,
                               HttpServletResponse response) {
        try {
            Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.username(), request.password()));
            AppUserPrincipal principal = (AppUserPrincipal) authentication.getPrincipal();

            String mfaKeyId = mfa.verify(principal, request.otp());
            String accessToken = jwtService.generateToken(principal.getUsername(), principal.getRole().name(), mfaKeyId);
            RefreshTokenService.SessionIssue session = refreshTokenService.issue(principal, httpRequest, mfaKeyId);
            setCookies(response, accessToken, session.rawRefreshToken());

            eventPublisher.publishEvent(new AuditEvent(
                principal.getOrganisationId(), principal.getUsername(), AuditActions.LOGIN,
                "AUTH", null, null, null, null,
                "Login erfolgreich (username=" + principal.getUsername() + ")"));

            return toMeta(principal);
        } catch (AuthenticationException e) {
            auditFailedLogin(request.username());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Ungueltige Anmeldedaten");
        }
    }

    /**
     * Protokolliert eine fehlgeschlagene Anmeldung als {@code LOGIN_FAILED}-Event —
     * aber nur, wenn der Benutzername einer bekannten Organisation zugeordnet werden
     * kann. Unbekannte Benutzernamen erzeugen bewusst kein Event (keine
     * organisationsübergreifenden Rückschlüsse, kein User-Enumeration-Orakel im
     * Audit-Log fremder Mandanten). Schlägt niemals fehl (fail-safe).
     */
    private void auditFailedLogin(String username) {
        try {
            if (username == null || username.isBlank()) {
                return;
            }
            appUserRepository.findByUsername(username.trim()).ifPresent(user -> eventPublisher
                .publishEvent(new AuditEvent(user.getOrganisation().getId(), username.trim(),
                    AuditActions.LOGIN_FAILED, "AUTH", null, null, null, null,
                    "Login fehlgeschlagen (username=" + username.trim() + ")")));
        } catch (RuntimeException e) {
            log.warn("LOGIN_FAILED-Audit konnte nicht gespeichert werden", e);
        }
    }

    @PostMapping("/refresh")
    public LoginResponse refresh(HttpServletRequest request, HttpServletResponse response) {
        String rawRefresh = readCookie(request, AuthCookies.REFRESH_COOKIE);
        if (rawRefresh == null || rawRefresh.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Keine gueltige Sitzung");
        }
        RefreshTokenService.SessionIssue session = refreshTokenService.rotate(rawRefresh, request);
        AppUserPrincipal principal = refreshTokenService.toPrincipal(session.user());
        String accessToken = jwtService.generateToken(principal.getUsername(), principal.getRole().name(), session.mfaKeyId());
        setCookies(response, accessToken, session.rawRefreshToken());
        return toMeta(principal);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        String rawRefresh = readCookie(request, AuthCookies.REFRESH_COOKIE);
        refreshTokenService.revoke(rawRefresh);
        revokeCurrentAccessToken(request);
        authCookies.clear().forEach(value -> response.addHeader(HttpHeaders.SET_COOKIE, value));
    }

    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("isAuthenticated()")
    public void changePassword(@Valid @RequestBody ChangePasswordRequest request,
                                  HttpServletRequest httpRequest, HttpServletResponse response) {
        userManagementService.changePassword(securityService.username(),
            request.currentPassword(), request.newPassword());
        revokeCurrentAccessToken(httpRequest);
    }

    private void revokeCurrentAccessToken(HttpServletRequest request) {
        String token = readCookie(request, AuthCookies.ACCESS_COOKIE);
        if (token != null) {
            try {
                String jti = jwtService.extractJti(token);
                java.time.Instant expiresAt = jwtService.extractExpiration(token).toInstant();
                revokedJwtStore.revoke(jti, expiresAt);
            } catch (JwtException | IllegalArgumentException ignored) {
                /* Token ungültig — nichts zu widerrufen */
            }
        }
    }

    @GetMapping("/me")
    @PreAuthorize("isAuthenticated()")
    public LoginResponse me() {
        return toMeta(securityService.principal());
    }

    private void setCookies(HttpServletResponse response, String accessToken, String refreshToken) {
        authCookies.forLogin(accessToken, refreshToken)
            .forEach(value -> response.addHeader(HttpHeaders.SET_COOKIE, value));
    }

    private String readCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private LoginResponse toMeta(AppUserPrincipal principal) {
        return new LoginResponse(principal.getUsername(), principal.getDisplayName(),
            principal.getRole().name(), principal.getOrganisationName(),
            permissionService.effectivePermissionNames(principal));
    }

    public record LoginRequest(
        @NotBlank(message = "Benutzername darf nicht leer sein")
        @Size(max = 100, message = "Benutzername zu lang")
        String username,

        @NotBlank(message = "Passwort darf nicht leer sein")
        @Size(max = 200, message = "Passwort zu lang")
        String password,
        @Size(max = 6) String otp) {
    }

    public record LoginResponse(String username, String displayName, String role, String organisation,
                                       java.util.Set<String> permissions) {
    }

    public record ChangePasswordRequest(
        @NotBlank(message = "Aktuelles Passwort darf nicht leer sein")
        String currentPassword,

        @NotBlank(message = "Neues Passwort darf nicht leer sein")
        @Size(min = 8, max = 200, message = "Neues Passwort muss 8 bis 200 Zeichen haben")
        String newPassword) {
    }
}


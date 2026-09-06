package at.jtphysio.security;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.user.AppUserPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final ApplicationEventPublisher eventPublisher;

    public AuthController(AuthenticationManager authenticationManager,
                          JwtService jwtService,
                          ApplicationEventPublisher eventPublisher) {
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
        this.eventPublisher = eventPublisher;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        try {
            Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.username(), request.password()));
            AppUserPrincipal principal = (AppUserPrincipal) authentication.getPrincipal();
            String token = jwtService.generateToken(principal.getUsername(), principal.getRole().name());

            eventPublisher.publishEvent(new AuditEvent(
                principal.getOrganisationId(), principal.getUsername(), AuditActions.LOGIN,
                "AUTH", null, null, null, null,
                "Login erfolgreich (" + principal.getDisplayName() + ")"));

            return new LoginResponse(token, principal.getUsername(), principal.getDisplayName(),
                principal.getRole().name(), principal.getOrganisationName());
        } catch (AuthenticationException e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Ungueltige Anmeldedaten");
        }
    }

    public record LoginRequest(
        @NotBlank(message = "Benutzername darf nicht leer sein")
        @Size(max = 100, message = "Benutzername zu lang")
        String username,

        @NotBlank(message = "Passwort darf nicht leer sein")
        @Size(max = 200, message = "Passwort zu lang")
        String password) {
    }

    public record LoginResponse(String token, String username, String displayName,
                                String role, String organisation) {
    }
}

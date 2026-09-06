package at.jtphysio.security;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import at.jtphysio.user.AppUserPrincipal;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;

    public AuthController(AuthenticationManager authenticationManager, JwtService jwtService) {
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        try {
            Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.username(), request.password()));
            AppUserPrincipal principal = (AppUserPrincipal) authentication.getPrincipal();
            String token = jwtService.generateToken(principal.getUsername(), principal.getRole().name());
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

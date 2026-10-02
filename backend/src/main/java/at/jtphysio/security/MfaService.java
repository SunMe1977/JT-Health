package at.jtphysio.security;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.user.AppUserPrincipal;

@Service
public class MfaService {
    private final boolean required;
    private final Map<String, String> secrets;
    private final JdbcTemplate jdbc;

    public MfaService(@Value("${app.mfa.admin-required:false}") boolean required,
                      @Value("${app.mfa.secrets-file:}") String file,
                      ObjectMapper mapper, JdbcTemplate jdbc) {
        this.required = required;
        this.jdbc = jdbc;
        try {
            secrets = file.isBlank() ? Map.of() : Map.copyOf(mapper.readValue(Path.of(file).toFile(), new TypeReference<Map<String, String>>() {}));
            secrets.values().forEach(Totp::decode);
            if (required && secrets.isEmpty()) throw new IllegalStateException("MFA provisioning file is empty");
        } catch (Exception e) { throw new IllegalStateException("MFA provisioning file missing or invalid"); }
    }

    public boolean isProvisioned(String username) { return secrets.containsKey(username); }

    public boolean requires(String username, String role) {
        return secrets.containsKey(username) || (required && "ADMIN".equals(role));
    }

    public boolean acceptsSession(String username, String role, String keyId) {
        return !requires(username, role) || (keyId != null && keyId.equals(keyId(username)));
    }

    private String keyId(String username) {
        String secret = secrets.get(username);
        if (secret == null) return null;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest((username + ":" + secret).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException(e); }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = BadCredentialsException.class)
    public String verify(AppUserPrincipal principal, String code) {
        if (!requires(principal.getUsername(), principal.getRole().name())) return null;
        java.time.LocalDateTime attempted = java.time.LocalDateTime.now(java.time.ZoneOffset.UTC);
        if (jdbc.update("UPDATE app_user SET mfa_next_attempt_at=? WHERE id=? AND (mfa_next_attempt_at IS NULL OR mfa_next_attempt_at<=?)",
                attempted.plusSeconds(5), principal.getId(), attempted) != 1) throw rejected();
        String secret = secrets.get(principal.getUsername());
        if (secret == null || code == null || !code.matches("[0-9]{6}")) throw rejected();
        byte[] key = Totp.decode(secret);
        long now = Instant.now().getEpochSecond() / 30;
        long matched = -1;
        for (long step = now - 1; step <= now + 1; step++) {
            if (MessageDigest.isEqual(Totp.code(key, step, 6).getBytes(StandardCharsets.US_ASCII),
                                      code.getBytes(StandardCharsets.US_ASCII))) matched = step;
        }
        if (matched < 0) throw rejected();
        // Atomic, persistent replay protection across processes and restarts.
        int updated = jdbc.update("UPDATE app_user SET mfa_last_step=? WHERE id=? AND (mfa_last_step IS NULL OR mfa_last_step<?)",
            matched, principal.getId(), matched);
        if (updated != 1) throw rejected();
        return keyId(principal.getUsername());
    }
    private BadCredentialsException rejected() { return new BadCredentialsException("Ungueltige Anmeldedaten oder Sicherheitscode"); }
}

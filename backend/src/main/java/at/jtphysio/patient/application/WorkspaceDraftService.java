package at.jtphysio.patient.application;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.ObjectMapper;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.security.SecurityService;

/** Private, short-lived workspace state. Never emitted into audit/log content. */
@Service
public class WorkspaceDraftService {
    private static final String PREFIX = "jt-health:note-draft:";
    private static final Pattern KEY = Pattern.compile("^(\\[.*\\])(?::source|:generation|:branch:[0-9a-fA-F-]{36})?$");
    private final JdbcTemplate jdbc;
    private final PatientRepository patients;
    private final ObjectMapper mapper;
    private final SecurityService security;

    public WorkspaceDraftService(JdbcTemplate jdbc, PatientRepository patients, ObjectMapper mapper, SecurityService security) {
        this.jdbc = jdbc;
        this.patients = patients;
        this.mapper = mapper;
        this.security = security;
    }

    public record Entry(String key, String content, String revision) {}

    public List<Entry> list() {
        var user = security.principal();
        return jdbc.query("SELECT d.draft_key,d.content,d.revision FROM workspace_draft d JOIN patient p ON p.id=d.patient_id "
            + "WHERE d.user_id=? AND p.organisation_id=? AND d.expires_at>?",
            (rs, row) -> new Entry(rs.getString(1), rs.getString(2), rs.getString(3)),
            user.getId(), user.getOrganisationId(), Timestamp.from(Instant.now()));
    }

    @Transactional
    public Entry save(String key, String content, String expectedRevision) {
        var user = security.principal();
        long patientId = patientId(user, key);
        if (content != null) {
            try {
                if (!mapper.readTree(content).isObject()) throw new IllegalArgumentException();
            } catch (Exception error) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Entwurf muss ein JSON-Objekt sein");
            }
        }
        // Serialize quota checks and writes for this owner; a patient lock also excludes concurrent purge.
        jdbc.queryForObject("SELECT id FROM app_user WHERE id=? FOR UPDATE", Long.class, user.getId());
        patients.lockForNote(patientId, user.getOrganisationId())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
        jdbc.update("DELETE FROM workspace_draft WHERE user_id=? AND expires_at<=?", user.getId(), Timestamp.from(Instant.now()));
        List<String> current = jdbc.query("SELECT revision FROM workspace_draft WHERE user_id=? AND draft_key=?",
            (rs, row) -> rs.getString(1), user.getId(), key);
        String actual = current.isEmpty() ? null : current.getFirst();
        if (!java.util.Objects.equals(actual, expectedRevision))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Entwurf wurde in einem anderen Fenster geändert. Eigene Fassung bleibt im geöffneten Fenster.");
        String revision = UUID.randomUUID().toString();
        Timestamp expiry = Timestamp.from(Instant.now().plus(24, ChronoUnit.HOURS));
        if (content != null) {
            Integer active = jdbc.queryForObject("SELECT COUNT(*) FROM workspace_draft WHERE user_id=? AND content IS NOT NULL AND draft_key<>?", Integer.class, user.getId(), key);
            if (active != null && active >= 256)
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Zu viele private Entwürfe. Nicht benötigte Fassungen entfernen.");
        }
        if (current.isEmpty()) {
            if (content == null) return new Entry(key, null, null);
            Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM workspace_draft WHERE user_id=?", Integer.class, user.getId());
            if (count != null && count >= 2048)
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Tageslimit für private Entwurfsfassungen erreicht.");
            jdbc.update("INSERT INTO workspace_draft(user_id,patient_id,draft_key,content,revision,expires_at) VALUES (?,?,?,?,?,?)",
                user.getId(), patientId, key, content, revision, expiry);
        } else {
            jdbc.update("UPDATE workspace_draft SET content=?,revision=?,expires_at=? WHERE user_id=? AND draft_key=?",
                content, revision, expiry, user.getId(), key);
        }
        return new Entry(key, content, revision);
    }

    private long patientId(AppUserPrincipal user, String key) {
        try {
            if (!key.startsWith(PREFIX)) throw new IllegalArgumentException();
            var match = KEY.matcher(key.substring(PREFIX.length()));
            if (!match.matches()) throw new IllegalArgumentException();
            var tuple = mapper.readTree(match.group(1));
            if (!tuple.isArray() || tuple.size() != 3 || !tuple.get(0).isTextual() || !tuple.get(1).isTextual()
                || !tuple.get(0).asText().equals(user.getOrganisationName()) || !tuple.get(1).asText().equals(user.getUsername())
                || !tuple.get(2).isIntegralNumber() || !tuple.get(2).canConvertToLong() || tuple.get(2).asLong() <= 0)
                throw new IllegalArgumentException();
            return tuple.get(2).asLong();
        } catch (Exception error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ungültiger Entwurfsschlüssel");
        }
    }

    @Scheduled(fixedDelay = 60000)
    public void purgeExpired() {
        jdbc.update("DELETE FROM workspace_draft WHERE expires_at<=?", Timestamp.from(Instant.now()));
    }
}

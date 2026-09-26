package at.jtphysio.admin.application;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Letzte Aktivität je Benutzer (für die Admin-Benutzerliste).
 *
 * <p>Bewusst als direkte SQL-Abfrage auf {@code audit_log} statt über das
 * Audit-Modul: {@code admin -> audit} würde mit den bestehenden Kanten
 * {@code audit -> patient -> admin} einen Paketzyklus bilden
 * ({@code ArchitectureTest.modulesAreFreeOfCycles}). Nur lesend, keine
 * Audit-Schreiblogik dupliziert.
 */
@Service
public class UserActivityService {

    private final JdbcTemplate jdbcTemplate;

    public UserActivityService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional(readOnly = true)
    public Map<String, LocalDateTime> lastActivities(Long organisationId) {
        Map<String, LocalDateTime> result = new HashMap<>();
        jdbcTemplate.query(
            "select actor, max(created_at) as last_activity from audit_log"
                + " where organisation_id = ? group by actor",
            rs -> {
                java.sql.Timestamp ts = rs.getTimestamp("last_activity");
                if (rs.getString("actor") != null && ts != null) {
                    result.put(rs.getString("actor"), ts.toLocalDateTime());
                }
            },
            organisationId);
        return result;
    }
}

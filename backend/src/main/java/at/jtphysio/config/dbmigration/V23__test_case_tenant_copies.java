package at.jtphysio.config.dbmigration;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.stereotype.Component;

/**
 * V23: Testfall-Kopien je Organisation (zweiter Teil der Mandantentrennung,
 * siehe V22). Java statt SQL, weil der auto-generierte Unique-Name auf
 * {@code test_key} je Datenbank anders lautet (H2: {@code CONSTRAINT_<n>},
 * Postgres: {@code prompt_test_case_test_key_key}) und daher nicht portabel
 * per SQL droppbar ist. Ablauf:
 * <ol>
 *   <li>Globalen Unique-Index/Constraint auf {@code test_key} per
 *   {@link DatabaseMetaData} finden und droppen.</li>
 *   <li>Je Organisation eine Kopie der Seed-Testfaelle anlegen
 *   (Originale gehoeren seit V22 der aeltesten Organisation).</li>
 *   <li>Evaluations-Verweise auf die Testfall-Kopie der eigenen
 *   Organisation umbiegen.</li>
 *   <li>Neue Eindeutigkeit {@code (organisation_id, test_key)} anlegen.</li>
 * </ol>
 * Reine JDBC-Migration ohne Fachklassen (Architektur-Regeln bleiben
 * unberuehrt). Frische Installationen ohne Organisationen sind No-Ops.
 */
@Component
public class V23__test_case_tenant_copies extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();
        dropGlobalTestKeyUnique(connection);
        try (Statement statement = connection.createStatement()) {
            statement.executeUpdate(
                "INSERT INTO prompt_test_case (test_key, title, input_notes, expected_output,"
                    + " organisation_id, created_at)"
                    + " SELECT t.test_key, t.title, t.input_notes, t.expected_output, o.id, t.created_at"
                    + " FROM prompt_test_case t CROSS JOIN organisation o"
                    + " WHERE t.organisation_id IS NOT NULL AND o.id <> t.organisation_id");
            statement.executeUpdate(
                "UPDATE prompt_evaluation e SET test_case_id = ("
                    + " SELECT c.id FROM prompt_test_case c, prompt_test_case o"
                    + " WHERE o.id = e.test_case_id"
                    + " AND c.organisation_id = e.organisation_id AND c.test_key = o.test_key"
                    + ") WHERE EXISTS ("
                    + " SELECT 1 FROM prompt_test_case c, prompt_test_case o"
                    + " WHERE o.id = e.test_case_id"
                    + " AND c.organisation_id = e.organisation_id AND c.test_key = o.test_key"
                    + " AND c.id <> o.id)");
            statement.executeUpdate(
                "ALTER TABLE prompt_test_case ADD CONSTRAINT uq_test_case_org_key"
                    + " UNIQUE (organisation_id, test_key)");
        }
    }

    /**
     * Findet den globalen Unique-Constraint auf {@code test_key} (genau eine
     * Spalte) und droppt ihn. PK auf {@code id} und zusammengesetzte
     * Constraints bleiben unangetastet. Abfrage ueber INFORMATION_SCHEMA
     * (SQL-Standard, H2 wie Postgres); Gross-/Kleinschreibung wird
     * normalisiert.
     */
    private void dropGlobalTestKeyUnique(Connection connection) throws Exception {
        String constraint = findGlobalTestKeyUnique(connection);
        if (constraint == null) {
            // Bereits migriert (z. B. Repair-Lauf) oder manuell bereinigt.
            return;
        }
        try (Statement statement = connection.createStatement()) {
            statement.execute("ALTER TABLE prompt_test_case DROP CONSTRAINT " + constraint);
        }
        if (findGlobalTestKeyUnique(connection) != null) {
            throw new IllegalStateException(
                "V23: Globaler Unique-Constraint auf prompt_test_case.test_key"
                    + " konnte nicht entfernt werden");
        }
    }

    private String findGlobalTestKeyUnique(Connection connection) throws SQLException {
        String sql = "SELECT tc.CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc"
            + " JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu"
            + " ON kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME"
            + " AND UPPER(kcu.TABLE_NAME) = UPPER(tc.TABLE_NAME)"
            + " WHERE UPPER(tc.TABLE_NAME) = 'PROMPT_TEST_CASE'"
            + " AND UPPER(tc.CONSTRAINT_TYPE) = 'UNIQUE'"
            + " GROUP BY tc.CONSTRAINT_NAME"
            + " HAVING COUNT(*) = 1 AND MAX(UPPER(kcu.COLUMN_NAME)) = 'TEST_KEY'";
        List<String> matches = new ArrayList<>();
        try (Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery(sql)) {
            while (rs.next()) {
                matches.add(rs.getString(1));
            }
        }
        if (matches.size() > 1) {
            throw new IllegalStateException(
                "V23: Mehrere Unique-Constraints auf prompt_test_case.test_key gefunden: " + matches);
        }
        return matches.isEmpty() ? null : matches.get(0);
    }
}

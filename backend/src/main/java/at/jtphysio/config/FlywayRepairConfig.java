package at.jtphysio.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Optionaler Flyway-Repair vor der Migration.
 *
 * Hintergrund: Wurde eine bereits angewendete Migration nachtraeglich
 * geaendert (z. B. Demo-Seed ueberarbeitet), schlaegt Flyway-Validate mit
 * "Migration checksum mismatch" fehl und das Backend startet nicht mehr.
 * Mit {@code app.flyway.repair=true} (Env: {@code FLYWAY_REPAIR=true})
 * werden zuerst die Pruefsummen in {@code flyway_schema_history}
 * korrigiert ({@code repair()}) und danach normal migriert. Nutzerdaten
 * bleiben erhalten – im Gegensatz zu {@code docker compose down -v}.
 *
 * Standard: deaktiviert. Einmalig aktivieren via
 * {@code ./start.sh --repair-flyway}.
 */
@Configuration
@ConditionalOnProperty(name = "app.flyway.repair", havingValue = "true", matchIfMissing = false)
public class FlywayRepairConfig {

  @Bean
  public FlywayMigrationStrategy repairThenMigrateStrategy() {
    return flyway -> {
      flyway.repair();
      flyway.migrate();
    };
  }
}

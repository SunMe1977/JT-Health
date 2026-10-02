package at.jtphysio.security;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** A pilot cannot silently start with legacy demo data or disabled safeguards. */
@Component
@Order(1)
public class PilotReadinessGuard implements ApplicationRunner {
    private final Environment env;
    private final JdbcTemplate jdbc;
    private final MfaService mfa;
    public PilotReadinessGuard(Environment env, JdbcTemplate jdbc, MfaService mfa) {
        this.env = env; this.jdbc = jdbc; this.mfa = mfa;
    }
    @Override public void run(ApplicationArguments args) {
        if (!env.getProperty("app.pilot.enabled", Boolean.class, false)) return;
        if (!"production".equals(env.getProperty("app.environment")) ||
            !env.getProperty("app.mfa.admin-required", Boolean.class, false) ||
            env.getProperty("app.flyway.repair", Boolean.class, false) ||
            env.getProperty("spring.flyway.out-of-order", Boolean.class, false))
            throw new IllegalStateException("Pilot requires production mode, administrator MFA and normal Flyway validation");
        Integer demo = jdbc.queryForObject("SELECT COUNT(*) FROM flyway_schema_history WHERE version IN ('4.1','6.1') AND success=true", Integer.class);
        if (demo != null && demo > 0) throw new IllegalStateException("Pilot requires a separate database without demo migrations");
        for (String username : jdbc.queryForList("SELECT username FROM app_user WHERE role='ADMIN' AND enabled=true", String.class)) {
            if (!mfa.isProvisioned(username)) throw new IllegalStateException("Provision MFA for every enabled administrator before starting the pilot");
        }
        String bootstrap = env.getProperty("bootstrap.admin-username", "admin");
        if (!mfa.isProvisioned(bootstrap)) throw new IllegalStateException("Provision bootstrap administrator MFA before starting the pilot");
    }
}

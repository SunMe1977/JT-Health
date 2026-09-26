package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.RolePermissions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

/**
 * Unit-Matrix für {@link RolePermissions} + {@link PermissionService}.
 * Spiegelt die Doku-Matrix (docs/SECURITY-PERMISSIONS.md) als ausführbarer Vertrag.
 */
@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:perms;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PermissionServiceTest {

    @Autowired
    private PermissionService permissionService;

    @Autowired
    private AppUserRepository appUserRepository;

    private UsernamePasswordAuthenticationToken auth(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities());
    }

    @Test
    void adminHatAllePermissionsAusserEigenaktivitaet() {
        for (AppPermission perm : AppPermission.values()) {
            if (perm == AppPermission.ACTIVITY_READ_SELF) {
                // Bestand: GET /api/audit/my-activity ist hasAnyRole('THERAPIST','MITARBEITER') → ADMIN 403.
                // ADMIN nutzt stattdessen den organisationsweiten Audit-Log.
                assertThat(permissionService.has(auth("admin"), perm))
                    .as("ADMIN sollte %s NICHT haben (nutzt AUDIT_READ)", perm)
                    .isFalse();
                continue;
            }
            assertThat(permissionService.has(auth("admin"), perm))
                .as("ADMIN sollte %s haben", perm)
                .isTrue();
        }
    }

    @Test
    void therapeutFachrechteAberKeinAdmin() {
        var auth = auth("therapeut");
        // Fachlich erlaubt:
        assertThat(permissionService.has(auth, AppPermission.PATIENT_READ)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.PATIENT_CREATE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.PATIENT_UPDATE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.DOCUMENT_GENERATE_AI)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.AI_DOCUMENT_GENERATE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.DOCUMENT_APPROVE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.NOTE_CREATE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.COMMUNICATION_SEND)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.ACTIVITY_READ_SELF)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.AI_MODEL_READ)).isTrue();
        // Organisatorisch gesperrt:
        assertThat(permissionService.has(auth, AppPermission.AUDIT_READ)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.ACTIVITY_READ_ORGANISATION)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.USER_READ)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.USER_CREATE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.USER_ROLE_ASSIGN)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AI_PROVIDER_MANAGE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AI_PROMPT_MANAGE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AI_EVALUATION_RUN)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.CONSENT_MANAGE)).isFalse();
    }

    @Test
    void mitarbeiterNurBasisRechte() {
        var auth = auth("mitarbeiter");
        assertThat(permissionService.has(auth, AppPermission.PATIENT_READ)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.DOCUMENT_READ)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.APPOINTMENT_CREATE)).isTrue();
        assertThat(permissionService.has(auth, AppPermission.ACTIVITY_READ_SELF)).isTrue();
        // Gesperrt:
        assertThat(permissionService.has(auth, AppPermission.PATIENT_CREATE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.PATIENT_UPDATE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.PATIENT_ARCHIVE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.NOTE_CREATE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.DOCUMENT_GENERATE_AI)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.DOCUMENT_APPROVE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.COMMUNICATION_CREATE)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.COMMUNICATION_SEND)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AUDIT_READ)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.USER_READ)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AI_MODEL_READ)).isFalse();
        assertThat(permissionService.has(auth, AppPermission.AI_PROVIDER_MANAGE)).isFalse();
    }

    @Test
    void unbekanntePermissionFailClosed() {
        assertThat(permissionService.hasByName(auth("admin"), "GIBT_ES_NICHT")).isFalse();
        assertThat(permissionService.hasByName(auth("admin"), null)).isFalse();
        assertThat(permissionService.hasByName(auth("admin"), "")).isFalse();
        assertThat(permissionService.has(null, AppPermission.PATIENT_READ)).isFalse();
    }

    @Test
    void authoritiesEnthaltenRolleUndPermissions() {
        AppUserPrincipal therapeut = AppUserPrincipal.from(
            appUserRepository.findByUsername("therapeut").orElseThrow());
        var names = therapeut.getAuthorities().stream()
            .map(Object::toString).toList();
        assertThat(names).contains("ROLE_THERAPIST", "PERM_PATIENT_READ", "PERM_DOCUMENT_GENERATE_AI");
        assertThat(names).doesNotContain("PERM_AUDIT_READ");
    }
}

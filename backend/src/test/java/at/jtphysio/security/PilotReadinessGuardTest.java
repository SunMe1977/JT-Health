package at.jtphysio.security;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class PilotReadinessGuardTest {
 MockEnvironment env() { return new MockEnvironment().withProperty("app.pilot.enabled","true").withProperty("app.environment","production").withProperty("app.mfa.admin-required","true"); }
 @Test void refusesDisabledSafeguards() {
  var env=env().withProperty("app.mfa.admin-required","false");
  assertThatThrownBy(()->new PilotReadinessGuard(env,mock(JdbcTemplate.class),mock(MfaService.class)).run(null)).isInstanceOf(IllegalStateException.class);
 }
 @Test void refusesLegacyDemoDatabaseEvenWithoutDemoProfile() {
  var db=mock(JdbcTemplate.class);
  when(db.queryForObject(anyString(),eq(Integer.class))).thenReturn(2);
  assertThatThrownBy(()->new PilotReadinessGuard(env(),db,mock(MfaService.class)).run(null)).hasMessageContaining("without demo migrations");
 }
 @Test void refusesUnprovisionedAdministrators() {
  var db=mock(JdbcTemplate.class);
  when(db.queryForObject(anyString(),eq(Integer.class))).thenReturn(0);
  when(db.queryForList(anyString(),eq(String.class))).thenReturn(List.of("pilot-admin"));
  assertThatThrownBy(()->new PilotReadinessGuard(env(),db,mock(MfaService.class)).run(null)).hasMessageContaining("every enabled administrator");
 }
 @Test void acceptsCleanDatabaseWithProvisionedBootstrapAdmin() {
  var db=mock(JdbcTemplate.class);var mfa=mock(MfaService.class);
  when(db.queryForObject(anyString(),eq(Integer.class))).thenReturn(0);
  when(db.queryForList(anyString(),eq(String.class))).thenReturn(List.of());
  when(mfa.isProvisioned("admin")).thenReturn(true);
  assertThatCode(()->new PilotReadinessGuard(env(),db,mfa).run(null)).doesNotThrowAnyException();
 }
}

package at.jtphysio.security;

import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.mock.web.MockHttpServletRequest;
import at.jtphysio.user.AppUserRepository;
import jakarta.servlet.http.Cookie;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties={
 "spring.datasource.url=jdbc:h2:mem:mfa;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
 "app.mfa.admin-required=true", "app.mfa.secrets-file=src/test/resources/mfa-test.json",
 "app.ratelimit.login.enabled=false"})
class MfaApiTest {
 @Autowired MockMvc mvc;
 @Autowired JdbcTemplate jdbc;
 @Autowired JwtService jwt;
 @Autowired RefreshTokenService sessions;
 @Autowired AppUserRepository users;
 @Autowired MfaService mfa;
 @BeforeEach void resetReplay() { jdbc.update("UPDATE app_user SET mfa_last_step=NULL, mfa_next_attempt_at=NULL"); }
 String code() { return Totp.code(Totp.decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"), Instant.now().getEpochSecond()/30, 6); }
 MvcResult login(String code, int status) throws Exception {
  return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
    .content("{\"username\":\"admin\",\"password\":\"ai$7XeL$PWXsLcuPDM\",\"otp\":\""+code+"\"}"))
    .andExpect(status().is(status)).andReturn();
 }
 Cookie cookie(MvcResult result, String name) {
  String header=result.getResponse().getHeaders("Set-Cookie").stream().filter(s->s.startsWith(name+"=")).findFirst().orElseThrow();
  return new Cookie(name, header.substring(name.length()+1,header.indexOf(';')));
 }
 @Test void missingOrIncorrectCodeDoesNotIssueSession() throws Exception {
  assertThat(login("",401).getResponse().getHeaders("Set-Cookie")).isEmpty();
  jdbc.update("UPDATE app_user SET mfa_next_attempt_at=NULL");
  String bad = String.format("%06d",(Integer.parseInt(code())+123)%1000000);
  assertThat(login(bad,401).getResponse().getHeaders("Set-Cookie")).isEmpty();
 }
 @Test void perAccountThrottleSurvivesRejectedAttempt() throws Exception {
  login("",401);
  assertThat(jdbc.queryForObject("SELECT mfa_next_attempt_at FROM app_user WHERE username='admin'",java.sql.Timestamp.class)).isNotNull();
  login(code(),401);
 }
 @Test void validCodeWorksOnceAndRefreshPreservesMfa() throws Exception {
  String code=code();
  MvcResult first=login(code,200);
  mvc.perform(get("/api/auth/me").cookie(cookie(first,AuthCookies.ACCESS_COOKIE))).andExpect(status().isOk());
  jdbc.update("UPDATE app_user SET mfa_next_attempt_at=NULL");
  login(code,401);
  MvcResult rotated=mvc.perform(post("/api/auth/refresh").cookie(cookie(first,AuthCookies.REFRESH_COOKIE)))
    .andExpect(status().isOk()).andReturn();
  mvc.perform(get("/api/auth/me").cookie(cookie(rotated,AuthCookies.ACCESS_COOKIE))).andExpect(status().isOk());
 }
 @Test void legacyAdministratorAccessTokenCannotBypassMfa() throws Exception {
  mvc.perform(get("/api/auth/me").cookie(new Cookie(AuthCookies.ACCESS_COOKIE,jwt.generateToken("admin","ADMIN"))))
    .andExpect(status().isUnauthorized());
 }
 @Test void legacyAdministratorRefreshTokenCannotBypassMfa() throws Exception {
  var principal=sessions.toPrincipal(users.findByUsername("admin").orElseThrow());
  var legacy=sessions.issue(principal,new MockHttpServletRequest());
  mvc.perform(post("/api/auth/refresh").cookie(new Cookie(AuthCookies.REFRESH_COOKIE,legacy.rawRefreshToken())))
    .andExpect(status().isUnauthorized());
 }
 @Test void missingProvisioningAndRotatedKeysInvalidateSessions() {
  assertThat(mfa.acceptsSession("missing-admin","ADMIN","anything")).isFalse();
  assertThat(mfa.acceptsSession("admin","ADMIN","old-key-id")).isFalse();
 }
 @Test void nonAdministratorWithoutEnrollmentCanStillLogin() throws Exception {
  mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
    .content("{\"username\":\"therapeut\",\"password\":\"fz=yyXBVTQgikjfBE=\"}"))
    .andExpect(status().isOk());
 }
}

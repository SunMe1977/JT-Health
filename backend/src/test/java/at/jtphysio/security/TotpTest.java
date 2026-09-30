package at.jtphysio.security;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import static org.assertj.core.api.Assertions.*;
class TotpTest {
 // Independent published SHA-1 vectors, RFC 6238 Appendix B.
 @ParameterizedTest @CsvSource({"59,94287082","1111111109,07081804","1111111111,14050471","1234567890,89005924","2000000000,69279037","20000000000,65353130"})
 void matchesRfc6238(long seconds,String expected) {
  assertThat(Totp.code(Totp.decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"), seconds/30,8)).isEqualTo(expected);
 }
}

package at.jtphysio.security;

import java.nio.ByteBuffer;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 6238, SHA-1, 30 seconds. No keys or codes are logged. */
final class Totp {
    private Totp() {}
    static byte[] decode(String secret) {
        if (secret == null || !secret.matches("[A-Z2-7]{32}"))
            throw new IllegalArgumentException("MFA secret must be 160-bit unpadded Base32");
        byte[] out = new byte[20];
        int buffer = 0, bits = 0, index = 0;
        for (char c : secret.toCharArray()) {
            buffer = (buffer << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);
            bits += 5;
            if (bits >= 8) { bits -= 8; out[index++] = (byte) (buffer >> bits); }
        }
        return out;
    }
    static String code(byte[] key, long step, int digits) {
        if (digits != 6 && digits != 8) throw new IllegalArgumentException("digits");
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(key, "HmacSHA1"));
            byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
            int offset = hash[hash.length - 1] & 15;
            int value = ByteBuffer.wrap(hash, offset, 4).getInt() & 0x7fffffff;
            return String.format(Locale.ROOT, "%0" + digits + "d", value % (digits == 6 ? 1000000 : 100000000));
        } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException(e); }
    }
}

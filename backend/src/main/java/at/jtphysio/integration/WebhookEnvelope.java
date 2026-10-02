package at.jtphysio.integration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Signature contract for the local receiver test. Never reuses a staff/API token. */
public final class WebhookEnvelope {
    private WebhookEnvelope() {}
    public static String sign(String key,long timestamp,String body) {
        try {
            Mac mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            return "v1="+HexFormat.of().formatHex(mac.doFinal((timestamp+"."+body).getBytes(StandardCharsets.UTF_8)));
        } catch(Exception e) {throw new IllegalStateException("HMAC unavailable",e);}
    }
    public static boolean verify(String key,long timestamp,String body,String signature,Instant now) {
        if(signature==null || timestamp<now.getEpochSecond()-300 || timestamp>now.getEpochSecond()+30) return false;
        return MessageDigest.isEqual(sign(key,timestamp,body).getBytes(StandardCharsets.US_ASCII),signature.getBytes(StandardCharsets.US_ASCII));
    }
}

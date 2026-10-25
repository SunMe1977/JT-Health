package at.jtphysio.integration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/** Verifies exact wire bytes before any JSON parsing. No secret or payload is logged. */
final class ProviderSignature {
    private ProviderSignature() {}

    static String verify(String provider, String secret, byte[] body, HttpHeaders headers, Instant now) {
        try {
            switch (provider) {
                case "stripe" -> {
                    String header = required(headers, "Stripe-Signature");
                    String timestamp = null;
                    List<String> signatures = new ArrayList<>();
                    for (String part : header.split(",")) {
                        String[] pair = part.trim().split("=", 2);
                        if (pair.length != 2) continue;
                        if (pair[0].equals("t")) {
                            if (timestamp != null) throw new IllegalArgumentException();
                            timestamp = pair[1];
                        }
                        if (pair[0].equals("v1")) signatures.add(pair[1]);
                    }
                    fresh(timestamp, now);
                    byte[] expected = sign(secret.getBytes(StandardCharsets.UTF_8), timestamp + ".", body);
                    if (!matchesHex(expected, signatures)) throw new IllegalArgumentException();
                    return "";
                }
                case "cal-com" -> {
                    String signature = required(headers, "X-Cal-Signature-256");
                    if (signature.startsWith("sha256=")) signature = signature.substring(7);
                    if (!matchesHex(sign(secret.getBytes(StandardCharsets.UTF_8), "", body), List.of(signature)))
                        throw new IllegalArgumentException();
                    return "";
                }
                case "svix" -> {
                    String id = alias(headers, "svix-id", "webhook-id");
                    if (!id.matches("[A-Za-z0-9_-]{1,200}")) throw new IllegalArgumentException();
                    String timestamp = alias(headers, "svix-timestamp", "webhook-timestamp");
                    String signatures = alias(headers, "svix-signature", "webhook-signature");
                    fresh(timestamp, now);
                    byte[] key = Base64.getDecoder().decode(secret.startsWith("whsec_") ? secret.substring(6) : secret);
                    byte[] expected = sign(key, id + "." + timestamp + ".", body);
                    boolean matched = false;
                    for (String part : signatures.split(" ")) {
                        if (!part.startsWith("v1,")) continue;
                        try { matched |= MessageDigest.isEqual(expected, Base64.getDecoder().decode(part.substring(3))); }
                        catch (IllegalArgumentException ignored) { /* Another rotating key may match. */ }
                    }
                    if (!matched) throw new IllegalArgumentException();
                    return id;
                }
                default -> throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException e) {
            throw IntegrationService.error(HttpStatus.UNAUTHORIZED, "Webhook-Signatur ungültig oder abgelaufen");
        }
    }

    private static String required(HttpHeaders headers, String name) {
        var values = headers.get(name);
        if (values == null || values.size() != 1 || values.getFirst().length() > 4096 || values.getFirst().isBlank())
            throw new IllegalArgumentException();
        return values.getFirst();
    }
    private static String alias(HttpHeaders headers, String primary, String secondary) {
        String value = required(headers, headers.containsKey(primary) ? primary : secondary);
        if (headers.containsKey(primary) && headers.containsKey(secondary) && !value.equals(required(headers, secondary)))
            throw new IllegalArgumentException();
        return value;
    }
    private static void fresh(String value, Instant now) {
        if (value == null || !value.matches("[0-9]{1,12}")) throw new IllegalArgumentException();
        long timestamp = Long.parseLong(value);
        if (timestamp < now.getEpochSecond() - 300 || timestamp > now.getEpochSecond() + 300)
            throw new IllegalArgumentException();
    }
    private static boolean matchesHex(byte[] expected, List<String> values) {
        boolean matched = false;
        for (String value : values) {
            try { matched |= MessageDigest.isEqual(expected, HexFormat.of().parseHex(value)); }
            catch (IllegalArgumentException ignored) { /* Ignore malformed alternatives. */ }
        }
        return matched;
    }
    private static byte[] sign(byte[] key, String prefix, byte[] body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            mac.update(prefix.getBytes(StandardCharsets.UTF_8));
            return mac.doFinal(body);
        } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException("HMAC unavailable", e); }
    }
}

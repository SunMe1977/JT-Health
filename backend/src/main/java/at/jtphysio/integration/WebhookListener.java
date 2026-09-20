package at.jtphysio.integration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;

@Component
public class WebhookListener {

    private static final Logger log = LoggerFactory.getLogger(WebhookListener.class);

    private final String webhookUrl;
    private final RestClient restClient;

    public WebhookListener(@Value("${app.webhook.url:}") String webhookUrl) {
        this.webhookUrl = webhookUrl;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5_000);
        factory.setReadTimeout(10_000);
        this.restClient = RestClient.builder().requestFactory(factory).build();
    }

    @Async
    @EventListener
    public void onDocumentApproved(AuditEvent event) {
        if (webhookUrl == null || webhookUrl.isBlank()
                || !AuditActions.DOCUMENT_APPROVED.equals(event.action())) {
            return;
        }
        try {
            restClient.post()
                .uri(webhookUrl)
                .contentType(MediaType.APPLICATION_JSON)
                .body("""
                    {"event":"DOCUMENT_APPROVED","entityType":"DOCUMENTATION","entityId":%s}""".formatted(
                    event.entityId() == null ? "null" : event.entityId()))
                .retrieve()
                .toBodilessEntity();
        } catch (RuntimeException e) {
            log.warn("Webhook-Zustellung fehlgeschlagen nach {}", webhookUrl, e);
        }
    }
}

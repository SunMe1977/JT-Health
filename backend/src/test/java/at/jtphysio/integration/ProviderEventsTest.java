package at.jtphysio.integration;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.server.ResponseStatusException;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties="spring.datasource.url=jdbc:h2:mem:provider-events;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class ProviderEventsTest {
    @Autowired ProviderEventService service;
    @Autowired ConfigurableEnvironment environment;
    @Autowired MockMvc mvc;
    @Autowired AppUserRepository users;
    @Autowired JdbcTemplate db;
    @Autowired org.springframework.boot.test.web.client.TestRestTemplate http;
    private static final String SECRET="whsec_synthetic-test-secret-only-123456";
    private long org() { return users.findByUsername("admin").orElseThrow().getOrganisation().getId(); }
    private RequestPostProcessor as(String username) {
        var p=AppUserPrincipal.from(users.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p,null,p.getAuthorities()));
    }
    private ProviderEventService.Connection connection(String provider,String secret) {
        var c=service.create(org(),"test",new ProviderEventService.Create(provider,"synthetic test","test"));
        environment.getPropertySources().addFirst(new MapPropertySource(c.id(),Map.of(c.secretEnvironmentVariable(),secret)));
        return c;
    }
    private static String hmac(byte[] secret,String payload,boolean base64) throws Exception {
        Mac mac=Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(secret,"HmacSHA256"));
        byte[] signature=mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        return base64?Base64.getEncoder().encodeToString(signature):HexFormat.of().formatHex(signature);
    }
    private static HttpHeaders stripe(String body,long timestamp) throws Exception {
        HttpHeaders h=new HttpHeaders(); h.set("Stripe-Signature","t="+timestamp+",v1="+hmac(SECRET.getBytes(StandardCharsets.UTF_8),timestamp+"."+body,false)); return h;
    }
    private static String payload() {return "{\"id\":\"evt_"+UUID.randomUUID().toString().replace("-","")+"\",\"type\":\"payment_intent.succeeded\",\"livemode\":false,\"data\":{\"private\":\"not-stored\"}}";}

    @Test void versionedEndpointActuallyProcessesSignaturesOverHttp() throws Exception {
        var c=connection("stripe",SECRET); String body=payload();
        var headers=stripe(body,Instant.now().getEpochSecond());
        headers.setContentType(MediaType.APPLICATION_JSON);
        var result=http.postForEntity(c.endpoint(),new org.springframework.http.HttpEntity<>(body,headers),String.class);
        assertThat(result.getStatusCode().value()).isEqualTo(204);
        var rejected=http.postForEntity(c.endpoint(),new org.springframework.http.HttpEntity<>(body+" ",headers),String.class);
        assertThat(rejected.getStatusCode().value()).isEqualTo(401);
        assertThat(service.events(org()).stream().filter(e->e.connectionId().equals(c.id()))).hasSize(1);
    }
    @Test void signedStripeReceiptPersistsOnceThroughPublicRoute() throws Exception {
        var c=connection("stripe",SECRET); String body=payload(); var headers=stripe(body,Instant.now().getEpochSecond());
        for(int i=0;i<2;i++) mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).headers(headers).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNoContent());
        assertThat(service.events(org()).stream().filter(e->e.connectionId().equals(c.id()))).hasSize(1);
        mvc.perform(get("/api/integrations/provider-events").with(as("admin")))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("not-stored"))));
        mvc.perform(get("/api/integrations/provider-events/connections").with(as("admin")))
            .andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(SECRET))));
    }
    @Test void tamperingExpiryFutureAndWrongModeAreRejected() throws Exception {
        var c=connection("stripe",SECRET); String body=payload(); long now=Instant.now().getEpochSecond();
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).headers(stripe(body,now)).content(body+" ")).andExpect(status().isUnauthorized());
        for(long time:List.of(now-600,now+600)) mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).headers(stripe(body,time)).content(body)).andExpect(status().isUnauthorized());
        String live=body.replace("false","true");
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).headers(stripe(live,now)).content(live)).andExpect(status().isBadRequest());
        assertThat(service.events(org()).stream().filter(e->e.connectionId().equals(c.id()))).isEmpty();
    }
    @Test void secretsFailClosedAndDisablingStopsDelivery() throws Exception {
        var c=service.create(org(),"test",new ProviderEventService.Create("stripe","not configured","test"));
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).content(payload())).andExpect(status().isServiceUnavailable());
        var ready=connection("stripe",SECRET); String body=payload();
        service.disable(org(),"test",ready.id());
        mvc.perform(post(ready.endpoint().replace("/api/v1/","/api/")).headers(stripe(body,Instant.now().getEpochSecond())).content(body)).andExpect(status().isNotFound());
    }
    @Test void tenantAndPermissionBoundariesAreEnforced() throws Exception {
        var c=connection("stripe",SECRET);
        long other=db.queryForObject("SELECT MIN(id) FROM organisation WHERE id<>?",Long.class,org());
        assertThat(service.connections(other)).noneMatch(item->item.id().equals(c.id()));
        assertThatThrownBy(()->service.disable(other,"test",c.id())).isInstanceOf(ResponseStatusException.class);
        mvc.perform(get("/api/integrations/provider-events")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/integrations/provider-events").with(as("therapeut"))).andExpect(status().isForbidden());
        mvc.perform(post("/api/integrations/provider-events/connections").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON).content("{\"provider\":\"stripe\",\"name\":\"test\",\"mode\":\"test\"}")).andExpect(status().isForbidden());
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).content(new byte[262145])).andExpect(status().isPayloadTooLarge());
    }
    @Test void calcomSignsExactBodyAndDeduplicatesIt() throws Exception {
        var c=connection("cal-com",SECRET);
        String body="{\"triggerEvent\":\"BOOKING_CREATED\",\"payload\":{\"uid\":\"synthetic\"}}";
        String signature=hmac(SECRET.getBytes(StandardCharsets.UTF_8),body,false);
        for(String value:List.of(signature,"sha256="+signature)) mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).header("X-Cal-Signature-256",value).content(body)).andExpect(status().isNoContent());
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).header("X-Cal-Signature-256",signature).content(body.replace("CREATED","CANCELLED"))).andExpect(status().isUnauthorized());
        assertThat(service.events(org()).stream().filter(e->e.connectionId().equals(c.id()))).hasSize(1);
    }
    @Test void svixSupportsAliasesRotationAndSignedMessageIds() throws Exception {
        byte[] key="synthetic-svix-secret-32-bytes-key".getBytes(StandardCharsets.UTF_8);
        var c=connection("svix","whsec_"+Base64.getEncoder().encodeToString(key));
        String body="{\"type\":\"appointment.changed\"}",id="msg_synthetic",t=Long.toString(Instant.now().getEpochSecond());
        String signature=hmac(key,id+"."+t+"."+body,true);
        for(String prefix:List.of("svix","webhook")) mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).header(prefix+"-id",id).header(prefix+"-timestamp",t).header(prefix+"-signature","v1,invalid v1,"+signature).content(body)).andExpect(status().isNoContent());
        mvc.perform(post(c.endpoint().replace("/api/v1/","/api/")).header("svix-id","msg_changed").header("svix-timestamp",t).header("svix-signature","v1,"+signature).content(body)).andExpect(status().isUnauthorized());
        assertThat(service.events(org()).stream().filter(e->e.connectionId().equals(c.id()))).hasSize(1);
    }
}


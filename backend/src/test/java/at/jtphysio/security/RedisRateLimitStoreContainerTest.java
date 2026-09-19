package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/**
 * Beweist geteilte Budgets: Zwei Store-Instanzen am selben Redis teilen sich
 * einen Bucket — das ist der Kern des Multi-Instanz-Limits.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class RedisRateLimitStoreContainerTest {

    @Container
    static final GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse("redis:8-alpine"))
        .withExposedPorts(6379);

    @DynamicPropertySource
    static void redisProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.host", redis::getHost);
        registry.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
        registry.add("app.ratelimit.store", () -> "redis");
    }

    @Autowired
    private RateLimitStore store;

    @Autowired
    private StringRedisTemplate template;

    @Test
    void budgetsAreSharedAcrossStoreInstances() {
        assertThat(store).isInstanceOf(RedisRateLimitStore.class);

        // Zwei "Instanzen" (zwei Store-Objekte, ein Redis): Budget 2.
        RateLimitStore secondInstance = new RedisRateLimitStore(template);
        assertThat(store.tryConsume("it-shared|login", 2, 1).allowed()).isTrue();
        assertThat(secondInstance.tryConsume("it-shared|login", 2, 1).allowed()).isTrue();
        // Dritter Versuch — egal von welcher Instanz — wird gedrosselt.
        assertThat(store.tryConsume("it-shared|login", 2, 1).allowed()).isFalse();
        assertThat(secondInstance.tryConsume("it-shared|login", 2, 1).allowed()).isFalse();
    }
}

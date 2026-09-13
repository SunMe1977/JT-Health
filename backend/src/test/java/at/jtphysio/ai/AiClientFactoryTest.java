package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.Test;

class AiClientFactoryTest {

    @Test
    void resolvesActiveAndNamedProviders() {
        DocumentAiClient mockClient = mock(DocumentAiClient.class);
        DocumentAiClient kiloClient = mock(DocumentAiClient.class);
        when(mockClient.name()).thenReturn("mock");
        when(kiloClient.name()).thenReturn("kilo");
        AiClientFactory factory = new AiClientFactory("kilo", List.of(mockClient, kiloClient));

        assertThat(factory.activeProviderName()).isEqualTo("kilo");
        assertThat(factory.current()).isSameAs(kiloClient);
        assertThat(factory.byName("mock")).isSameAs(mockClient);
    }

    @Test
    void unknownProviderFailsClearly() {
        DocumentAiClient client = mock(DocumentAiClient.class);
        when(client.name()).thenReturn("mock");
        AiClientFactory factory = new AiClientFactory("mock", List.of(client));

        assertThatThrownBy(() -> factory.byName("missing"))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("missing");
    }
}

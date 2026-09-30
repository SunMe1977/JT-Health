package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * Technische Antwortvalidierung (ohne Netz): fehlende Nachrichten,
 * null-/Leer-Inhalte, Ablehnungen, uebergrosse und abgebrochene Antworten
 * scheitern ausdrücklich mit verstaendlicher Meldung statt stiller
 * Entwurfs-Erzeugung.
 */
class ChatResponseValidationTest {

    private static OpenAiChatClientSupport.ChatResponse response(
        OpenAiChatClientSupport.ChatResponse.ProviderError error,
        String content, String refusal, String finishReason) {
        OpenAiChatClientSupport.ChatMessage message =
            new OpenAiChatClientSupport.ChatMessage("assistant", content, refusal);
        OpenAiChatClientSupport.ChatResponse.Choice choice =
            new OpenAiChatClientSupport.ChatResponse.Choice(message, finishReason);
        return new OpenAiChatClientSupport.ChatResponse(List.of(choice), error);
    }

    private static OpenAiChatClientSupport.ChatResponse ok(String content, String finishReason) {
        return response(null, content, null, finishReason);
    }

    @Test
    void completeStopResponseYieldsResultWithFinishReason() {
        AiResult result = OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("Entwurfstext", "stop"));
        assertThat(result.content()).isEqualTo("Entwurfstext");
        assertThat(result.finishReason()).isEqualTo("stop");
    }

    @Test
    void missingFinishReasonDefaultsToStop() {
        AiResult result = OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("Entwurfstext", null));
        assertThat(result.finishReason()).isEqualTo("stop");
    }

    @Test
    void unknownFinishReasonIsToleratedAndRecorded() {
        AiResult result = OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("Entwurfstext", "pause_turn"));
        assertThat(result.content()).isEqualTo("Entwurfstext");
        assertThat(result.finishReason()).isEqualTo("pause_turn");
    }

    @Test
    void missingResponseOrChoicesFail() {
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m", null))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_GATEWAY)
            .hasMessageContaining("leere Provider-Antwort");
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            new OpenAiChatClientSupport.ChatResponse(List.of(), null)))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("keine Nachricht");
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            new OpenAiChatClientSupport.ChatResponse(
                List.of(new OpenAiChatClientSupport.ChatResponse.Choice(null, "stop")), null)))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("keine Nachricht");
    }

    @Test
    void nullAndBlankContentFail() {
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok(null, "stop")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("leer");
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("   ", "stop")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("leer");
    }

    @Test
    void errorObjectInSuccessResponseIsRejection() {
        OpenAiChatClientSupport.ChatResponse response = new OpenAiChatClientSupport.ChatResponse(
            List.of(),
            new OpenAiChatClientSupport.ChatResponse.ProviderError("bad key", "auth", "401"));
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("deepseek", "m", response))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("abgelehnt")
            .hasMessageContaining("deepseek");
    }

    @Test
    void refusalAndContentFilterAreRejections() {
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            response(null, "Teiltext", "I cannot help", "stop")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("verweigert");
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("Teiltext", "content_filter")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Inhaltsfilter");
    }

    @Test
    void truncatedLengthResponseMustNotBecomeDraft() {
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("Angefangener Entwurf ohne Ende", "length")))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_GATEWAY)
            .hasMessageContaining("Tokenlimit");
    }

    @Test
    void toolCallsFormatFails() {
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("{}", "tool_calls")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("unerwartetem Format");
    }

    @Test
    void oversizedResponseIsRejectedNotTruncated() {
        String huge = "x".repeat(OpenAiChatClientSupport.MAX_CONTENT_CHARS + 1);
        assertThatThrownBy(() -> OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok(huge, "stop")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("zu umfangreich");
        AiResult fitting = OpenAiChatClientSupport.validatedResult("kilo", "m",
            ok("x".repeat(OpenAiChatClientSupport.MAX_CONTENT_CHARS), "stop"));
        assertThat(fitting.content()).hasSize(OpenAiChatClientSupport.MAX_CONTENT_CHARS);
    }
}

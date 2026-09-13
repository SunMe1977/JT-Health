package at.jtphysio.admin.domain;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "prompt_test_case")
public class PromptTestCase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "test_key", nullable = false, unique = true, length = 100)
    private String testKey;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(name = "input_notes", nullable = false, columnDefinition = "TEXT")
    private String inputNotes;

    @Column(name = "expected_output", columnDefinition = "TEXT")
    private String expectedOutput;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    protected PromptTestCase() {
    }

    public Long getId() {
        return id;
    }

    public String getTestKey() {
        return testKey;
    }

    public String getTitle() {
        return title;
    }

    public String getInputNotes() {
        return inputNotes;
    }

    public String getExpectedOutput() {
        return expectedOutput;
    }

    public void setExpectedOutput(String expectedOutput) {
        this.expectedOutput = expectedOutput;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}

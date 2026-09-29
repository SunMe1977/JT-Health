package at.jtphysio.admin.domain;

import java.time.LocalDateTime;

import at.jtphysio.organisation.Organisation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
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

    /**
     * Mandantenzugehoerigkeit (V22/V23). Testfaelle sind strikt pro
     * Organisation getrennt; Eindeutigkeit von {@code testKey} gilt je
     * Organisation. Technisch nullable (Uebergang vor Provisionierung).
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "organisation_id")
    private Organisation organisation;

    protected PromptTestCase() {
    }

    public PromptTestCase(Organisation organisation, String testKey, String title, String inputNotes) {
        this.organisation = organisation;
        this.testKey = testKey;
        this.title = title;
        this.inputNotes = inputNotes;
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

    public Organisation getOrganisation() {
        return organisation;
    }

    public void setOrganisation(Organisation organisation) {
        this.organisation = organisation;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}

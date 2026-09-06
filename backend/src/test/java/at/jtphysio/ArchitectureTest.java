package at.jtphysio;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

@AnalyzeClasses(packages = "at.jtphysio", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    @ArchTest
    static final ArchRule patientApiMustNotReachIntoOtherLayers = noClasses()
        .that().resideInAPackage("..patient.api..")
        .should().dependOnClassesThat().resideInAnyPackage(
            "..patient.domain..",
            "..audit..",
            "..admin..",
            "..ai..",
            "..user.."
        )
        .as("Patienten-API darf nur auf Application-Services und Security zugreifen");

    @ArchTest
    static final ArchRule patientApplicationUsesOnlyOwnDomainAndPublicApis = noClasses()
        .that().resideInAPackage("..patient.application..")
        .should().dependOnClassesThat().resideInAnyPackage(
            "..patient.api..",
            "..audit..",
            "..admin.domain..",
            "..admin.application..",
            "..dashboard.."
        )
        .as("Patienten-Anwendungsschicht darf nicht in Audit-/Admin-Detail oder API greifen");

    @ArchTest
    static final ArchRule patientDomainIsSelfContained = noClasses()
        .that().resideInAPackage("..patient.domain..")
        .should().dependOnClassesThat().resideInAnyPackage(
            "..patient.api..",
            "..patient.application..",
            "..audit..",
            "..admin..",
            "..ai..",
            "..security..",
            "..dashboard.."
        )
        .as("Patienten-Domain darf keine Abhaengigkeit nach aussen haben");

    @ArchTest
    static final ArchRule securityMustNotDependOnBusinessModules = noClasses()
        .that().resideInAnyPackage("..security..", "..config..")
        .should().dependOnClassesThat().resideInAnyPackage(
            "..patient..",
            "..audit..",
            "..admin..",
            "..ai..",
            "..dashboard.."
        )
        .as("Security/Config darf nicht auf Fachmodule zugreifen");

    @ArchTest
    static final ArchRule adminInternalsAreEncapsulated = noClasses()
        .that().resideOutsideOfPackage("..admin..")
        .should().dependOnClassesThat().resideInAnyPackage("..admin.domain..", "..admin.application..")
        .as("Admin-Interna sind gekapselt; Zugriff nur ueber admin.api (z. B. PromptCatalog)");

    @ArchTest
    static final ArchRule promptContentIsServerSideOnly = noClasses()
        .that().resideOutsideOfPackages("..admin..", "..patient.application..")
        .should().dependOnClassesThat().resideInAPackage("..admin.api..")
        .as("PromptCatalog/PromptInfo (inkl. Prompt-Inhalt) sind serverseitig; Web-/API-Schichten duerfen sie nicht nutzen");

    @ArchTest
    static final ArchRule modulesAreFreeOfCycles = SlicesRuleDefinition.slices()
        .matching("at.jtphysio.(*)..")
        .should().beFreeOfCycles()
        .as("Module duerfen keine zyklischen Abhaengigkeiten bilden");
}

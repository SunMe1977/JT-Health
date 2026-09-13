package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRole;

class SecurityServiceTest {

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void exposesAuthenticatedPrincipalMetadata() {
        AppUserPrincipal principal = mock(AppUserPrincipal.class);
        when(principal.getOrganisationId()).thenReturn(7L);
        when(principal.getUsername()).thenReturn("therapeut");
        when(principal.getDisplayName()).thenReturn("Therapeut");
        SecurityContextHolder.getContext().setAuthentication(
            new UsernamePasswordAuthenticationToken(principal, null));
        SecurityService service = new SecurityService();

        assertThat(service.principal()).isSameAs(principal);
        assertThat(service.organisationId()).isEqualTo(7L);
        assertThat(service.username()).isEqualTo("therapeut");
        assertThat(service.displayName()).isEqualTo("Therapeut");
    }

    @Test
    void rejectsMissingOrNonApplicationPrincipal() {
        SecurityService service = new SecurityService();
        SecurityContextHolder.getContext().setAuthentication(
            new UsernamePasswordAuthenticationToken("anonymous", null));

        assertThatThrownBy(service::principal)
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("401 UNAUTHORIZED");
    }
}

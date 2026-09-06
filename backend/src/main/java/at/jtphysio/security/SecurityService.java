package at.jtphysio.security;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.user.AppUserPrincipal;

@Service
public class SecurityService {

    public AppUserPrincipal principal() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal) {
            return principal;
        }
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Nicht angemeldet");
    }

    public Long organisationId() {
        return principal().getOrganisationId();
    }

    public String username() {
        return principal().getUsername();
    }

    public String displayName() {
        return principal().getDisplayName();
    }
}

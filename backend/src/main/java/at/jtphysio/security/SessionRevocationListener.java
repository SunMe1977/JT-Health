package at.jtphysio.security;

import java.time.LocalDateTime;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.user.UserPasswordChangedEvent;

@Component
public class SessionRevocationListener {

    private final UserSessionRepository sessionRepository;

    public SessionRevocationListener(UserSessionRepository sessionRepository) {
        this.sessionRepository = sessionRepository;
    }

    @EventListener
    @Transactional
    public void onPasswordChanged(UserPasswordChangedEvent event) {
        sessionRepository
            .findByAppUserIdAndRevokedAtIsNullAndExpiresAtAfter(event.userId(), LocalDateTime.now())
            .forEach(session -> {
                session.revoke();
                sessionRepository.save(session);
            });
    }
}

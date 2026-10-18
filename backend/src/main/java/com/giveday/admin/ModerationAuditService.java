package com.giveday.admin;

import com.giveday.domain.ModerationAction;
import com.giveday.domain.ModerationActionType;
import com.giveday.dto.PageResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.ModerationActionRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

/**
 * Writes the moderation audit trail.
 *
 * <p>Deliberately joins the caller's transaction rather than starting its own, so the
 * audit row commits with the state change it describes. A decision and its record cannot
 * end up disagreeing.
 */
@Service
public class ModerationAuditService implements ModerationAudit {

    private final ModerationActionRepository actionRepository;
    private final AppUserRepository userRepository;

    public ModerationAuditService(ModerationActionRepository actionRepository,
                                  AppUserRepository userRepository) {
        this.actionRepository = actionRepository;
        this.userRepository = userRepository;
    }

    @Override
    @Transactional
    public void record(UUID adminUserId, String entityType, UUID entityId, ModerationActionType action,
                       String previousState, String newState, String reason) {
        ModerationAction record = new ModerationAction();
        record.setAdmin(userRepository.findById(adminUserId)
                .orElseThrow(() -> ApiException.notFound("Administrator")));
        record.setEntityType(entityType);
        record.setEntityId(entityId);
        record.setAction(action);
        record.setPreviousState(previousState);
        record.setNewState(newState);
        record.setReason(reason);
        actionRepository.save(record);
    }

    /** One audit entry, as shown on the admin audit screen. */
    public record AuditEntryResponse(
            UUID id,
            UUID adminUserId,
            String adminDisplayName,
            String entityType,
            UUID entityId,
            ModerationActionType action,
            String previousState,
            String newState,
            String reason,
            Instant createdAt) {
    }

    @Transactional(readOnly = true)
    public PageResponse<AuditEntryResponse> search(String entityType, UUID entityId, UUID adminUserId,
                                                   Pageable pageable) {
        return PageResponse.of(actionRepository.search(entityType, entityId, adminUserId, pageable),
                this::toResponse);
    }

    private AuditEntryResponse toResponse(ModerationAction action) {
        return new AuditEntryResponse(
                action.getId(),
                action.getAdmin().getId(),
                action.getAdmin().getDisplayName(),
                action.getEntityType(),
                action.getEntityId(),
                action.getAction(),
                action.getPreviousState(),
                action.getNewState(),
                action.getReason(),
                action.getCreatedAt());
    }
}

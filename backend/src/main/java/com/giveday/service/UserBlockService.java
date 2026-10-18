package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.UserBlock;
import com.giveday.dto.BlockResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.UserBlockRepository;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/** Volunteer- and organisation-side blocking: a blocked pairing may no longer message. */
@Service
public class UserBlockService {

    private final UserBlockRepository blockRepository;
    private final AppUserRepository userRepository;

    public UserBlockService(UserBlockRepository blockRepository, AppUserRepository userRepository) {
        this.blockRepository = blockRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public BlockResponse block(UUID userId, UUID targetUserId) {
        if (userId.equals(targetUserId)) {
            throw ApiException.badRequest("block.self", "You cannot block yourself");
        }
        AppUser target = userRepository.findById(targetUserId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        UserBlock existing = blockRepository.findByBlockerIdAndBlockedId(userId, targetUserId).orElse(null);
        if (existing != null) {
            return toResponse(existing);
        }

        AppUser blocker = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));
        UserBlock block = new UserBlock();
        block.setBlocker(blocker);
        block.setBlocked(target);
        blockRepository.save(block);
        return toResponse(block);
    }

    @Transactional
    public void unblock(UUID userId, UUID targetUserId) {
        blockRepository.findByBlockerIdAndBlockedId(userId, targetUserId)
                .ifPresent(blockRepository::delete);
    }

    @Transactional(readOnly = true)
    public List<BlockResponse> list(UUID userId) {
        return blockRepository.findByBlockerId(userId).stream().map(this::toResponse).toList();
    }

    private BlockResponse toResponse(UserBlock block) {
        return new BlockResponse(block.getId(), block.getBlocked().getId(),
                block.getBlocked().getDisplayName(), block.getCreatedAt());
    }
}

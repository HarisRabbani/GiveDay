package com.giveday.api;

import com.giveday.dto.BlockResponse;
import com.giveday.dto.BlockUserRequest;
import com.giveday.security.CurrentUser;
import com.giveday.service.UserBlockService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Blocking", description = "Preventing another user from messaging the caller")
public class UserBlockController {

    private final UserBlockService blockService;
    private final CurrentUser currentUser;

    public UserBlockController(UserBlockService blockService, CurrentUser currentUser) {
        this.blockService = blockService;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/blocks")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Block a user")
    public BlockResponse block(@Valid @RequestBody BlockUserRequest request) {
        return blockService.block(currentUser.requireId(), request.userId());
    }

    @DeleteMapping("/api/blocks/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Unblock a user")
    public void unblock(@PathVariable UUID userId) {
        blockService.unblock(currentUser.requireId(), userId);
    }

    @GetMapping("/api/blocks")
    @Operation(summary = "Users the caller has blocked")
    public List<BlockResponse> list() {
        return blockService.list(currentUser.requireId());
    }
}

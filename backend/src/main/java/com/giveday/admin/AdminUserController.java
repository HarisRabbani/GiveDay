package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.AccountStatus;
import com.giveday.dto.AdminUserDetailResponse;
import com.giveday.dto.AdminUserSummaryResponse;
import com.giveday.dto.ModerationDecisionRequest;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import jakarta.validation.Valid;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@Tag(name = "Admin", description = "Platform administration")
public class AdminUserController {

    private final AdminUserService userService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public AdminUserController(AdminUserService userService, CurrentUser currentUser,
                               GiveDayProperties properties) {
        this.userService = userService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    @Operation(summary = "Search accounts by email or display name")
    public PageResponse<AdminUserSummaryResponse> search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) AccountStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        Pageable pageable = AdminPaging.of(properties, page, pageSize,
                Sort.by(Sort.Direction.DESC, "createdAt"));
        return userService.search(q, status, pageable);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Account detail: roles, organisations and activity counts")
    public AdminUserDetailResponse get(@PathVariable UUID id) {
        return userService.get(id);
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an account")
    public AdminUserDetailResponse suspend(@PathVariable UUID id, @RequestBody ModerationDecisionRequest request) {
        return userService.suspend(currentUser.requireId(), id, request.reason());
    }

    @PatchMapping("/{id}/roles")
    @Operation(summary = "Grant or revoke a platform role")
    public AdminUserDetailResponse changeRole(@PathVariable UUID id,
                                              @Valid @RequestBody ChangeRoleRequest request) {
        return userService.changeRole(currentUser.requireId(), id,
                request.role(), request.grant(), request.reason());
    }

    @PostMapping("/{id}/reactivate")
    @Operation(summary = "Reactivate a suspended account")
    public AdminUserDetailResponse reactivate(@PathVariable UUID id,
                                              @RequestBody(required = false) ModerationDecisionRequest request) {
        return userService.reactivate(currentUser.requireId(), id, request == null ? null : request.reason());
    }
}

package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.CountResponse;
import com.giveday.dto.NotificationResponse;
import com.giveday.dto.PageResponse;
import com.giveday.security.CurrentUser;
import com.giveday.service.NotificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@Tag(name = "Notifications", description = "The caller's in-app notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final CurrentUser currentUser;
    private final GiveDayProperties properties;

    public NotificationController(NotificationService notificationService,
                                  CurrentUser currentUser,
                                  GiveDayProperties properties) {
        this.notificationService = notificationService;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/api/notifications")
    @Operation(summary = "The caller's notifications")
    public PageResponse<NotificationResponse> list(
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) Integer pageSize) {
        return notificationService.list(currentUser.requireId(), unreadOnly, pageable(page, pageSize));
    }

    @GetMapping("/api/notifications/unread-count")
    @Operation(summary = "Unread notification count, for the header badge")
    public CountResponse unreadCount() {
        return new CountResponse(notificationService.unreadCount(currentUser.requireId()));
    }

    @PostMapping("/api/notifications/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Mark one notification as read")
    public void read(@PathVariable UUID id) {
        notificationService.markRead(currentUser.requireId(), id);
    }

    @PostMapping("/api/notifications/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Mark every notification as read")
    public void readAll() {
        notificationService.markAllRead(currentUser.requireId());
    }

    @DeleteMapping("/api/notifications/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete one notification")
    public void delete(@PathVariable UUID id) {
        notificationService.delete(currentUser.requireId(), id);
    }

    private Pageable pageable(int page, Integer pageSize) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, Sort.unsorted());
    }
}

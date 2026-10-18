package com.giveday.admin;

import com.giveday.config.GiveDayProperties;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/** Clamps the requested page size to the configured maximum, shared by every admin queue. */
final class AdminPaging {

    private AdminPaging() {
    }

    static Pageable of(GiveDayProperties properties, int page, Integer pageSize, Sort sort) {
        int size = pageSize == null ? properties.search().defaultPageSize() : pageSize;
        int clamped = Math.max(1, Math.min(size, properties.search().maxPageSize()));
        return PageRequest.of(Math.max(0, page), clamped, sort);
    }
}

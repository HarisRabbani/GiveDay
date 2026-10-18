package com.giveday.dto;

/** The single-field envelope for a polled counter badge, such as unread messages. */
public record CountResponse(long count) {
}

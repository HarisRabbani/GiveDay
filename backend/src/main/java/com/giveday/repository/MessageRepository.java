package com.giveday.repository;

import com.giveday.domain.Message;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface MessageRepository extends JpaRepository<Message, UUID> {

    /**
     * The thread as participants see it.
     *
     * <p>Retracted messages are left out, consistent with every other query here: the row
     * survives for the audit trail and for any report that cites it, but its content stops
     * being served to anyone, including the sender.
     */
    Page<Message> findByConversationIdAndDeletedAtIsNullOrderByCreatedAtDesc(
            UUID conversationId, Pageable pageable);

    /**
     * Messages in a conversation the given user has not read: created after their
     * last_read_at and not sent by them.
     */
    /**
     * Prefer {@link #countUnread(UUID, UUID, Instant)}, which handles a participant who
     * has never opened the conversation.
     */
    @Query("select count(m) from Message m where m.conversation.id = :conversationId "
            + "and m.sender.id <> :userId and m.deletedAt is null "
            + "and m.createdAt > :since")
    long countMessagesSince(@Param("conversationId") UUID conversationId,
                            @Param("userId") UUID userId,
                            @Param("since") Instant since);

    /**
     * Unread messages in a conversation for one participant.
     *
     * <p>A participant who has never opened the conversation has a null {@code lastReadAt};
     * substituting the epoch keeps the query free of a nullable bind parameter, whose type
     * PostgreSQL cannot infer.
     */
    default long countUnread(UUID conversationId, UUID userId, Instant lastReadAt) {
        return countMessagesSince(conversationId, userId,
                lastReadAt == null ? Instant.EPOCH : lastReadAt);
    }

    /** Conversations with at least one unread message, for the header badge. */
    @Query("select count(distinct p.conversation.id) from ConversationParticipant p "
            + "where p.user.id = :userId and exists ("
            + "  select 1 from Message m where m.conversation = p.conversation "
            + "  and m.sender.id <> :userId and m.deletedAt is null "
            + "  and (p.lastReadAt is null or m.createdAt > p.lastReadAt))")
    long countConversationsWithUnread(@Param("userId") UUID userId);

    @Query("select m from Message m where m.conversation.id in :conversationIds "
            + "and m.deletedAt is null order by m.createdAt desc")
    List<Message> findRecentForConversations(@Param("conversationIds") Collection<UUID> conversationIds);
}

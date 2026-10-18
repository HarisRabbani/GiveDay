package com.giveday.repository;

import com.giveday.domain.Conversation;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface ConversationRepository extends JpaRepository<Conversation, UUID> {

    Optional<Conversation> findByBookingId(UUID bookingId);

    @Query("select c from Conversation c join ConversationParticipant p on p.conversation = c "
            + "where p.user.id = :userId order by coalesce(c.lastMessageAt, c.createdAt) desc")
    Page<Conversation> findForParticipant(@Param("userId") UUID userId, Pageable pageable);

    @Query("select c from Conversation c where c.opportunity.id = :opportunityId "
            + "and exists (select 1 from ConversationParticipant p "
            + "where p.conversation = c and p.user.id = :userId) and c.booking is null")
    Optional<Conversation> findOpportunityConversation(@Param("opportunityId") UUID opportunityId,
                                                       @Param("userId") UUID userId);
}

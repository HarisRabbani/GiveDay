package com.giveday.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

@Entity
@Table(name = "review",
        uniqueConstraints = @UniqueConstraint(name = "ux_review_booking_direction", columnNames = {"booking_id", "direction"}))
public class Review extends AuditableEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Enumerated(EnumType.STRING)
    @Column(name = "direction", nullable = false, length = 32)
    private ReviewDirection direction;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_user_id", nullable = false)
    private AppUser author;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "opportunity_id", nullable = false)
    private Opportunity opportunity;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "subject_user_id")
    private AppUser subject;

    @Column(name = "overall_rating")
    private Integer overallRating;

    @Column(name = "communication_rating")
    private Integer communicationRating;

    @Column(name = "organisation_rating")
    private Integer organisationRating;

    @Column(name = "accuracy_rating")
    private Integer accuracyRating;

    @Column(name = "reliability_rating")
    private Integer reliabilityRating;

    @Column(name = "preparedness_rating")
    private Integer preparednessRating;

    @Column(name = "comment", length = 4000)
    private String comment;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    private ReviewStatus status = ReviewStatus.PUBLISHED;

    @Column(name = "moderation_reason", length = 1000)
    private String moderationReason;

    public Booking getBooking() {
        return booking;
    }

    public void setBooking(Booking booking) {
        this.booking = booking;
    }

    public ReviewDirection getDirection() {
        return direction;
    }

    public void setDirection(ReviewDirection direction) {
        this.direction = direction;
    }

    public AppUser getAuthor() {
        return author;
    }

    public void setAuthor(AppUser author) {
        this.author = author;
    }

    public Organisation getOrganisation() {
        return organisation;
    }

    public void setOrganisation(Organisation organisation) {
        this.organisation = organisation;
    }

    public Opportunity getOpportunity() {
        return opportunity;
    }

    public void setOpportunity(Opportunity opportunity) {
        this.opportunity = opportunity;
    }

    public AppUser getSubject() {
        return subject;
    }

    public void setSubject(AppUser subject) {
        this.subject = subject;
    }

    public Integer getOverallRating() {
        return overallRating;
    }

    public void setOverallRating(Integer overallRating) {
        this.overallRating = overallRating;
    }

    public Integer getCommunicationRating() {
        return communicationRating;
    }

    public void setCommunicationRating(Integer communicationRating) {
        this.communicationRating = communicationRating;
    }

    public Integer getOrganisationRating() {
        return organisationRating;
    }

    public void setOrganisationRating(Integer organisationRating) {
        this.organisationRating = organisationRating;
    }

    public Integer getAccuracyRating() {
        return accuracyRating;
    }

    public void setAccuracyRating(Integer accuracyRating) {
        this.accuracyRating = accuracyRating;
    }

    public Integer getReliabilityRating() {
        return reliabilityRating;
    }

    public void setReliabilityRating(Integer reliabilityRating) {
        this.reliabilityRating = reliabilityRating;
    }

    public Integer getPreparednessRating() {
        return preparednessRating;
    }

    public void setPreparednessRating(Integer preparednessRating) {
        this.preparednessRating = preparednessRating;
    }

    public String getComment() {
        return comment;
    }

    public void setComment(String comment) {
        this.comment = comment;
    }

    public ReviewStatus getStatus() {
        return status;
    }

    public void setStatus(ReviewStatus status) {
        this.status = status;
    }

    public String getModerationReason() {
        return moderationReason;
    }

    public void setModerationReason(String moderationReason) {
        this.moderationReason = moderationReason;
    }
}

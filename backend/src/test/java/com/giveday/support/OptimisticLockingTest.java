package com.giveday.support;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.repository.OpportunityRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Two people editing the same record at once.
 *
 * <p>Every entity below {@code AuditableEntity} carries a {@code @Version} column, so the
 * second of two concurrent edits fails rather than silently overwriting the first. What
 * matters to a user is what that failure looks like: a 409 telling them to reload, not a
 * 500. Both halves are asserted here — that the conflict is genuinely raised, and that it
 * is translated into the project's RFC 9457 problem shape.
 */
@Import(TestDataFactory.class)
class OptimisticLockingTest extends AbstractPostgresTest {

    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private TransactionTemplate transactions;
    @Autowired
    private GlobalExceptionHandler exceptionHandler;

    @Test
    @DisplayName("A second edit of the same record, from a stale copy, is refused")
    void aStaleWriteIsRefused() {
        Organisation organisation = fixtures.verifiedOrganisation("Concurrent Edit Trust");
        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Contested listing");
        UUID id = opportunity.getId();

        // Two coordinators open the same opportunity. Each reads it in its own transaction,
        // so each holds its own copy at the same version.
        Opportunity firstCopy = transactions.execute(status ->
                opportunityRepository.findById(id).orElseThrow());
        Opportunity secondCopy = transactions.execute(status ->
                opportunityRepository.findById(id).orElseThrow());

        assertThat(firstCopy.getVersion()).isEqualTo(secondCopy.getVersion());

        // The first saves. The version moves on.
        transactions.executeWithoutResult(status -> {
            Opportunity managed = opportunityRepository.findById(id).orElseThrow();
            managed.setTitle("Renamed by the first coordinator");
        });

        // The second saves from a copy that predates that change. Without the version
        // column this would quietly discard the first coordinator's edit.
        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> {
            secondCopy.setTitle("Renamed by the second coordinator");
            opportunityRepository.saveAndFlush(secondCopy);
        })).isInstanceOf(OptimisticLockingFailureException.class);

        // The first edit stands, rather than being overwritten by the stale one.
        assertThat(opportunityRepository.findById(id).orElseThrow().getTitle())
                .isEqualTo("Renamed by the first coordinator");
    }

    @Test
    @DisplayName("A concurrent-modification conflict is reported as 409, not 500")
    void theConflictIsReportedAsAConflict() {
        HttpServletRequest request = new MockHttpServletRequest("PUT", "/api/opportunities/abc");

        ProblemDetail problem = exceptionHandler.handleOptimisticLock(
                new OptimisticLockingFailureException("Row was updated by another transaction"), request);

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(problem.getProperties()).containsEntry("code", "concurrent_modification");

        // The user is told what to do about it, and the database's own wording — which would
        // mean nothing to them and leaks internals — is not passed through.
        assertThat(problem.getDetail()).contains("Reload");
        assertThat(problem.getDetail()).doesNotContain("transaction");
    }
}

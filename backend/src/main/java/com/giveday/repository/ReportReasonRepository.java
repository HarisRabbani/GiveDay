package com.giveday.repository;

import com.giveday.domain.ReportReason;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ReportReasonRepository extends JpaRepository<ReportReason, String> {

    List<ReportReason> findByActiveTrueOrderBySortOrderAsc();
}

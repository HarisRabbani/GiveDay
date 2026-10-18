package com.giveday.repository;

import com.giveday.domain.CauseType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CauseTypeRepository extends JpaRepository<CauseType, UUID> {

    List<CauseType> findByActiveTrueOrderBySortOrderAsc();
}

package com.giveday.repository;

import com.giveday.domain.PhysicalLevel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PhysicalLevelRepository extends JpaRepository<PhysicalLevel, String> {

    List<PhysicalLevel> findAllByOrderBySortOrderAsc();
}

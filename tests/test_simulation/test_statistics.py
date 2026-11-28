"""Tests for the statistics module.

This module provides comprehensive tests for the SimulationStatistics class
and related statistics tracking functionality.
"""

from __future__ import annotations

import pytest
import time
from typing import Any
from unittest.mock import MagicMock, patch

from src.simulation.statistics import (
    SimulationStatistics,
    GameStatistics,
    LifeFormStatistics,
)


class TestLifeFormStatistics:
    """Tests for LifeFormStatistics dataclass."""

    def test_initialization_with_defaults(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test LifeFormStatistics initialization with defaults."""
        stats = LifeFormStatistics()
        
        assert stats.id == ""
        assert stats.type == ""
        assert stats.generation == 1
        assert stats.age == 0.0
        assert stats.health == 0.0
        assert stats.stamina == 0.0
        assert stats.successful_actions == 0
        assert stats.failed_actions == 0
        assert stats.kills == 0
        assert stats.offspring_count == 0
        assert stats.cause_of_death == ""
        assert stats.fitness == 0.0
        assert stats.death_time is None

    def test_initialization_with_values(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test LifeFormStatistics initialization with values."""
        stats = LifeFormStatistics(
            id="lf_001",
            type="Emojai",
            generation=2,
            age=100.0,
            health=50.0,
            stamina=30.0,
            successful_actions=50,
            failed_actions=10,
            kills=3,
            offspring_count=5,
            cause_of_death="eaten",
            fitness=150.0,
        )
        
        assert stats.id == "lf_001"
        assert stats.type == "Emojai"
        assert stats.generation == 2
        assert stats.age == 100.0
        assert stats.health == 50.0
        assert stats.stamina == 30.0
        assert stats.successful_actions == 50
        assert stats.failed_actions == 10
        assert stats.kills == 3
        assert stats.offspring_count == 5
        assert stats.cause_of_death == "eaten"
        assert stats.fitness == 150.0

    def test_creation_time_is_set(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that creation_time is set to current time."""
        import time as time_module
        before = time_module.time()
        
        stats = LifeFormStatistics()
        
        after = time_module.time()
        assert before <= stats.creation_time <= after

    def test_creation_time_is_float(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that creation_time is a float."""
        stats = LifeFormStatistics()
        
        assert isinstance(stats.creation_time, float)

    def test_death_time_can_be_set(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that death_time can be set."""
        stats = LifeFormStatistics()
        stats.death_time = 1234567890.0
        
        assert stats.death_time == 1234567890.0

    def test_stats_can_be_updated(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that stats can be updated after creation."""
        stats = LifeFormStatistics()
        
        stats.age = 200.0
        stats.health = 25.0
        stats.successful_actions = 100
        stats.kills = 10
        
        assert stats.age == 200.0
        assert stats.health == 25.0
        assert stats.successful_actions == 100
        assert stats.kills == 10


class TestGameStatistics:
    """Tests for GameStatistics dataclass."""

    def test_initialization_with_defaults(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test GameStatistics initialization with defaults."""
        stats = GameStatistics()
        
        assert stats.generation == 0
        assert stats.total_life_forms_created == 0
        assert stats.total_deaths == 0
        assert stats.total_offspring == 0
        assert stats.total_food_consumed == 0
        assert stats.total_food_wasted == 0
        assert stats.end_time is None
        assert stats.simulation_time == 0.0

    def test_initialization_with_values(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test GameStatistics initialization with values."""
        stats = GameStatistics(
            generation=5,
            total_life_forms_created=100,
            total_deaths=50,
            total_offspring=30,
            total_food_consumed=200,
            total_food_wasted=20,
        )
        
        assert stats.generation == 5
        assert stats.total_life_forms_created == 100
        assert stats.total_deaths == 50
        assert stats.total_offspring == 30
        assert stats.total_food_consumed == 200
        assert stats.total_food_wasted == 20

    def test_start_time_is_set(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that start_time is set to current time."""
        import time as time_module
        before = time_module.time()
        
        stats = GameStatistics()
        
        after = time_module.time()
        assert before <= stats.start_time <= after

    def test_generation_start_time_is_set(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that generation_start_time is set to current time."""
        import time as time_module
        before = time_module.time()
        
        stats = GameStatistics()
        
        after = time_module.time()
        assert before <= stats.generation_start_time <= after

    def test_start_time_is_float(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that start_time is a float."""
        stats = GameStatistics()
        
        assert isinstance(stats.start_time, float)

    def test_end_time_can_be_set(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that end_time can be set."""
        stats = GameStatistics()
        stats.end_time = 1234567890.0
        
        assert stats.end_time == 1234567890.0

    def test_simulation_time_can_be_calculated(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that simulation_time can be calculated."""
        stats = GameStatistics()
        
        start = stats.start_time
        time.sleep(0.1)  # Small delay
        end = time.time()
        
        stats.end_time = end
        stats.simulation_time = end - start
        
        assert stats.simulation_time >= 0.1


class TestSimulationStatisticsInit:
    """Tests for SimulationStatistics initialization."""

    def test_init_initializes_life_form_stats(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that __init__ initializes life_form_stats."""
        stats = SimulationStatistics()
        
        assert isinstance(stats.life_form_stats, dict)
        assert len(stats.life_form_stats) == 0

    def test_init_initializes_game_stats(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that __init__ initializes game_stats."""
        stats = SimulationStatistics()
        
        assert isinstance(stats.game_stats, GameStatistics)

    def test_init_initializes_life_form_types(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that __init__ initializes life_form_types."""
        stats = SimulationStatistics()
        
        assert isinstance(stats.life_form_types, dict)

    def test_init_sets_default_life_form_type_stats(
        self, sample_position: tuple[int, int]
    ) -> None:
        """Test that __init__ sets default life form type stats."""
        stats = SimulationStatistics()
        
        default_stats = stats.life_form_types["Emojai"]
        assert default_stats["count"] == 0
        assert default_stats["offsprings"] == 0
        assert default_stats["deaths"] == 0
        assert default_stats["murdered"] == 0
        assert default_stats["eaten"] == 0
        assert default_stats["brain_failure"] == 0


class TestRecordLifeFormCreation:
    """Tests for record_life_form_creation method."""

    def test_records_life_form_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_creation records stats."""
        stats = simulation_statistics
        
        record = stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
            generation=1,
        )
        
        assert "lf_001" in stats.life_form_stats
        assert stats.life_form_stats["lf_001"] == record
        assert stats.life_form_stats["lf_001"].type == "Emojai"
        assert stats.life_form_stats["lf_001"].generation == 1

    def test_records_type_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_creation updates type stats."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        assert stats.life_form_types["Emojai"]["count"] == 1
        assert stats.life_form_types["Emojai"]["offsprings"] == 0
        assert stats.life_form_types["Emojai"]["deaths"] == 0

    def test_records_game_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_creation updates game stats."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        assert stats.game_stats.total_life_forms_created == 1

    def test_returns_life_form_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_creation returns LifeFormStatistics."""
        stats = simulation_statistics
        
        record = stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        assert isinstance(record, LifeFormStatistics)

    def test_creates_multiple_life_forms(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that multiple life forms can be recorded."""
        stats = simulation_statistics
        
        for i in range(5):
            stats.record_life_form_creation(
                life_form_id=f"lf_{i:03d}",
                life_form_type="Emojai",
            )
        
        assert len(stats.life_form_stats) == 5
        assert stats.game_stats.total_life_forms_created == 5

    def test_records_different_life_form_types(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that different life form types can be recorded."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        stats.record_life_form_creation(
            life_form_id="lf_002",
            life_form_type="Zombie",
        )
        
        assert stats.life_form_types["Emojai"]["count"] == 1
        assert stats.life_form_types["Zombie"]["count"] == 1


class TestRecordLifeFormDeath:
    """Tests for record_life_form_death method."""

    def test_records_death_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death updates death stats."""
        stats = simulation_statistics
        
        # First record creation
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        # Then record death
        stats.record_life_form_death(
            life_form_id="lf_001",
            cause="eaten",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=50,
            failed_actions=10,
            kills=3,
            offspring_count=5,
            fitness=150.0,
        )
        
        death_stats = stats.life_form_stats["lf_001"]
        assert death_stats.death_time is not None
        assert death_stats.age == 100.0
        assert death_stats.health == 0.0
        assert death_stats.stamina == 0.0
        assert death_stats.successful_actions == 50
        assert death_stats.failed_actions == 10
        assert death_stats.kills == 3
        assert death_stats.offspring_count == 5
        assert death_stats.cause_of_death == "eaten"
        assert death_stats.fitness == 150.0

    def test_updates_type_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death updates type stats."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        stats.record_life_form_death(
            life_form_id="lf_001",
            cause="eaten",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )
        
        assert stats.life_form_types["Emojai"]["count"] == 0
        assert stats.life_form_types["Emojai"]["deaths"] == 1
        assert stats.life_form_types["Emojai"]["eaten"] == 1

    def test_updates_game_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death updates game stats."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        stats.record_life_form_death(
            life_form_id="lf_001",
            cause="eaten",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )
        
        assert stats.game_stats.total_deaths == 1

    def test_updates_cause_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death updates cause-specific stats."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        stats.record_life_form_death(
            life_form_id="lf_001",
            cause="murdered",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )
        
        assert stats.life_form_types["Emojai"]["murdered"] == 1

    def test_does_not_fail_for_unknown_life_form_id(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death doesn't fail for unknown ID."""
        stats = simulation_statistics
        
        # Should not raise an exception
        stats.record_life_form_death(
            life_form_id="nonexistent",
            cause="eaten",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )

    def test_records_multiple_death_causes(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death handles multiple causes."""
        stats = simulation_statistics
        
        for i, cause in enumerate(["eaten", "murdered", "natural"]):
            stats.record_life_form_creation(
                life_form_id=f"lf_{i:03d}",
                life_form_type="Emojai",
            )
            
            stats.record_life_form_death(
                life_form_id=f"lf_{i:03d}",
                cause=cause,
                age=100.0,
                health=0.0,
                stamina=0.0,
                successful_actions=0,
                failed_actions=0,
                kills=0,
                offspring_count=0,
                fitness=0.0,
            )
        
        assert stats.life_form_types["Emojai"]["eaten"] == 1
        assert stats.life_form_types["Emojai"]["murdered"] == 1
        assert stats.life_form_types["Emojai"]["deaths"] == 3

    def test_records_brain_failure(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_life_form_death handles brain_failure cause."""
        stats = simulation_statistics
        
        stats.record_life_form_creation(
            life_form_id="lf_001",
            life_form_type="Emojai",
        )
        
        stats.record_life_form_death(
            life_form_id="lf_001",
            cause="brain_failure",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )
        
        assert stats.life_form_types["Emojai"]["brain_failure"] == 1
        assert stats.life_form_types["Emojai"]["deaths"] == 1


class TestRecordOffspring:
    """Tests for record_offspring method."""

    def test_updates_game_offspring_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_offspring updates game stats."""
        stats = simulation_statistics
        
        stats.record_offspring(parent_type="Emojai")
        
        assert stats.game_stats.total_offspring == 1

    def test_updates_type_offspring_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_offspring updates type stats."""
        stats = simulation_statistics
        
        stats.record_offspring(parent_type="Emojai")
        
        assert stats.life_form_types["Emojai"]["offsprings"] == 1

    def test_updates_generation_offspring_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_offspring updates generation stats."""
        stats = simulation_statistics
        
        stats.record_offspring(parent_type="Emojai")
        
        assert stats.game_stats.generation_offspring == 1

    def test_records_multiple_offspring(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_offspring handles multiple offspring."""
        stats = simulation_statistics
        
        for _ in range(5):
            stats.record_offspring(parent_type="Emojai")
        
        assert stats.game_stats.total_offspring == 5
        assert stats.life_form_types["Emojai"]["offsprings"] == 5

    def test_records_offspring_for_different_types(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_offspring handles different types."""
        stats = simulation_statistics
        
        stats.record_offspring(parent_type="Emojai")
        stats.record_offspring(parent_type="Zombie")
        
        assert stats.life_form_types["Emojai"]["offsprings"] == 1
        assert stats.life_form_types["Zombie"]["offsprings"] == 1


class TestRecordFoodConsumed:
    """Tests for record_food_consumed method."""

    def test_updates_food_consumed_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_consumed updates stats."""
        stats = simulation_statistics
        
        stats.record_food_consumed(amount=1.0)
        
        assert stats.game_stats.total_food_consumed == 1

    def test_updates_generation_offspring(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_consumed updates generation offspring."""
        stats = simulation_statistics
        
        stats.record_food_consumed(amount=1.0)
        
        assert stats.game_stats.generation_offspring == 1

    def test_records_multiple_consumption(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_consumed handles multiple consumption."""
        stats = simulation_statistics
        
        stats.record_food_consumed(amount=3.0)
        
        assert stats.game_stats.total_food_consumed == 3

    def test_records_fractional_consumption(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_consumed handles fractional amounts."""
        stats = simulation_statistics
        
        stats.record_food_consumed(amount=0.5)
        
        # Amount should be converted to int
        assert stats.game_stats.total_food_consumed == 0

    def test_records_large_consumption(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_consumed handles large amounts."""
        stats = simulation_statistics
        
        stats.record_food_consumed(amount=100.0)
        
        assert stats.game_stats.total_food_consumed == 100


class TestRecordFoodWasted:
    """Tests for record_food_wasted method."""

    def test_updates_food_wasted_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_wasted updates stats."""
        stats = simulation_statistics
        
        stats.record_food_wasted(amount=1.0)
        
        assert stats.game_stats.total_food_wasted == 1

    def test_records_multiple_wasted(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_wasted handles multiple waste."""
        stats = simulation_statistics
        
        stats.record_food_wasted(amount=5.0)
        
        assert stats.game_stats.total_food_wasted == 5

    def test_records_fractional_wasted(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that record_food_wasted handles fractional amounts."""
        stats = simulation_statistics
        
        stats.record_food_wasted(amount=0.5)
        
        assert stats.game_stats.total_food_wasted == 0


class TestGenerationManagement:
    """Tests for generation management methods."""

    def test_start_generation_sets_generation_number(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that start_generation sets generation number."""
        stats = simulation_statistics
        
        stats.start_generation()
        
        assert stats.game_stats.generation == 1

    def test_start_generation_resets_generation_stats(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that start_generation resets generation stats."""
        stats = simulation_statistics
        
        # Set some initial values
        stats.game_stats.generation_life_forms_created = 10
        stats.game_stats.generation_deaths = 5
        stats.game_stats.generation_offspring = 3
        
        stats.start_generation()
        
        assert stats.game_stats.generation_life_forms_created == 0
        assert stats.game_stats.generation_deaths == 0
        assert stats.game_stats.generation_offspring == 0

    def test_start_generation_sets_generation_start_time(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that start_generation sets generation start time."""
        import time as time_module
        
        stats = simulation_statistics
        
        before = time_module.time()
        stats.start_generation()
        after = time_module.time()
        
        assert before <= stats.game_stats.generation_start_time <= after

    def test_end_generation_sets_simulation_time(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that end_generation sets simulation time."""
        stats = simulation_statistics
        
        stats.end_generation()
        
        assert stats.game_stats.simulation_time >= 0.0

    def test_start_simulation_sets_start_time(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that start_simulation sets start time."""
        import time as time_module
        
        stats = simulation_statistics
        
        before = time_module.time()
        stats.start_simulation()
        after = time_module.time()
        
        assert before <= stats.game_stats.start_time <= after

    def test_end_simulation_sets_end_time(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that end_simulation sets end time."""
        stats = simulation_statistics
        
        stats.end_simulation()
        
        assert stats.game_stats.end_time is not None

    def test_end_simulation_sets_simulation_time(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that end_simulation sets simulation time."""
        stats = simulation_statistics
        
        stats.end_simulation()
        
        assert stats.game_stats.simulation_time >= 0.0


class TestGetStatisticsSummary:
    """Tests for get_statistics_summary method."""

    def test_returns_dict(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that get_statistics_summary returns a dict."""
        stats = simulation_statistics
        
        summary = stats.get_statistics_summary()
        
        assert isinstance(summary, dict)

    def test_contains_game_statistics(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that summary contains game_statistics key."""
        stats = simulation_statistics
        
        summary = stats.get_statistics_summary()
        
        assert "game_statistics" in summary

    def test_contains_life_form_types(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that summary contains life_form_types key."""
        stats = simulation_statistics
        
        summary = stats.get_statistics_summary()
        
        assert "life_form_types" in summary

    def test_game_statistics_contains_expected_fields(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that game_statistics contains expected fields."""
        stats = simulation_statistics
        
        summary = stats.get_statistics_summary()
        game_stats = summary["game_statistics"]
        
        assert "generation" in game_stats
        assert "total_life_forms_created" in game_stats
        assert "total_deaths" in game_stats
        assert "total_offspring" in game_stats
        assert "total_food_consumed" in game_stats
        assert "total_food_wasted" in game_stats
        assert "simulation_time" in game_stats

    def test_life_form_types_is_dict(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that life_form_types is a dict."""
        stats = simulation_statistics
        
        summary = stats.get_statistics_summary()
        
        assert isinstance(summary["life_form_types"], dict)

    def test_summary_updates_after_operations(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that summary reflects recent operations."""
        stats = simulation_statistics
        
        # Perform some operations
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.record_life_form_death(
            "lf_001", "eaten", 100.0, 0.0, 0.0, 0, 0, 0, 0, 0.0
        )
        
        summary = stats.get_statistics_summary()
        
        assert summary["game_statistics"]["total_life_forms_created"] == 1
        assert summary["game_statistics"]["total_deaths"] == 1


class TestGetBestLifeForm:
    """Tests for get_best_life_form method."""

    def test_returns_none_when_empty(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that get_best_life_form returns None when empty."""
        stats = simulation_statistics
        
        best = stats.get_best_life_form("Emojai")
        
        assert best is None

    def test_returns_best_when_multiple(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that get_best_life_form returns the best."""
        stats = simulation_statistics
        
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.life_form_stats["lf_001"].fitness = 100.0
        
        stats.record_life_form_creation("lf_002", "Emojai")
        stats.life_form_stats["lf_002"].fitness = 200.0
        
        stats.record_life_form_creation("lf_003", "Emojai")
        stats.life_form_stats["lf_003"].fitness = 150.0
        
        best = stats.get_best_life_form("Emojai")
        
        assert best is not None
        assert best.fitness == 200.0
        assert best.id == "lf_002"

    def test_returns_correct_type(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that get_best_life_form returns correct type."""
        stats = simulation_statistics
        
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.life_form_stats["lf_001"].fitness = 100.0
        
        best = stats.get_best_life_form("Emojai")
        
        assert isinstance(best, LifeFormStatistics)

    def test_returns_none_for_unknown_type(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that get_best_life_form returns None for unknown type."""
        stats = simulation_statistics
        
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.life_form_stats["lf_001"].fitness = 100.0
        
        best = stats.get_best_life_form("Unknown")
        
        assert best is None


class TestSimulationStatisticsEdgeCases:
    """Tests for edge cases in SimulationStatistics."""

    def test_record_death_for_nonexistent_life_form(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test that recording death for nonexistent life form doesn't crash."""
        stats = simulation_statistics
        
        # Should not raise an exception
        stats.record_life_form_death(
            life_form_id="nonexistent",
            cause="eaten",
            age=100.0,
            health=0.0,
            stamina=0.0,
            successful_actions=0,
            failed_actions=0,
            kills=0,
            offspring_count=0,
            fitness=0.0,
        )

    def test_get_best_life_form_with_same_fitness(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test get_best_life_form with same fitness values."""
        stats = simulation_statistics
        
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.life_form_stats["lf_001"].fitness = 100.0
        
        stats.record_life_form_creation("lf_002", "Emojai")
        stats.life_form_stats["lf_002"].fitness = 100.0
        
        best = stats.get_best_life_form("Emojai")
        
        # Should return one of them (first one with max fitness)
        assert best is not None
        assert best.fitness == 100.0

    def test_get_best_life_form_with_zero_fitness(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test get_best_life_form with zero fitness values."""
        stats = simulation_statistics
        
        stats.record_life_form_creation("lf_001", "Emojai")
        stats.life_form_stats["lf_001"].fitness = 0.0
        
        stats.record_life_form_creation("lf_002", "Emojai")
        stats.life_form_stats["lf_002"].fitness = 0.0
        
        best = stats.get_best_life_form("Emojai")
        
        # Should return one of them (first one with max fitness)
        assert best is not None
        assert best.fitness == 0.0

    def test_multiple_simulations(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test multiple sequential simulations."""
        stats = simulation_statistics
        
        for _ in range(3):
            stats.start_simulation()
            stats.record_life_form_creation("lf_001", "Emojai")
            stats.record_life_form_death(
                "lf_001", "eaten", 100.0, 0.0, 0.0, 0, 0, 0, 0, 0.0
            )
            stats.end_simulation()
        
        summary = stats.get_statistics_summary()
        
        assert summary["game_statistics"]["total_life_forms_created"] == 3
        assert summary["game_statistics"]["total_deaths"] == 3

    def test_large_number_of_records(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test with a large number of records."""
        stats = simulation_statistics
        
        # Create 100 life forms
        for i in range(100):
            stats.record_life_form_creation(f"lf_{i:03d}", "Emojai")
        
        # Record deaths for all
        for i in range(100):
            stats.record_life_form_death(
                f"lf_{i:03d}", "eaten", 100.0, 0.0, 0.0, 0, 0, 0, 0, 0.0
            )
        
        summary = stats.get_statistics_summary()
        
        assert summary["game_statistics"]["total_life_forms_created"] == 100
        assert summary["game_statistics"]["total_deaths"] == 100


class TestPerformance:
    """Tests for Statistics performance."""

    def test_record_many_life_forms(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test recording many life forms quickly."""
        stats = simulation_statistics
        
        import time
        start = time.time()
        
        for i in range(1000):
            stats.record_life_form_creation(f"lf_{i:03d}", "Emojai")
        
        elapsed = time.time() - start
        
        assert elapsed < 1.0  # Should be fast

    def test_record_many_deaths(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test recording many deaths quickly."""
        stats = simulation_statistics
        
        # Create life forms first
        for i in range(100):
            stats.record_life_form_creation(f"lf_{i:03d}", "Emojai")
        
        import time
        start = time.time()
        
        for i in range(100):
            stats.record_life_form_death(
                f"lf_{i:03d}", "eaten", 100.0, 0.0, 0.0, 0, 0, 0, 0, 0.0
            )
        
        elapsed = time.time() - start
        
        assert elapsed < 1.0  # Should be fast

    def test_get_statistics_summary_performance(
        self, simulation_statistics: SimulationStatistics
    ) -> None:
        """Test get_statistics_summary performance."""
        stats = simulation_statistics
        
        # Create many records
        for i in range(100):
            stats.record_life_form_creation(f"lf_{i:03d}", "Emojai")
        
        import time
        start = time.time()
        
        for _ in range(100):
            summary = stats.get_statistics_summary()
        
        elapsed = time.time() - start
        
        assert elapsed < 1.0  # Should be fast

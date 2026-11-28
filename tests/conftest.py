"""
Pytest configuration and fixtures for Emojai Game tests.

Provides common fixtures and configuration for the entire test suite.
"""

from __future__ import annotations

from pathlib import Path
import tempfile
import shutil
import pytest
from typing import Any
from collections.abc import Generator

# pytest configuration
pytestmark = pytest.mark.unit


@pytest.fixture(scope="function")
def sample_life_form() -> dict:
    """Create a minimal sample life form configuration for testing."""
    return {
        "id": "lf_001",
        "name": "TestLifeForm",
        "emoji": "🤖",
        "x": 5,
        "y": 5,
        "energy": 100,
        "age": 0,
        "state": "idle",
    }


@pytest.fixture(scope="function")
def sample_brain() -> dict:
    """Create a minimal sample brain configuration for testing."""
    return {
        "id": "brain_001",
        "name": "TestBrain",
        "neurons": 10,
        "connections": 20,
        "energy_consumption": 5,
    }


@pytest.fixture(scope="function")
def sample_config() -> dict:
    """Create a minimal sample configuration for testing."""
    return {
        "world_size": {"width": 20, "height": 20},
        "max_life_forms": 100,
        "tick_rate": 100,
        "seed": 42,
    }


@pytest.fixture(scope="function")
def temp_directory() -> Generator[Path, None, None]:
    """Create a temporary directory for testing."""
    temp_dir = tempfile.mkdtemp()
    try:
        yield Path(temp_dir)
    finally:
        shutil.rmtree(temp_dir)


@pytest.fixture(scope="function")
def temp_file(temp_directory: Path) -> Path:
    """Create a temporary file for testing."""
    temp_file = temp_directory / "temp_test.txt"
    temp_file.touch()
    return temp_file


@pytest.fixture(scope="function")
def mock_pygame(mocker: Any) -> Any:
    """Mock pytest module for tests without actual pytest functionality."""
    return mocker


@pytest.fixture(scope="function")
def action_registry() -> Any:
    """Create an action registry instance for testing."""
    from src.actions.registry import ActionRegistry

    return ActionRegistry()


# ============== Core Module Fixtures ==============


@pytest.fixture
def life_cycle_manager() -> Any:
    """Create a LifeCycleManager instance with default values."""
    from src.core.lifecycle import LifeCycleManager

    return LifeCycleManager()


@pytest.fixture
def life_cycle_manager_with_values() -> Any:
    """Create a LifeCycleManager instance with custom values."""
    from src.core.lifecycle import LifeCycleManager

    return LifeCycleManager(health=150.0, stamina=120.0, age=5.0)


@pytest.fixture
def reproduction_manager() -> Any:
    """Create a ReproductionManager instance."""
    from src.core.lifecycle import ReproductionManager

    return ReproductionManager(mother=None, father=None, mutation_rate=0.04)


@pytest.fixture
def gene() -> Any:
    """Create a Gene instance."""
    from src.core.genetics import Gene

    return Gene(name="test_gene", value=1.5, dominant=True)


@pytest.fixture
def genotype() -> Any:
    """Create a Genotype instance with some genes."""
    from src.core.genetics import Gene, Genotype

    gene1 = Gene(name="gene1", value=1.0)
    gene2 = Gene(name="gene2", value=2.0)
    return Genotype([gene1, gene2])


@pytest.fixture
def physics_engine() -> Any:
    """Create a PhysicsEngine instance."""
    from src.core.physics import PhysicsEngine

    return PhysicsEngine(grid_size=50)


@pytest.fixture
def grid_movement(physics_engine: Any) -> Any:
    """Create a GridMovement instance."""
    from src.core.physics import GridMovement

    return GridMovement(physics=physics_engine)

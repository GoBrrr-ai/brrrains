"""
Pytest fixtures and configuration for entity tests.

Provides common fixtures and configuration for entity class testing.
"""

from __future__ import annotations

import pytest
from typing import Any
from unittest.mock import MagicMock

# Import the modules to be tested
from src.entities.base import LifeForm as BaseLifeForm
from src.entities.life_form import LifeForm
from src.entities.emojai import Emojai
from src.entities.zombie import Zombie
from src.entities.food import Food
from src.entities.grid_cell import GridCell
from src.actions.registry import ACTION_REGISTRY, IDLE, EAT, ATTACK, DEFEND


@pytest.fixture
def mock_world() -> Any:
    """Create a mock World instance."""
    world = MagicMock()
    world.life_form_health = 100.0
    world.life_form_stamina = 100.0
    world.life_form_age = 0.0
    world.remove_life_form = MagicMock()
    return world


@pytest.fixture
def mock_brain() -> Any:
    """Create a mock NeuralBrain instance."""
    brain = MagicMock()
    brain.brain_structure = {
        "input_size": 32,
        "output_size": 10,
        "hidden_layers": [16, 8],
    }
    brain.forward = MagicMock(return_value=(0, 0))
    brain.decide_action = MagicMock(return_value=IDLE)
    brain.store_brain = MagicMock(return_value={})
    brain.load_brain = MagicMock()
    brain.mutate_brain_structure = MagicMock(return_value={})
    brain.crossover_brain_structure = MagicMock(return_value={})
    brain.remember_action_outcome = MagicMock()
    return brain


@pytest.fixture
def base_life_form_init_kwargs() -> dict:
    """Return standard initialization kwargs for LifeForm."""
    return {
        "health": 100.0,
        "stamina": 100.0,
        "age": 0.0,
        "x": 0,
        "y": 0,
    }


@pytest.fixture
def sample_position() -> tuple[int, int]:
    """Return a sample position tuple."""
    return (5, 5)


@pytest.fixture
def sample_food_amount() -> int:
    """Return a sample food amount."""
    return 42


@pytest.fixture
def sample_life_form_health() -> float:
    """Return sample life form health value."""
    return 100.0


@pytest.fixture
def sample_life_form_stamina() -> float:
    """Return sample life form stamina value."""
    return 100.0


# Action constants fixtures
@pytest.fixture
def action_idle() -> int:
    """Return IDLE action ID."""
    return IDLE


@pytest.fixture
def action_eat() -> int:
    """Return EAT action ID."""
    return EAT


@pytest.fixture
def action_attack() -> int:
    """Return ATTACK action ID."""
    return ATTACK


@pytest.fixture
def action_defend() -> int:
    """Return DEFEND action ID."""
    return DEFEND


# Position fixtures
@pytest.fixture
def origin_position() -> tuple[int, int]:
    """Return origin position (0, 0)."""
    return (0, 0)


@pytest.fixture
def center_position() -> tuple[int, int]:
    """Return center position (10, 10)."""
    return (10, 10)


@pytest.fixture
def edge_position() -> tuple[int, int]:
    """Return edge position (0, 0)."""
    return (0, 0)


@pytest.fixture
def far_position() -> tuple[int, int]:
    """Return far position (100, 100)."""
    return (100, 100)

"""
Pytest configuration and fixtures for brain module tests.

Provides common fixtures and configuration for brain module testing.
"""

from __future__ import annotations

import shutil
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
import torch

if TYPE_CHECKING:
    from typing import Any


# Mark all tests in this directory as unit tests
pytestmark = pytest.mark.unit


# ============== Mock LifeForm Fixture ==============


@pytest.fixture
def mock_life_form(mocker: Any) -> Any:
    """Create a mock LifeForm with environment and settings."""
    life_form = mocker.Mock()
    life_form.id = "test_lf_001"
    life_form.name = "TestLifeForm"
    life_form.position = (5, 5)
    life_form.age = 10
    life_form.energy = 100
    life_form.state = "idle"
    life_form.action = 0
    life_form.SELF_ENV_MAP_SQUARE = 1.0
    life_form.is_life_form = False

    # Create mock environment with settings
    env = mocker.Mock()
    env.size = 20
    env.settings = mocker.Mock()
    env.settings.brain_sight_range_range = (1, 5)
    env.settings.brain_hidden_rnn_size_range = (16, 512)
    env.settings.brain_max_past_actions_range = (3, 10)
    env.settings.brain_hidden_lstm_size_range = (16, 512)
    env.settings.brain_optimizers = ["Adam", "AdamW", "RMSprop", "Adadelta", "Adamax"]
    env.settings.brain_activations = ["relu", "leaky_relu"]
    env.settings.brain_epsilon_range = (0.01, 0.3)
    env.settings.brain_negative_slope_range = (0.01, 0.1)
    env.settings.brain_dropout_rate_range = (0.05, 0.5)
    env.settings.brain_mutation_rate_range = (0.01, 0.15)
    env.settings.brain_learning_rate_range = (0.01, 0.15)
    env.settings.brain_num_hidden_layers_range = (1, 7)
    env.settings.brain_hidden_layers_size_range = (16, 512)
    env.settings.world_has_borders = True

    # Create mock grid
    grid = mocker.Mock()
    grid.get_value = mocker.Mock(return_value=0)

    env.grid = grid
    env.settings.world_has_borders = True
    env.render_network_graph = False
    env.initial_weights_path = None
    env.inherit_brain_state = False

    life_form.environment = env

    # Mock methods
    life_form.die = mocker.Mock()
    life_form.calculate_success_rate = mocker.Mock(return_value=0.5)
    life_form.get_input_attributes_size = mocker.Mock(return_value=10)

    return life_form


# ============== Sample Brain Structure Fixtures ==============


@pytest.fixture
def sample_brain_structure() -> dict[str, Any]:
    """Create a sample brain structure configuration."""
    return {
        "input_size": 128,
        "output_size": 10,
        "hidden_layers": [128, 64],
        "hidden_rnn_size": 128,
        "max_past_actions": 5,
        "hidden_lstm_size": 128,
        "optimizer": "Adam",
        "activation": "relu",
        "epsilon": 0.1,
        "negative_slope": 0.01,
        "dropout_rate": 0.1,
        "mutation_rate": 0.05,
        "learning_rate": 0.01,
        "sight_range": 3,
        "use_rnn": False,
        "use_lstm": False,
    }


@pytest.fixture
def sample_brain_structure_with_rnn() -> dict[str, Any]:
    """Create a brain structure with RNN enabled."""
    structure = sample_brain_structure()
    structure["use_rnn"] = True
    structure["use_lstm"] = False
    return structure


@pytest.fixture
def sample_brain_structure_with_lstm() -> dict[str, Any]:
    """Create a brain structure with LSTM enabled."""
    structure = sample_brain_structure()
    structure["use_rnn"] = False
    structure["use_lstm"] = True
    return structure


@pytest.fixture
def sample_brain_structure_with_both() -> dict[str, Any]:
    """Create a brain structure with both RNN and LSTM enabled."""
    structure = sample_brain_structure()
    structure["use_rnn"] = True
    structure["use_lstm"] = True
    return structure


# ============== Temporary Directory Fixtures ==============


@pytest.fixture
def temp_brain_dir() -> Any:
    """Create a temporary directory for brain save/load tests."""
    temp_dir = tempfile.mkdtemp()
    try:
        yield Path(temp_dir)
    finally:
        shutil.rmtree(temp_dir)


@pytest.fixture
def temp_brain_file(temp_brain_dir: Path) -> Path:
    """Create a temporary file path for brain save/load tests."""
    return temp_brain_dir / "test_brain.pt"


# ============== Model State Dictionary Fixtures ==============


@pytest.fixture
def sample_model_state_dict() -> dict[str, torch.Tensor]:
    """Create a sample model state dictionary for testing."""
    return {
        "0.weight": torch.randn(128, 128),
        "0.bias": torch.randn(128),
        "1.weight": torch.randn(64, 128),
        "1.bias": torch.randn(64),
        "3.weight": torch.randn(10, 64),
        "3.bias": torch.randn(10),
    }


@pytest.fixture
def sample_model_state_dict_2() -> dict[str, torch.Tensor]:
    """Create a second sample model state dictionary for crossover testing."""
    return {
        "0.weight": torch.randn(128, 128),
        "0.bias": torch.randn(128),
        "1.weight": torch.randn(64, 128),
        "1.bias": torch.randn(64),
        "3.weight": torch.randn(10, 64),
        "3.bias": torch.randn(10),
    }


# ============== LSTM State Fixtures ==============


@pytest.fixture
def sample_lstm_states() -> tuple[torch.Tensor, torch.Tensor]:
    """Create sample LSTM hidden and cell states."""
    hidden = torch.randn(1, 1, 128)
    cell = torch.randn(1, 1, 128)
    return (hidden, cell)


@pytest.fixture
def sample_lstm_states_2() -> tuple[torch.Tensor, torch.Tensor]:
    """Create a second set of LSTM states for crossover testing."""
    hidden = torch.randn(1, 1, 128)
    cell = torch.randn(1, 1, 128)
    return (hidden, cell)


# ============== Environment Map Fixtures ==============


@pytest.fixture
def sample_env_map() -> list[list[float]]:
    """Create a sample environment map."""
    return [
        [-1.0, -1.0, -1.0, -1.0, -1.0],
        [-1.0, -1.0, -1.0, -1.0, -1.0],
        [-1.0, -1.0, 1.0, -1.0, -1.0],
        [-1.0, -1.0, -1.0, -1.0, -1.0],
        [-1.0, -1.0, -1.0, -1.0, -1.0],
    ]

"""
Pytest configuration and fixtures for simulation tests.

Provides common fixtures and configuration for simulation module testing.
"""

from __future__ import annotations

import pytest
from typing import Any
from unittest.mock import MagicMock, Mock, patch

# Import the modules to be tested
from src.simulation.world import SimulationWorld
from src.simulation.grid import GridManager
from src.simulation.statistics import (
    SimulationStatistics,
    GameStatistics,
    LifeFormStatistics,
)


@pytest.fixture
def mock_args() -> Any:
    """Create a mock args object with simulation configuration."""
    args = MagicMock()
    args.world_size = 20
    args.world_cell_size = 1
    args.food_spawn_rate = 0.1
    args.population_num = 40
    args.life_form_health = 100.0
    args.life_form_stamina = 100.0
    args.initial_food_count = 10
    args.inherit_brain_structure = False
    args.inherit_brain_state = False
    args.render_network_graph = False
    args.pick_best_population_percent = 0.1
    args.population_limit = 100
    args.load_weights = None
    args.brain_epsilon_range = (0.0, 0.5)
    return args


@pytest.fixture
def mock_life_form_class() -> Any:
    """Create a mock LifeForm class."""
    with patch("src.entities.life_form.LifeForm") as mock_class:
        mock_instance = MagicMock()
        mock_instance.type = "Emojai"
        mock_instance.sex = "male"
        mock_instance.health = 100.0
        mock_instance.stamina = 100.0
        mock_instance.brain = MagicMock()
        mock_instance.brain.brain_structure = {"input_size": 32}
        mock_instance.brain.store_brain = MagicMock(return_value={})
        mock_instance.brain.save_brain = MagicMock()
        mock_instance.position = (5, 5)
        mock_instance.calculate_fitness = MagicMock(return_value=100.0)
        mock_instance.mate = MagicMock()
        mock_class.return_value = mock_instance
        yield mock_class


@pytest.fixture
def mock_life_form() -> Any:
    """Create a mock LifeForm instance."""
    life_form = MagicMock()
    life_form.type = "Emojai"
    life_form.id = "lf_001"
    life_form.name = "TestLifeForm"
    life_form.surname = "Test"
    life_form.health = 100.0
    life_form.stamina = 100.0
    life_form.age = 0.0
    life_form.sex = "male"
    life_form.position = (5, 5)
    life_form.brain = MagicMock()
    life_form.brain.brain_structure = {"input_size": 32}
    life_form.brain.store_brain = MagicMock(return_value={})
    life_form.brain.save_brain = MagicMock()
    life_form.brain.load_brain = MagicMock()
    life_form.calculate_fitness = MagicMock(return_value=100.0)
    life_form.successful_actions = 10
    life_form.failed_actions = 2
    life_form.kills = 3
    life_form.mate = MagicMock()
    # Add is_life_form attribute for isinstance checks
    life_form.is_life_form = True
    # Set __class__ for isinstance checks
    from src.entities.base import LifeForm

    life_form.__class__ = LifeForm
    return life_form


@pytest.fixture
def mock_food() -> Any:
    """Create a mock Food instance."""
    food = MagicMock()
    food.position = (10, 10)
    food.replenish_amount = 40.0
    food.is_food = True
    yield food


@pytest.fixture
def mock_world(mock_args: Any, mock_life_form_class: Any) -> Any:
    """Create a mock SimulationWorld instance."""
    # Create world with mocked dependencies
    world = SimulationWorld.__new__(SimulationWorld)
    world.args = mock_args
    world.size = mock_args.world_size
    world.cell_size = mock_args.world_cell_size
    world.food_spawn_rate = mock_args.food_spawn_rate
    world.population_num = mock_args.population_num
    world.life_form_health = mock_args.life_form_health
    world.life_form_stamina = mock_args.life_form_stamina
    world.initial_food_count = mock_args.initial_food_count
    world.inherit_brain_structure = mock_args.inherit_brain_structure
    world.inherit_brain_state = mock_args.inherit_brain_state
    world.render_network_graph = mock_args.render_network_graph
    world.pick_best_population_percent = mock_args.pick_best_population_percent
    world.population_limit = mock_args.population_limit

    world.population = []
    world.dead_population = []
    world.food = []
    world.grid = None  # Will be set by GridManager
    world.statistics = None  # Will be set by SimulationStatistics
    world.population_statistics = {}
    world.initial_weights_path = None
    world.generations = 0
    world.initial_brain_structure = None
    world.OUT_OF_MAP_SQUARE = -1
    world.force_pause = False

    world.life_forms = {
        "Emojai": {
            "class": mock_life_form_class,
            "population_num": 40,
            "inherit_brain": False,
            "pick_best_percent": 0.1,
            "env_map_representation_sex": [1, 2],
        },
        "Zombie": {
            "class": None,
            "population_num": 10,
            "inherit_brain": False,
            "pick_best_percent": 0.1,
            "env_map_representation_sex": [9],
        },
    }

    world.best_life_form = {
        "Emojai": None,
        "Zombie": None,
    }
    world.best_life_form_brain = {
        "Emojai": None,
        "Zombie": None,
    }
    world.best_life_form_score = {
        "Emojai": 0,
        "Zombie": 0,
    }

    yield world


@pytest.fixture
def grid_manager(mock_world: Any) -> Any:
    """Create a GridManager instance for testing."""
    # Create a mock world with proper grid
    from src.simulation.grid import GridManager

    # Mock the world's grid reference
    mock_world.grid = None

    # Create a simple GridManager without world dependency issues
    with patch("src.simulation.grid.GridManager"):
        grid = GridManager(size=20, world=mock_world)
    yield grid


@pytest.fixture
def simulation_statistics() -> SimulationStatistics:
    """Create a SimulationStatistics instance for testing."""
    stats = SimulationStatistics()
    yield stats


@pytest.fixture
def life_form_statistics() -> LifeFormStatistics:
    """Create a LifeFormStatistics instance for testing."""
    stats = LifeFormStatistics(
        id="lf_001",
        type="Emojai",
        generation=1,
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
    yield stats


@pytest.fixture
def game_statistics() -> GameStatistics:
    """Create a GameStatistics instance for testing."""
    stats = GameStatistics(
        generation=1,
        total_life_forms_created=100,
        total_deaths=50,
        total_offspring=30,
        total_food_consumed=200,
        total_food_wasted=20,
    )
    yield stats


@pytest.fixture
def sample_position() -> tuple[int, int]:
    """Return a sample position tuple."""
    return (10, 10)


@pytest.fixture
def sample_position_origin() -> tuple[int, int]:
    """Return origin position tuple."""
    return (0, 0)


@pytest.fixture
def sample_position_edge() -> tuple[int, int]:
    """Return edge position tuple."""
    return (19, 19)


@pytest.fixture
def sample_position_outside() -> tuple[int, int]:
    """Return position outside grid bounds."""
    return (25, 25)


@pytest.fixture
def sample_brain_structure() -> dict[str, Any]:
    """Return a sample brain structure."""
    return {
        "input_size": 32,
        "output_size": 10,
        "hidden_layers": [16, 8],
        "epsilon": 0.5,
    }


@pytest.fixture
def sample_world_args() -> dict[str, Any]:
    """Return sample world configuration arguments."""
    return {
        "world_size": 20,
        "world_cell_size": 1,
        "food_spawn_rate": 0.1,
        "population_num": 40,
        "life_form_health": 100.0,
        "life_form_stamina": 100.0,
        "initial_food_count": 10,
        "inherit_brain_structure": False,
        "inherit_brain_state": False,
        "render_network_graph": False,
        "pick_best_population_percent": 0.1,
        "population_limit": 100,
    }


# Grid-related fixtures


@pytest.fixture
def grid_empty_20x20() -> int:
    """Return empty grid size."""
    return 20


@pytest.fixture
def grid_small_5x5() -> int:
    """Return small grid size."""
    return 5


@pytest.fixture
def grid_large_50x50() -> int:
    """Return large grid size."""
    return 50


# Additional fixtures for comprehensive testing


@pytest.fixture
def empty_grid_world(mock_args: Any) -> Any:
    """Create world with empty grid."""
    with patch("src.simulation.world.GridManager"):
        with patch("src.simulation.world.SimulationStatistics"):
            world = SimulationWorld.__new__(SimulationWorld)
            world.args = mock_args
            world.size = mock_args.world_size
            world.cell_size = mock_args.world_cell_size
            world.food_spawn_rate = mock_args.food_spawn_rate
            world.population_num = mock_args.population_num
            world.life_form_health = mock_args.life_form_health
            world.life_form_stamina = mock_args.life_form_stamina
            world.initial_food_count = mock_args.initial_food_count
            world.inherit_brain_structure = mock_args.inherit_brain_structure
            world.inherit_brain_state = mock_args.inherit_brain_state
            world.render_network_graph = mock_args.render_network_graph
            world.pick_best_population_percent = mock_args.pick_best_population_percent
            world.population_limit = mock_args.population_limit
            world.population = []
            world.dead_population = []
            world.food = []
            world.grid = MagicMock()
            world.statistics = MagicMock()
            world.population_statistics = {}
            world.initial_weights_path = None
            world.generations = 0
            world.initial_brain_structure = None
            world.OUT_OF_MAP_SQUARE = -1
            world.force_pause = False
            world.life_forms = {
                "Emojai": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [1, 2],
                },
                "Zombie": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [9],
                },
            }
            world.best_life_form = {"Emojai": None, "Zombie": None}
            world.best_life_form_brain = {"Emojai": None, "Zombie": None}
            world.best_life_form_score = {"Emojai": 0, "Zombie": 0}
            yield world


@pytest.fixture
def full_grid_world(mock_args: Any) -> Any:
    """Create world with full grid."""
    with patch("src.simulation.world.GridManager"):
        with patch("src.simulation.world.SimulationStatistics"):
            world = SimulationWorld.__new__(SimulationWorld)
            world.args = mock_args
            world.size = 5  # Small grid for testing
            world.cell_size = mock_args.world_cell_size
            world.food_spawn_rate = mock_args.food_spawn_rate
            world.population_num = mock_args.population_num
            world.life_form_health = mock_args.life_form_health
            world.life_form_stamina = mock_args.life_form_stamina
            world.initial_food_count = mock_args.initial_food_count
            world.inherit_brain_structure = mock_args.inherit_brain_structure
            world.inherit_brain_state = mock_args.inherit_brain_state
            world.render_network_graph = mock_args.render_network_graph
            world.pick_best_population_percent = mock_args.pick_best_population_percent
            world.population_limit = mock_args.population_limit
            world.population = []
            world.dead_population = []
            world.food = []
            world.grid = MagicMock()
            world.statistics = MagicMock()
            world.population_statistics = {}
            world.initial_weights_path = None
            world.generations = 0
            world.initial_brain_structure = None
            world.OUT_OF_MAP_SQUARE = -1
            world.force_pause = False
            world.life_forms = {
                "Emojai": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [1, 2],
                },
                "Zombie": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [9],
                },
            }
            world.best_life_form = {"Emojai": None, "Zombie": None}
            world.best_life_form_brain = {"Emojai": None, "Zombie": None}
            world.best_life_form_score = {"Emojai": 0, "Zombie": 0}
            yield world


@pytest.fixture
def mock_grid_cell_with_value(mock_world: Any) -> Any:
    """Create a GridCell with a value."""
    cell = GridCell((5, 5), mock_world)
    cell.set_value("test_value")
    yield cell


@pytest.fixture
def mock_grid_cell_with_life_form(mock_world: Any, mock_life_form: Any) -> Any:
    """Create a GridCell with a life form."""
    cell = GridCell((5, 5), mock_world)
    cell.set_value(mock_life_form)
    yield cell


@pytest.fixture
def mock_grid_cell_with_food(mock_world: Any, mock_food: Any) -> Any:
    """Create a GridCell with food."""
    cell = GridCell((5, 5), mock_world)
    cell.set_value(mock_food)
    yield cell


@pytest.fixture
def life_form_with_low_health(mock_life_form: Any) -> Any:
    """Create a life form with low health."""
    mock_life_form.health = 1.0
    mock_life_form.max_health = 100.0
    yield mock_life_form


@pytest.fixture
def life_form_with_zero_health(mock_life_form: Any) -> Any:
    """Create a life form with zero health."""
    mock_life_form.health = 0.0
    mock_life_form.max_health = 100.0
    yield mock_life_form


@pytest.fixture
def life_form_with_high_stamina(mock_life_form: Any) -> Any:
    """Create a life form with high stamina."""
    mock_life_form.stamina = 100.0
    mock_life_form.max_stamina = 100.0
    yield mock_life_form


@pytest.fixture
def life_form_with_low_stamina(mock_life_form: Any) -> Any:
    """Create a life form with low stamina."""
    mock_life_form.stamina = 1.0
    mock_life_form.max_stamina = 100.0
    yield mock_life_form


@pytest.fixture
def food_with_zero_replenish(mock_food: Any) -> Any:
    """Create food with zero replenish amount."""
    mock_food.replenish_amount = 0.0
    yield mock_food


@pytest.fixture
def food_with_low_replenish(mock_food: Any) -> Any:
    """Create food with low replenish amount."""
    mock_food.replenish_amount = 5.0
    yield mock_food


@pytest.fixture
def sample_brain_structure_min() -> dict[str, Any]:
    """Return a minimal brain structure."""
    return {
        "input_size": 32,
        "output_size": 10,
        "hidden_layers": [],
        "epsilon": 0.01,
        "sight_range": 1,
        "use_rnn": False,
        "use_lstm": False,
    }


@pytest.fixture
def sample_brain_structure_max() -> dict[str, Any]:
    """Return a brain structure with max settings."""
    return {
        "input_size": 100,
        "output_size": 10,
        "hidden_layers": [256, 128, 64],
        "epsilon": 0.3,
        "sight_range": 5,
        "use_rnn": True,
        "use_lstm": True,
        "hidden_rnn_size": 512,
        "hidden_lstm_size": 512,
        "max_past_actions": 10,
    }


@pytest.fixture
def sample_brain_structure_medium() -> dict[str, Any]:
    """Return a brain structure with medium settings."""
    return {
        "input_size": 50,
        "output_size": 10,
        "hidden_layers": [64, 32],
        "epsilon": 0.1,
        "sight_range": 2,
        "use_rnn": False,
        "use_lstm": True,
        "hidden_lstm_size": 128,
        "max_past_actions": 5,
    }


# Fixture for empty world
@pytest.fixture
def empty_world(mock_args: Any) -> Any:
    """Create a world with zero population and no food."""
    with patch("src.simulation.world.GridManager"):
        with patch("src.simulation.world.SimulationStatistics"):
            world = SimulationWorld.__new__(SimulationWorld)
            world.args = mock_args
            world.size = 10
            world.cell_size = 1
            world.food_spawn_rate = 0.0
            world.population_num = 0
            world.life_form_health = 100.0
            world.life_form_stamina = 100.0
            world.initial_food_count = 0
            world.inherit_brain_structure = False
            world.inherit_brain_state = False
            world.render_network_graph = False
            world.pick_best_population_percent = 0.0
            world.population_limit = 100
            world.population = []
            world.dead_population = []
            world.food = []
            world.grid = MagicMock()
            world.statistics = MagicMock()
            world.population_statistics = {}
            world.initial_weights_path = None
            world.generations = 0
            world.initial_brain_structure = None
            world.OUT_OF_MAP_SQUARE = -1
            world.force_pause = False
            world.life_forms = {
                "Emojai": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.0,
                    "env_map_representation_sex": [1, 2],
                },
                "Zombie": {
                    "class": MagicMock(),
                    "population_num": 0,
                    "inherit_brain": False,
                    "pick_best_percent": 0.0,
                    "env_map_representation_sex": [9],
                },
            }
            world.best_life_form = {"Emojai": None, "Zombie": None}
            world.best_life_form_brain = {"Emojai": None, "Zombie": None}
            world.best_life_form_score = {"Emojai": 0, "Zombie": 0}
            yield world


# Fixture for large world
@pytest.fixture
def large_world(mock_args: Any) -> Any:
    """Create a world with large grid size."""
    mock_args.world_size = 50
    mock_args.population_num = 100
    mock_args.food_spawn_rate = 0.05

    with patch("src.simulation.world.GridManager"):
        with patch("src.simulation.world.SimulationStatistics"):
            world = SimulationWorld.__new__(SimulationWorld)
            world.args = mock_args
            world.size = 50
            world.cell_size = 1
            world.food_spawn_rate = 0.05
            world.population_num = 100
            world.life_form_health = 100.0
            world.life_form_stamina = 100.0
            world.initial_food_count = 50
            world.inherit_brain_structure = False
            world.inherit_brain_state = False
            world.render_network_graph = False
            world.pick_best_population_percent = 0.1
            world.population_limit = 200
            world.population = []
            world.dead_population = []
            world.food = []
            world.grid = MagicMock()
            world.statistics = MagicMock()
            world.population_statistics = {}
            world.initial_weights_path = None
            world.generations = 0
            world.initial_brain_structure = None
            world.OUT_OF_MAP_SQUARE = -1
            world.force_pause = False
            world.life_forms = {
                "Emojai": {
                    "class": MagicMock(),
                    "population_num": 100,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [1, 2],
                },
                "Zombie": {
                    "class": MagicMock(),
                    "population_num": 50,
                    "inherit_brain": False,
                    "pick_best_percent": 0.1,
                    "env_map_representation_sex": [9],
                },
            }
            world.best_life_form = {"Emojai": None, "Zombie": None}
            world.best_life_form_brain = {"Emojai": None, "Zombie": None}
            world.best_life_form_score = {"Emojai": 0, "Zombie": 0}
            yield world

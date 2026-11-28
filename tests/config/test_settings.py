"""Tests for the settings module."""

from __future__ import annotations

import pytest

from src.config.settings import GameSettings


class TestGameSettingsDefaultValues:
    """Tests for GameSettings default values."""

    def test_grid_size_default(self) -> None:
        """Test that grid_size has correct default value."""
        settings = GameSettings()
        assert settings.grid_size == 30

    def test_max_rounds_default(self) -> None:
        """Test that max_rounds has correct default value."""
        settings = GameSettings()
        assert settings.max_rounds == 1000

    def test_fps_default(self) -> None:
        """Test that fps has correct default value."""
        settings = GameSettings()
        assert settings.fps == 60

    def test_initial_pop_default(self) -> None:
        """Test that initial_pop has correct default value."""
        settings = GameSettings()
        assert settings.initial_pop == 50

    def test_population_limit_default(self) -> None:
        """Test that population_limit has correct default value."""
        settings = GameSettings()
        assert settings.population_limit == 300

    def test_initial_food_count_default(self) -> None:
        """Test that initial_food_count has correct default value."""
        settings = GameSettings()
        assert settings.initial_food_count == 10

    def test_food_spawn_rate_default(self) -> None:
        """Test that food_spawn_rate has correct default value."""
        settings = GameSettings()
        assert settings.food_spawn_rate == 0.2

    def test_life_form_health_default(self) -> None:
        """Test that life_form_health has correct default value."""
        settings = GameSettings()
        assert settings.life_form_health == 200

    def test_life_form_max_age_default(self) -> None:
        """Test that life_form_max_age has correct default value."""
        settings = GameSettings()
        assert settings.life_form_max_age == 100

    def test_life_form_stamina_default(self) -> None:
        """Test that life_form_stamina has correct default value."""
        settings = GameSettings()
        assert settings.life_form_stamina == 200

    def test_pick_best_population_percent_default(self) -> None:
        """Test that pick_best_population_percent has correct default value."""
        settings = GameSettings()
        assert settings.pick_best_population_percent == 0.1

    def test_screen_size_default(self) -> None:
        """Test that screen_size has correct default value."""
        settings = GameSettings()
        assert settings.screen_size == (900, 900)

    def test_world_cell_size_default(self) -> None:
        """Test that world_cell_size has correct default value."""
        settings = GameSettings()
        assert settings.world_cell_size == 30


class TestGameSettingsBrainConfiguration:
    """Tests for brain configuration default values."""

    def test_brain_num_hidden_layers_range_default(self) -> None:
        """Test brain_num_hidden_layers_range default."""
        settings = GameSettings()
        assert settings.brain_num_hidden_layers_range == (1, 7)

    def test_brain_hidden_layers_size_range_default(self) -> None:
        """Test brain_hidden_layers_size_range default."""
        settings = GameSettings()
        assert settings.brain_hidden_layers_size_range == (16, 512)

    def test_brain_hidden_rnn_size_range_default(self) -> None:
        """Test brain_hidden_rnn_size_range default."""
        settings = GameSettings()
        assert settings.brain_hidden_rnn_size_range == (16, 512)

    def test_brain_hidden_lstm_size_range_default(self) -> None:
        """Test brain_hidden_lstm_size_range default."""
        settings = GameSettings()
        assert settings.brain_hidden_lstm_size_range == (16, 512)

    def test_brain_max_past_actions_range_default(self) -> None:
        """Test brain_max_past_actions_range default."""
        settings = GameSettings()
        assert settings.brain_max_past_actions_range == (3, 10)

    def test_brain_optimizers_default(self) -> None:
        """Test brain_optimizers default list."""
        settings = GameSettings()
        assert settings.brain_optimizers == [
            "Adam",
            "AdamW",
            "RMSprop",
            "Adadelta",
            "Adamax",
        ]

    def test_brain_activations_default(self) -> None:
        """Test brain_activations default list."""
        settings = GameSettings()
        assert settings.brain_activations == ["relu", "leaky_relu"]

    def test_brain_epsilon_range_default(self) -> None:
        """Test brain_epsilon_range default."""
        settings = GameSettings()
        assert settings.brain_epsilon_range == (0.01, 0.3)

    def test_brain_negative_slope_range_default(self) -> None:
        """Test brain_negative_slope_range default."""
        settings = GameSettings()
        assert settings.brain_negative_slope_range == (0.01, 0.1)

    def test_brain_dropout_rate_range_default(self) -> None:
        """Test brain_dropout_rate_range default."""
        settings = GameSettings()
        assert settings.brain_dropout_rate_range == (0.05, 0.5)

    def test_brain_mutation_rate_range_default(self) -> None:
        """Test brain_mutation_rate_range default."""
        settings = GameSettings()
        assert settings.brain_mutation_rate_range == (0.01, 0.15)

    def test_brain_learning_rate_range_default(self) -> None:
        """Test brain_learning_rate_range default."""
        settings = GameSettings()
        assert settings.brain_learning_rate_range == (0.01, 0.15)

    def test_brain_sight_range_range_default(self) -> None:
        """Test brain_sight_range_range default."""
        settings = GameSettings()
        assert settings.brain_sight_range_range == (1, 5)


class TestGameSettingsInheritance:
    """Tests for inheritance configuration default values."""

    def test_inherit_brain_structure_default(self) -> None:
        """Test inherit_brain_structure default."""
        settings = GameSettings()
        assert settings.inherit_brain_structure is True

    def test_inherit_brain_state_default(self) -> None:
        """Test inherit_brain_state default."""
        settings = GameSettings()
        assert settings.inherit_brain_state is False

    def test_render_network_graph_default(self) -> None:
        """Test render_network_graph default."""
        settings = GameSettings()
        assert settings.render_network_graph is True

    def test_world_has_borders_default(self) -> None:
        """Test world_has_borders default."""
        settings = GameSettings()
        assert settings.world_has_borders is False

    def test_load_weights_path_default(self) -> None:
        """Test load_weights_path default."""
        settings = GameSettings()
        assert settings.load_weights_path is None


class TestGameSettingsFieldTypes:
    """Tests for field type validation."""

    def test_grid_size_type(self) -> None:
        """Test grid_size field type."""
        settings = GameSettings()
        assert isinstance(settings.grid_size, int)

    def test_max_rounds_type(self) -> None:
        """Test max_rounds field type."""
        settings = GameSettings()
        assert isinstance(settings.max_rounds, int)

    def test_food_spawn_rate_type(self) -> None:
        """Test food_spawn_rate field type."""
        settings = GameSettings()
        assert isinstance(settings.food_spawn_rate, float)

    def test_screen_size_type(self) -> None:
        """Test screen_size field type."""
        settings = GameSettings()
        assert isinstance(settings.screen_size, tuple)

    def test_brain_optimizers_type(self) -> None:
        """Test brain_optimizers field type."""
        settings = GameSettings()
        assert isinstance(settings.brain_optimizers, list)

    def test_load_weights_path_type(self) -> None:
        """Test load_weights_path field type."""
        settings = GameSettings()
        assert settings.load_weights_path is None or isinstance(
            settings.load_weights_path, str
        )


class TestGameSettingsRangeValidation:
    """Tests for range constraint validation."""

    def test_grid_size_min(self) -> None:
        """Test grid_size minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(grid_size=5)

    def test_grid_size_max(self) -> None:
        """Test grid_size maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(grid_size=150)

    def test_grid_size_boundary_min(self) -> None:
        """Test grid_size at minimum boundary."""
        settings = GameSettings(grid_size=10)
        assert settings.grid_size == 10

    def test_grid_size_boundary_max(self) -> None:
        """Test grid_size at maximum boundary."""
        settings = GameSettings(grid_size=100)
        assert settings.grid_size == 100

    def test_max_rounds_min(self) -> None:
        """Test max_rounds minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(max_rounds=0)

    def test_max_rounds_max(self) -> None:
        """Test max_rounds maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(max_rounds=10001)

    def test_max_rounds_boundary_min(self) -> None:
        """Test max_rounds at minimum boundary."""
        settings = GameSettings(max_rounds=1)
        assert settings.max_rounds == 1

    def test_max_rounds_boundary_max(self) -> None:
        """Test max_rounds at maximum boundary."""
        settings = GameSettings(max_rounds=10000)
        assert settings.max_rounds == 10000

    def test_fps_min(self) -> None:
        """Test fps minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(fps=0)

    def test_fps_max(self) -> None:
        """Test fps maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(fps=241)

    def test_initial_pop_min(self) -> None:
        """Test initial_pop minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(initial_pop=0)

    def test_initial_pop_max(self) -> None:
        """Test initial_pop maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(initial_pop=1001)

    def test_population_limit_min(self) -> None:
        """Test population_limit minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(population_limit=0)

    def test_population_limit_max(self) -> None:
        """Test population_limit maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(population_limit=10001)

    def test_initial_food_count_min(self) -> None:
        """Test initial_food_count minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(initial_food_count=-1)

    def test_initial_food_count_max(self) -> None:
        """Test initial_food_count maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(initial_food_count=501)

    def test_food_spawn_rate_min(self) -> None:
        """Test food_spawn_rate minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(food_spawn_rate=-0.1)

    def test_food_spawn_rate_max(self) -> None:
        """Test food_spawn_rate maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(food_spawn_rate=1.1)

    def test_life_form_health_min(self) -> None:
        """Test life_form_health minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_health=0)

    def test_life_form_health_max(self) -> None:
        """Test life_form_health maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_health=10001)

    def test_life_form_max_age_min(self) -> None:
        """Test life_form_max_age minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_max_age=0)

    def test_life_form_max_age_max(self) -> None:
        """Test life_form_max_age maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_max_age=10001)

    def test_life_form_stamina_min(self) -> None:
        """Test life_form_stamina minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_stamina=0)

    def test_life_form_stamina_max(self) -> None:
        """Test life_form_stamina maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(life_form_stamina=10001)

    def test_pick_best_population_percent_min(self) -> None:
        """Test pick_best_population_percent minimum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(pick_best_population_percent=0.001)

    def test_pick_best_population_percent_max(self) -> None:
        """Test pick_best_population_percent maximum value."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(pick_best_population_percent=1.1)

    def test_brain_num_hidden_layers_range_min(self) -> None:
        """Test brain_num_hidden_layers_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_num_hidden_layers_range=(0, 7))

    def test_brain_hidden_layers_size_range_min(self) -> None:
        """Test brain_hidden_layers_size_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_hidden_layers_size_range=(9, 512))

    def test_brain_epsilon_range_min(self) -> None:
        """Test brain_epsilon_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_epsilon_range=(0.0005, 0.3))

    def test_brain_negative_slope_range_min(self) -> None:
        """Test brain_negative_slope_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_negative_slope_range=(0.0005, 0.1))

    def test_brain_dropout_rate_range_min(self) -> None:
        """Test brain_dropout_rate_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_dropout_rate_range=(-0.01, 0.5))

    def test_brain_mutation_rate_range_min(self) -> None:
        """Test brain_mutation_rate_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_mutation_rate_range=(0.0005, 0.15))

    def test_brain_learning_rate_range_min(self) -> None:
        """Test brain_learning_rate_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_learning_rate_range=(0.0005, 0.15))

    def test_brain_sight_range_range_min(self) -> None:
        """Test brain_sight_range_range validation."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(brain_sight_range_range=(0, 5))


class TestGameSettingsCustomValues:
    """Tests for custom value configuration."""

    def test_custom_grid_size(self) -> None:
        """Test setting custom grid_size."""
        settings = GameSettings(grid_size=50)
        assert settings.grid_size == 50

    def test_custom_max_rounds(self) -> None:
        """Test setting custom max_rounds."""
        settings = GameSettings(max_rounds=5000)
        assert settings.max_rounds == 5000

    def test_custom_initial_pop(self) -> None:
        """Test setting custom initial_pop."""
        settings = GameSettings(initial_pop=100)
        assert settings.initial_pop == 100

    def test_custom_fps(self) -> None:
        """Test setting custom fps."""
        settings = GameSettings(fps=120)
        assert settings.fps == 120

    def test_custom_screen_size(self) -> None:
        """Test setting custom screen_size."""
        settings = GameSettings(screen_size=(1024, 768))
        assert settings.screen_size == (1024, 768)

    def test_custom_brain_optimizers(self) -> None:
        """Test setting custom brain_optimizers."""
        settings = GameSettings(brain_optimizers=["SGD", "Adam"])
        assert settings.brain_optimizers == ["SGD", "Adam"]

    def test_custom_brain_activations(self) -> None:
        """Test setting custom brain_activations."""
        settings = GameSettings(brain_activations=["sigmoid", "tanh"])
        assert settings.brain_activations == ["sigmoid", "tanh"]

    def test_custom_load_weights_path(self) -> None:
        """Test setting custom load_weights_path."""
        settings = GameSettings(load_weights_path="models/best.pt")
        assert settings.load_weights_path == "models/best.pt"


class TestGameSettingsFromEnv:
    """Tests for environment variable loading."""

    def test_from_env_classmethod_exists(self) -> None:
        """Test that from_env classmethod exists."""
        assert hasattr(GameSettings, "from_env")
        assert callable(GameSettings.from_env)

    def test_from_env_returns_settings(self) -> None:
        """Test that from_env returns GameSettings."""
        settings = GameSettings.from_env()
        assert isinstance(settings, GameSettings)


class TestGameSettingsModelConfig:
    """Tests for model configuration."""

    def test_extra_forbid_config(self) -> None:
        """Test that extra fields are forbidden."""
        with pytest.raises(Exception):  # ValidationError
            GameSettings(invalid_field="value")

    def test_model_fields_count(self) -> None:
        """Test that model has expected number of fields."""
        settings = GameSettings()
        field_count = len(settings.model_fields)
        # Count fields to verify completeness
        assert field_count > 20  # We have many fields

    def test_model_dump(self) -> None:
        """Test model_dump method."""
        settings = GameSettings()
        data = settings.model_dump()
        assert isinstance(data, dict)
        assert "grid_size" in data
        assert "max_rounds" in data


class TestGameSettingsEquality:
    """Tests for settings equality."""

    def test_identical_settings_equal(self) -> None:
        """Test that identical settings are equal."""
        settings1 = GameSettings(grid_size=50)
        settings2 = GameSettings(grid_size=50)
        assert settings1 == settings2

    def test_different_settings_not_equal(self) -> None:
        """Test that different settings are not equal."""
        settings1 = GameSettings(grid_size=30)
        settings2 = GameSettings(grid_size=50)
        assert settings1 != settings2

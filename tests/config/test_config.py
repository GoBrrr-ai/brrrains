"""Tests for the config module."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from src.config import ConfigLoader, GameSettings
from src.config.validators import (
    validate_file_path,
    validate_list_of_strings,
    validate_percentage,
    validate_positive,
)


class TestGameSettings:
    """Tests for the GameSettings model."""

    def test_default_values(self) -> None:
        """Test that GameSettings has correct default values."""
        settings = GameSettings()

        assert settings.grid_size == 30
        assert settings.max_rounds == 1000
        assert settings.initial_pop == 50
        assert settings.fps == 60

    def test_model_config(self) -> None:
        """Test that model_config is properly configured."""
        settings = GameSettings()

        assert settings.model_config["extra"] == "forbid"

    def test_field_types(self) -> None:
        """Test that all fields have correct types."""
        settings = GameSettings()

        assert isinstance(settings.grid_size, int)
        assert isinstance(settings.max_rounds, int)
        assert isinstance(settings.initial_pop, int)
        assert isinstance(settings.fps, int)
        assert isinstance(settings.screen_size, tuple)
        assert isinstance(settings.brain_optimizers, list)

    def test_range_constraints(self) -> None:
        """Test that range constraints are applied."""
        # grid_size must be between 10 and 100
        with pytest.raises(Exception):  # ValidationError
            GameSettings(grid_size=5)

        with pytest.raises(Exception):  # ValidationError
            GameSettings(grid_size=150)


class TestValidators:
    """Tests for validation functions."""

    def test_validate_positive(self) -> None:
        """Test validate_positive function."""
        validate_positive(5, "test_field")

        with pytest.raises(ValueError):
            validate_positive(0, "test_field")

        with pytest.raises(ValueError):
            validate_positive(-1, "test_field")

    def test_validate_percentage(self) -> None:
        """Test validate_percentage function."""
        validate_percentage(0.0, "test_field")
        validate_percentage(1.0, "test_field")
        validate_percentage(0.5, "test_field")

        with pytest.raises(ValueError):
            validate_percentage(-0.1, "test_field")

        with pytest.raises(ValueError):
            validate_percentage(1.1, "test_field")

    def test_validate_file_path(self) -> None:
        """Test validate_file_path function."""
        validate_file_path("path/to/file.txt", "test_field")
        validate_file_path(None, "test_field")

        with pytest.raises(ValueError):
            validate_file_path("", "test_field")

    def test_validate_list_of_strings(self) -> None:
        """Test validate_list_of_strings function."""
        validate_list_of_strings(["a", "b", "c"], "test_field")

        with pytest.raises(ValueError):
            validate_list_of_strings([1, 2, 3], "test_field")

        with pytest.raises(ValueError):
            validate_list_of_strings(["a", 1, "c"], "test_field")

    def test_type_alias(self) -> None:
        """Test that Validator type alias is defined."""
        # Validator is a Callable type, we can't use isinstance directly
        # Just check that the function exists and is callable
        assert callable(validate_positive)
        assert callable(validate_percentage)
        assert callable(validate_file_path)
        assert callable(validate_list_of_strings)


class TestConfigLoader:
    """Tests for the ConfigLoader class."""

    def test_default_loader(self, tmp_path: Path) -> None:
        """Test ConfigLoader with default values."""
        loader = ConfigLoader()
        settings = loader.load()

        assert settings.grid_size == 30
        assert settings.initial_pop == 50

    def test_config_file_loader(self, tmp_path: Path) -> None:
        """Test ConfigLoader with configuration file."""
        config_file = tmp_path / "config.json"
        config_data = {
            "grid_size": 50,
            "initial_pop": 100,
        }
        config_file.write_text(json.dumps(config_data))

        loader = ConfigLoader(config_file=str(config_file))
        settings = loader.load()

        assert settings.grid_size == 50
        assert settings.initial_pop == 100

    def test_invalid_config_file(self, tmp_path: Path) -> None:
        """Test ConfigLoader with invalid config file."""
        config_file = tmp_path / "invalid.json"
        config_file.write_text("invalid json")

        loader = ConfigLoader(config_file=str(config_file))

        with pytest.raises(ValueError):
            loader.load()

    def test_nonexistent_config_file(self) -> None:
        """Test ConfigLoader with nonexistent config file."""
        # ConfigLoader raises FileNotFoundError in __init__
        with pytest.raises(FileNotFoundError):
            ConfigLoader(config_file="/nonexistent/file.json")


class TestIntegration:
    """Integration tests for the configuration system."""

    def test_full_workflow(self, tmp_path: Path) -> None:
        """Test the full configuration loading workflow."""
        # Create a config file
        config_file = tmp_path / "game_config.json"
        config_data = {
            "grid_size": 40,
            "initial_pop": 75,
            "max_rounds": 2000,
        }
        config_file.write_text(json.dumps(config_data))

        # Load configuration
        loader = ConfigLoader(config_file=str(config_file))
        settings = loader.load()

        # Verify configuration was loaded correctly
        assert settings.grid_size == 40
        assert settings.initial_pop == 75
        assert settings.max_rounds == 2000

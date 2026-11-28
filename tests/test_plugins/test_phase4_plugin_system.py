"""Tests for the complete plugin system (Phase 4).

This module provides comprehensive tests for:
- Plugin base class and all plugin types
- Plugin registry with categorization
- Plugin validation system
- Plugin loading and registration

All tests use Python 3.12+ features including override and Self.
"""

from __future__ import annotations

from typing import Any

import pytest

from src.plugins.base import (
    EnvironmentPlugin,
    LifeFormPlugin,
    Plugin,
    SimulationPlugin,
    VisualizationPlugin,
)
from src.plugins.registry import PluginRegistry
from src.plugins.validator import PluginLoader, PluginValidator


# ============================================================================
# Test Plugin Base Class
# ============================================================================


class TestPlugin:
    """Tests for the Plugin base class."""

    class SimplePlugin(Plugin):
        """Simple test plugin implementation."""

        def initialize(self) -> None:
            """Initialize the plugin."""

        def process(self, tick: int, data: dict[str, Any]) -> dict[str, Any]:
            """Process data at each tick."""
            return data

    def test_plugin_defaults(self) -> None:
        """Test default plugin properties."""
        plugin = self.SimplePlugin()
        assert plugin.name == "Plugin"
        assert plugin.version == "1.0.0"
        assert plugin.enabled is True
        assert plugin.is_enabled() is True

    def test_plugin_name_setter(self) -> None:
        """Test plugin name setter."""
        plugin = self.SimplePlugin()
        plugin.name = "CustomName"
        assert plugin.name == "CustomName"

    def test_plugin_name_setter_invalid(self) -> None:
        """Test plugin name setter with invalid values."""
        plugin = self.SimplePlugin()

        with pytest.raises(ValueError, match="Plugin name cannot be empty"):
            plugin.name = ""

        with pytest.raises(ValueError, match="Plugin name cannot exceed"):
            plugin.name = "a" * 51  # 51 chars

    def test_plugin_version_setter(self) -> None:
        """Test plugin version setter."""
        plugin = self.SimplePlugin()
        plugin.version = "2.0.0"
        assert plugin.version == "2.0.0"

    def test_plugin_version_setter_invalid(self) -> None:
        """Test plugin version setter with invalid values."""
        plugin = self.SimplePlugin()

        with pytest.raises(ValueError, match="Invalid version format"):
            plugin.version = "invalid"

    def test_enable_disable(self) -> None:
        """Test enable/disable methods."""
        plugin = self.SimplePlugin()
        plugin.disable()
        assert plugin.is_enabled() is False
        plugin.enable()
        assert plugin.is_enabled() is True

    def test_get_info(self) -> None:
        """Test get_info method returns correct structure."""
        plugin = self.SimplePlugin()
        info = plugin.get_info()
        assert "name" in info
        assert "version" in info
        assert "enabled" in info
        assert "config" in info
        assert isinstance(info, dict)

    def test_configure(self) -> None:
        """Test configure method for method chaining."""
        plugin = self.SimplePlugin()
        config = {"key": "value", "number": 42}

        result = plugin.configure(config)
        assert result is plugin  # Method chaining
        assert plugin.config == config


# ============================================================================
# Test Plugin Registry
# ============================================================================


class TestPluginRegistry:
    """Tests for the PluginRegistry class."""

    def test_registry_init(self) -> None:
        """Test registry initialization."""
        registry = PluginRegistry()
        assert len(registry.get_all_plugins()) == 0
        assert len(registry.get_enabled_plugins()) == 0

    def test_register_plugin(self) -> None:
        """Test plugin registration."""
        registry = PluginRegistry()
        plugin = TestPlugin.SimplePlugin()
        registry.register(plugin)
        assert plugin.name in registry.get_all_plugins()
        assert len(registry.get_all_plugins()) == 1

    def test_register_invalid_type_raises_error(self) -> None:
        """Test that registering non-Plugin raises TypeError."""
        registry = PluginRegistry()
        with pytest.raises(TypeError):
            registry.register("not a plugin")

    def test_register_duplicate_raises_error(self) -> None:
        """Test that registering duplicate name raises ValueError."""
        registry = PluginRegistry()
        plugin1 = TestPlugin.SimplePlugin()
        plugin1.name = "Duplicate"
        plugin2 = TestPlugin.SimplePlugin()
        plugin2.name = "Duplicate"

        registry.register(plugin1)
        with pytest.raises(ValueError, match="already registered"):
            registry.register(plugin2)

    def test_unregister_plugin(self) -> None:
        """Test plugin unregistration."""
        registry = PluginRegistry()
        plugin = TestPlugin.SimplePlugin()
        registry.register(plugin)
        result = registry.unregister(plugin.name)
        assert result is True
        assert len(registry.get_all_plugins()) == 0

    def test_unregister_nonexistent_plugin(self) -> None:
        """Test unregistering nonexistent plugin returns False."""
        registry = PluginRegistry()
        result = registry.unregister("nonexistent")
        assert result is False

    def test_enable_plugin(self) -> None:
        """Test plugin enable method."""
        registry = PluginRegistry()
        plugin = TestPlugin.SimplePlugin()
        registry.register(plugin)
        result = registry.enable(plugin.name)
        assert result is True
        assert plugin.is_enabled() is True

    def test_disable_plugin(self) -> None:
        """Test plugin disable method."""
        registry = PluginRegistry()
        plugin = TestPlugin.SimplePlugin()
        registry.register(plugin)
        registry.disable(plugin.name)
        assert plugin.is_enabled() is False

    def test_get_enabled_plugins(self) -> None:
        """Test get_enabled_plugins returns correct plugins."""
        registry = PluginRegistry()
        plugin1 = TestPlugin.SimplePlugin()
        plugin1.name = "Plugin1"
        plugin2 = TestPlugin.SimplePlugin()
        plugin2.name = "Plugin2"
        registry.register(plugin1)
        registry.register(plugin2)
        assert len(registry.get_enabled_plugins()) == 2

        registry.disable("Plugin2")
        assert len(registry.get_enabled_plugins()) == 1
        assert "Plugin1" in registry.get_enabled_plugins()

    def test_get_all_plugins(self) -> None:
        """Test get_all_plugins returns all plugins."""
        registry = PluginRegistry()
        plugin1 = TestPlugin.SimplePlugin()
        plugin1.name = "Plugin1"
        plugin2 = TestPlugin.SimplePlugin()
        plugin2.name = "Plugin2"
        registry.register(plugin1)
        registry.register(plugin2)
        assert len(registry.get_all_plugins()) == 2

    def test_get_plugins_by_type(self) -> None:
        """Test get_plugins_by_type returns correct plugins."""
        registry = PluginRegistry()

        # Create a custom plugin class
        class CustomPlugin(LifeFormPlugin):
            def initialize(self) -> None:
                pass

            def process(self, tick: int, data: dict[str, Any]) -> dict[str, Any]:
                return data

            def modify_brain(
                self, life_form: Any, brain_data: dict[str, Any]
            ) -> dict[str, Any]:
                return brain_data

            def modify_action(
                self,
                life_form: Any,
                action_id: int,
                confidence: float,
            ) -> tuple[int, float]:
                return (action_id, confidence)

        plugin = CustomPlugin()
        plugin.name = "Custom"
        registry.register(plugin)

        # Test get_plugins_by_type
        plugins = registry.get_plugins_by_type(LifeFormPlugin)
        assert "Custom" in plugins

        all_plugins = registry.get_plugins_by_type(Plugin)
        assert "Custom" in all_plugins


# ============================================================================
# Test Plugin Validator
# ============================================================================


class TestPluginValidator:
    """Tests for the PluginValidator class."""

    class InvalidPlugin(Plugin):
        """Invalid plugin missing required methods."""

        def initialize(self) -> None:
            """Initialize - just pass."""

        def process(self, tick: int, data: dict[str, Any]) -> dict[str, Any]:
            """Process - just pass."""
            return data

    class InvalidPluginMissingMethods(Plugin):
        """Invalid plugin missing methods - has name but not process."""

    def test_validate_valid_plugin(self) -> None:
        """Test validation of valid plugin."""
        plugin = TestPlugin.SimplePlugin()
        result = PluginValidator.validate(plugin)
        assert result is True

    def test_validate_invalid_plugin(self) -> None:
        """Test validation of invalid plugin."""

        # Create plugin without name attribute
        class PluginWithoutName(Plugin):
            def initialize(self) -> None:
                pass

            def process(self, tick: int, data: dict[str, Any]) -> dict[str, Any]:
                return data

            def __init__(self) -> None:
                # Don't call super().__init__ - no name attribute
                pass

        plugin = PluginWithoutName()
        result = PluginValidator.validate(plugin)
        assert result is False

    def test_validate_name_valid(self) -> None:
        """Test name validation with valid names."""
        assert PluginValidator.validate_name("valid_name") is True
        assert PluginValidator.validate_name("a") is False  # Too short
        assert PluginValidator.validate_name("ab") is True  # Min length
        assert PluginValidator.validate_name("a" * 50) is True  # Max length
        assert PluginValidator.validate_name("a" * 51) is False  # Too long

    def test_validate_name_invalid(self) -> None:
        """Test name validation with invalid names."""
        assert PluginValidator.validate_name("") is False  # Empty
        assert PluginValidator.validate_name("has spaces") is False  # Spaces
        assert PluginValidator.validate_name("has/slash") is False  # Slash
        assert PluginValidator.validate_name("has\\backslash") is False  # Backslash
        assert PluginValidator.validate_name("has*star") is False  # Star
        assert PluginValidator.validate_name("has:colon") is False  # Colon

    def test_validate_version_valid(self) -> None:
        """Test version validation with valid versions."""
        assert PluginValidator.validate_version("1.0.0") is True
        assert PluginValidator.validate_version("0.1.0") is True
        assert PluginValidator.validate_version("10.20.30") is True
        assert PluginValidator.validate_version("1.0.0-alpha") is True
        assert PluginValidator.validate_version("1.0.0-beta.1") is True

    def test_validate_version_invalid(self) -> None:
        """Test version validation with invalid versions."""
        assert PluginValidator.validate_version("") is False  # Empty
        assert PluginValidator.validate_version("1.0") is False  # Missing patch
        assert PluginValidator.validate_version("1.0.0.0") is False  # Too many parts
        assert PluginValidator.validate_version("v1.0.0") is False  # Invalid prefix
        assert PluginValidator.validate_version("1.0.0-") is False  # Invalid suffix
        assert PluginValidator.validate_version("invalid") is False


# ============================================================================
# Test Plugin Loader
# ============================================================================


class TestPluginLoader:
    """Tests for the PluginLoader class."""

    def test_loader_init(self) -> None:
        """Test loader initialization."""
        loader = PluginLoader()
        assert loader._validator is not None

    def test_loader_with_registry(self) -> None:
        """Test loader with registry registration."""
        registry = PluginRegistry()
        loader = PluginLoader(registry)

        # Create a temporary plugin module file
        import tempfile
        import os

        with tempfile.TemporaryDirectory() as tmpdir:
            module_path = os.path.join(tmpdir, "test_plugin.py")
            with open(module_path, "w") as f:
                f.write("""
from src.plugins.base import Plugin

class TestPlugin(Plugin):
    def initialize(self) -> None:
        pass

    def process(self, tick, data):
        return data

PLUGIN = TestPlugin("TestPlugin", "1.0.0")
""")

            # Load the plugin
            import sys

            sys.path.insert(0, tmpdir)
            try:
                plugin = loader.load("test_plugin")
                assert plugin.name == "TestPlugin"
                assert plugin.version == "1.0.0"

                # Check it was registered
                assert "TestPlugin" in registry.get_all_plugins()
            finally:
                sys.path.remove(tmpdir)

    def test_load_invalid_module_raises_error(self) -> None:
        """Test loading invalid module raises ValueError."""
        loader = PluginLoader()
        with pytest.raises(ValueError, match="Failed to import module"):
            loader.load("nonexistent.module.that.does.not.exist")

    def test_load_no_plugin_in_module(self) -> None:
        """Test loading module without plugin raises ValueError."""
        import tempfile
        import os

        with tempfile.TemporaryDirectory() as tmpdir:
            module_path = os.path.join(tmpdir, "no_plugin.py")
            with open(module_path, "w") as f:
                f.write("""
# No PLUGIN object or Plugin class
x = 1
""")

            import sys

            sys.path.insert(0, tmpdir)
            try:
                loader = PluginLoader()
                with pytest.raises(ValueError, match="No plugin found"):
                    loader.load("no_plugin")
            finally:
                sys.path.remove(tmpdir)

    def test_load_invalid_plugin_raises_error(self) -> None:
        """Test loading plugin with invalid name raises ValueError."""
        import tempfile
        import os

        with tempfile.TemporaryDirectory() as tmpdir:
            module_path = os.path.join(tmpdir, "invalid_name.py")
            with open(module_path, "w") as f:
                f.write("""
from src.plugins.base import Plugin

class InvalidNamePlugin(Plugin):
    def __init__(self):
        super().__init__("a", "1.0.0")  # Too short name

    def initialize(self) -> None:
        pass

    def process(self, tick, data):
        return data

PLUGIN = InvalidNamePlugin()
""")

            import sys

            sys.path.insert(0, tmpdir)
            try:
                loader = PluginLoader()
                with pytest.raises(ValueError, match="Invalid plugin name"):
                    loader.load("invalid_name")
            finally:
                sys.path.remove(tmpdir)

    def test_load_invalid_version_raises_error(self) -> None:
        """Test loading plugin with invalid version raises ValueError."""
        import tempfile
        import os

        with tempfile.TemporaryDirectory() as tmpdir:
            module_path = os.path.join(tmpdir, "invalid_version.py")
            with open(module_path, "w") as f:
                f.write("""
from src.plugins.base import Plugin

class InvalidVersionPlugin(Plugin):
    def __init__(self):
        super().__init__("ValidName", "invalid")

    def initialize(self) -> None:
        pass

    def process(self, tick, data):
        return data

PLUGIN = InvalidVersionPlugin()
""")

            import sys

            sys.path.insert(0, tmpdir)
            try:
                loader = PluginLoader()
                with pytest.raises(ValueError, match="Invalid plugin version"):
                    loader.load("invalid_version")
            finally:
                sys.path.remove(tmpdir)


# ============================================================================
# Test Plugin Types
# ============================================================================


class TestPluginTypes:
    """Tests for specific plugin types."""

    def test_life_form_plugin_abstract_methods(self) -> None:
        """Test LifeFormPlugin abstract methods."""
        with pytest.raises(TypeError):
            # Cannot instantiate abstract class
            LifeFormPlugin()

    def test_environment_plugin_abstract_methods(self) -> None:
        """Test EnvironmentPlugin abstract methods."""
        with pytest.raises(TypeError):
            EnvironmentPlugin()

    def test_simulation_plugin_abstract_methods(self) -> None:
        """Test SimulationPlugin abstract methods."""
        with pytest.raises(TypeError):
            SimulationPlugin()

    def test_visualization_plugin_abstract_methods(self) -> None:
        """Test VisualizationPlugin abstract methods."""
        with pytest.raises(TypeError):
            VisualizationPlugin()

"""Tests for the plugin system.

This module provides basic tests for the simplified plugin system
that implements Phase 3 requirements.
"""

from __future__ import annotations

import pytest

from src.plugins.base import Plugin
from src.plugins.registry import PluginRegistry


class SimplePlugin(Plugin):
    """Simple test plugin."""

    def initialize(self) -> None:
        """Initialize the plugin."""

    def process(self) -> None:
        """Process the plugin."""


class TestPlugin:
    """Tests for the Plugin base class."""

    def test_plugin_defaults(self) -> None:
        """Test default plugin properties."""
        plugin = SimplePlugin()
        assert plugin.name == "Plugin"
        assert plugin.version == "1.0.0"
        assert plugin.enabled is True
        assert plugin.is_enabled() is True

    def test_plugin_name_setter(self) -> None:
        """Test plugin name setter."""
        plugin = SimplePlugin()
        plugin.name = "CustomName"
        assert plugin.name == "CustomName"

    def test_plugin_version_setter(self) -> None:
        """Test plugin version setter."""
        plugin = SimplePlugin()
        plugin.version = "2.0.0"
        assert plugin.version == "2.0.0"

    def test_enable_disable(self) -> None:
        """Test enable/disable methods."""
        plugin = SimplePlugin()
        plugin.disable()
        assert plugin.is_enabled() is False
        plugin.enable()
        assert plugin.is_enabled() is True

    def test_get_info(self) -> None:
        """Test get_info method returns correct structure."""
        plugin = SimplePlugin()
        info = plugin.get_info()
        assert "name" in info
        assert "version" in info
        assert "enabled" in info
        assert isinstance(info, dict)


class TestPluginRegistry:
    """Tests for the PluginRegistry class."""

    def test_registry_init(self) -> None:
        """Test registry initialization."""
        registry = PluginRegistry()
        assert len(registry.get_all_plugins()) == 0

    def test_register_plugin(self) -> None:
        """Test plugin registration."""
        registry = PluginRegistry()
        plugin = SimplePlugin()
        registry.register(plugin)
        assert plugin.name in registry.get_all_plugins()
        assert len(registry.get_all_plugins()) == 1

    def test_register_invalid_type_raises_error(self) -> None:
        """Test that registering non-Plugin raises TypeError."""
        registry = PluginRegistry()
        with pytest.raises(TypeError):
            registry.register("not a plugin")

    def test_unregister_plugin(self) -> None:
        """Test plugin unregistration."""
        registry = PluginRegistry()
        plugin = SimplePlugin()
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
        plugin = SimplePlugin()
        registry.register(plugin)
        result = registry.enable(plugin.name)
        assert result is True
        assert plugin.is_enabled() is True

    def test_disable_plugin(self) -> None:
        """Test plugin disable method."""
        registry = PluginRegistry()
        plugin = SimplePlugin()
        registry.register(plugin)
        registry.disable(plugin.name)
        assert plugin.is_enabled() is False

    def test_get_enabled_plugins(self) -> None:
        """Test get_enabled_plugins returns correct plugins."""
        registry = PluginRegistry()
        plugin1 = SimplePlugin()
        plugin1.name = "Plugin1"
        plugin2 = SimplePlugin()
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
        plugin1 = SimplePlugin()
        plugin1.name = "Plugin1"
        plugin2 = SimplePlugin()
        plugin2.name = "Plugin2"
        registry.register(plugin1)
        registry.register(plugin2)
        assert len(registry.get_all_plugins()) == 2

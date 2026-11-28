"""Tests for the action registry system.

This module provides comprehensive tests for the ActionRegistry class
and the global ACTION_REGISTRY instance.
"""

from __future__ import annotations

from typing import TYPE_CHECKING


if TYPE_CHECKING:
    from src.actions.registry import ActionRegistry


class TestActionConstants:
    """Tests for action constant definitions."""

    def test_idle_action_constant(self) -> None:
        """Test that IDLE constant is defined correctly."""
        from src.actions.registry import IDLE

        assert IDLE == 0

    def test_eat_action_constant(self) -> None:
        """Test that EAT constant is defined correctly."""
        from src.actions.registry import EAT

        assert EAT == 1

    def test_move_up_action_constant(self) -> None:
        """Test that MOVE_UP constant is defined correctly."""
        from src.actions.registry import MOVE_UP

        assert MOVE_UP == 2

    def test_move_down_action_constant(self) -> None:
        """Test that MOVE_DOWN constant is defined correctly."""
        from src.actions.registry import MOVE_DOWN

        assert MOVE_DOWN == 3

    def test_move_left_action_constant(self) -> None:
        """Test that MOVE_LEFT constant is defined correctly."""
        from src.actions.registry import MOVE_LEFT

        assert MOVE_LEFT == 4

    def test_move_right_action_constant(self) -> None:
        """Test that MOVE_RIGHT constant is defined correctly."""
        from src.actions.registry import MOVE_RIGHT

        assert MOVE_RIGHT == 5

    def test_rest_action_constant(self) -> None:
        """Test that REST constant is defined correctly."""
        from src.actions.registry import REST

        assert REST == 6

    def test_mate_action_constant(self) -> None:
        """Test that MATE constant is defined correctly."""
        from src.actions.registry import MATE

        assert MATE == 7

    def test_attack_action_constant(self) -> None:
        """Test that ATTACK constant is defined correctly."""
        from src.actions.registry import ATTACK

        assert ATTACK == 8

    def test_defend_action_constant(self) -> None:
        """Test that DEFEND constant is defined correctly."""
        from src.actions.registry import DEFEND

        assert DEFEND == 9


class TestActionRegistry:
    """Tests for the ActionRegistry class."""

    def test_registry_has_emojai_actions(self, action_registry: ActionRegistry) -> None:
        """Test that registry has emojai_actions attribute."""
        assert hasattr(action_registry, "emojai_actions")
        assert isinstance(action_registry.emojai_actions, dict)

    def test_registry_has_zombie_actions(self, action_registry: ActionRegistry) -> None:
        """Test that registry has zombie_actions attribute."""
        assert hasattr(action_registry, "zombie_actions")
        assert isinstance(action_registry.zombie_actions, dict)

    def test_registry_has_emojai_stamina_costs(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has emojai_stamina_costs attribute."""
        assert hasattr(action_registry, "emojai_stamina_costs")
        assert isinstance(action_registry.emojai_stamina_costs, dict)

    def test_registry_has_zombie_stamina_costs(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has zombie_stamina_costs attribute."""
        assert hasattr(action_registry, "zombie_stamina_costs")
        assert isinstance(action_registry.zombie_stamina_costs, dict)

    def test_registry_has_emojai_labels(self, action_registry: ActionRegistry) -> None:
        """Test that registry has emojai_labels attribute."""
        assert hasattr(action_registry, "emojai_labels")
        assert isinstance(action_registry.emojai_labels, dict)

    def test_registry_has_zombie_labels(self, action_registry: ActionRegistry) -> None:
        """Test that registry has zombie_labels attribute."""
        assert hasattr(action_registry, "zombie_labels")
        assert isinstance(action_registry.zombie_labels, dict)

    def test_registry_has_actions_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has actions attribute."""
        assert hasattr(action_registry, "actions")
        assert isinstance(action_registry.actions, dict)

    def test_registry_has_action_instances_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has action_instances attribute."""
        assert hasattr(action_registry, "action_instances")
        assert isinstance(action_registry.action_instances, dict)

    def test_registry_has_stamina_costs_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has stamina_costs attribute."""
        assert hasattr(action_registry, "stamina_costs")
        assert isinstance(action_registry.stamina_costs, dict)

    def test_registry_has_labels_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has labels attribute."""
        assert hasattr(action_registry, "labels")
        assert isinstance(action_registry.labels, dict)

    def test_registry_has_sex_map_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has sex_map attribute."""
        assert hasattr(action_registry, "sex_map")
        assert isinstance(action_registry.sex_map, dict)

    def test_registry_has_sex_labels_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has sex_labels attribute."""
        assert hasattr(action_registry, "sex_labels")
        assert isinstance(action_registry.sex_labels, dict)

    def test_registry_has_emoji_male_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has emoji_male attribute."""
        assert hasattr(action_registry, "emoji_male")
        assert isinstance(action_registry.emoji_male, dict)

    def test_registry_has_emoji_female_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that registry has emoji_female attribute."""
        assert hasattr(action_registry, "emoji_female")
        assert isinstance(action_registry.emoji_female, dict)


class TestEmojaiActions:
    """Tests for Emojai action registration and retrieval."""

    def test_emojai_actions_contains_all_actions(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that emojai_actions contains all expected actions."""
        actions = action_registry.emojai_actions
        assert "IDLE" in actions
        assert "EAT" in actions
        assert "MOVE_UP" in actions
        assert "MOVE_DOWN" in actions
        assert "MOVE_LEFT" in actions
        assert "MOVE_RIGHT" in actions
        assert "REST" in actions
        assert "MATE" in actions
        assert "ATTACK" in actions
        assert "DEFEND" in actions

    def test_emojai_action_values(self, action_registry: ActionRegistry) -> None:
        """Test that Emojai actions have correct numeric values."""
        assert action_registry.emojai_actions["IDLE"] == 0
        assert action_registry.emojai_actions["EAT"] == 1
        assert action_registry.emojai_actions["MOVE_UP"] == 2
        assert action_registry.emojai_actions["MOVE_DOWN"] == 3
        assert action_registry.emojai_actions["MOVE_LEFT"] == 4
        assert action_registry.emojai_actions["MOVE_RIGHT"] == 5
        assert action_registry.emojai_actions["REST"] == 6
        assert action_registry.emojai_actions["MATE"] == 7
        assert action_registry.emojai_actions["ATTACK"] == 8
        assert action_registry.emojai_actions["DEFEND"] == 9

    def test_get_action(self, action_registry: ActionRegistry) -> None:
        """Test get_action method."""
        assert action_registry.get_action("IDLE") == 0
        assert action_registry.get_action("EAT") == 1
        assert action_registry.get_action("ATTACK") == 8
        assert action_registry.get_action("NONEXISTENT") is None

    def test_dict_getitem(self, action_registry: ActionRegistry) -> None:
        """Test __getitem__ method for dict-like access."""
        assert action_registry["IDLE"] == 0
        assert action_registry["EAT"] == 1
        assert action_registry["ATTACK"] == 8

    def test_dict_contains(self, action_registry: ActionRegistry) -> None:
        """Test __contains__ method for dict-like access."""
        assert "IDLE" in action_registry
        assert "EAT" in action_registry
        assert "NONEXISTENT" not in action_registry

    def test_dict_len(self, action_registry: ActionRegistry) -> None:
        """Test __len__ method for dict-like access."""
        assert len(action_registry) == 10

    def test_dict_keys(self, action_registry: ActionRegistry) -> None:
        """Test keys method for dict-like access."""
        keys = action_registry.keys()
        assert "IDLE" in keys
        assert "EAT" in keys
        assert "ATTACK" in keys
        assert len(keys) == 10

    def test_dict_values(self, action_registry: ActionRegistry) -> None:
        """Test values method for dict-like access."""
        values = action_registry.values()
        assert 0 in values
        assert 1 in values
        assert 8 in values
        assert len(values) == 10

    def test_dict_items(self, action_registry: ActionRegistry) -> None:
        """Test items method for dict-like access."""
        items = action_registry.items()
        assert ("IDLE", 0) in items
        assert ("EAT", 1) in items
        assert ("ATTACK", 8) in items
        assert len(items) == 10

    def test_emojai_stamina_costs(self, action_registry: ActionRegistry) -> None:
        """Test emojai_stamina_costs values."""
        assert action_registry.emojai_stamina_costs[0] == 0.05
        assert action_registry.emojai_stamina_costs[1] == 0.1
        assert action_registry.emojai_stamina_costs[6] == 0
        assert action_registry.emojai_stamina_costs[7] == 36
        assert action_registry.emojai_stamina_costs[8] == 5
        assert action_registry.emojai_stamina_costs[9] == 10

    def test_get_stamina_cost_base(self, action_registry: ActionRegistry) -> None:
        """Test get_stamina_cost method on base stamina_costs (empty by default)."""
        # The base stamina_costs is empty, so get_stamina_cost returns 0.0
        assert action_registry.get_stamina_cost(0) == 0.0
        assert action_registry.get_stamina_cost(999) == 0.0

    def test_emojai_stamina_cost_direct_access(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test accessing emojai_stamina_costs directly."""
        assert action_registry.emojai_stamina_costs[0] == 0.05
        assert action_registry.emojai_stamina_costs[1] == 0.1
        assert action_registry.emojai_stamina_costs[8] == 5.0


class TestZombieActions:
    """Tests for Zombie action registration and retrieval."""

    def test_zombie_actions_contains_all_actions(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test that zombie_actions contains all expected actions."""
        actions = action_registry.zombie_actions
        assert "IDLE" in actions
        assert "EAT" in actions
        assert "MOVE_UP" in actions
        assert "MOVE_DOWN" in actions
        assert "MOVE_LEFT" in actions
        assert "MOVE_RIGHT" in actions
        assert "REST" in actions
        assert "MATE" in actions
        assert "ATTACK" in actions
        assert "DEFEND" in actions

    def test_zombie_action_values(self, action_registry: ActionRegistry) -> None:
        """Test that Zombie actions have correct numeric values."""
        assert action_registry.zombie_actions["IDLE"] == 0
        assert action_registry.zombie_actions["EAT"] == 1
        assert action_registry.zombie_actions["MOVE_UP"] == 2
        assert action_registry.zombie_actions["MOVE_DOWN"] == 3
        assert action_registry.zombie_actions["MOVE_LEFT"] == 4
        assert action_registry.zombie_actions["MOVE_RIGHT"] == 5
        assert action_registry.zombie_actions["REST"] == 6
        assert action_registry.zombie_actions["MATE"] == 7
        assert action_registry.zombie_actions["ATTACK"] == 8
        assert action_registry.zombie_actions["DEFEND"] == 9

    def test_zombie_stamina_costs(self, action_registry: ActionRegistry) -> None:
        """Test zombie_stamina_costs values."""
        assert action_registry.zombie_stamina_costs[0] == 0.02
        assert action_registry.zombie_stamina_costs[1] == 0.15
        assert action_registry.zombie_stamina_costs[6] == 0
        assert action_registry.zombie_stamina_costs[7] == 20
        assert action_registry.zombie_stamina_costs[8] == 3
        assert action_registry.zombie_stamina_costs[9] == 5


class TestSexConstants:
    """Tests for sex constant management."""

    def test_emojai_sex_constants(self, action_registry: ActionRegistry) -> None:
        """Test emojai sex constants."""
        assert action_registry.emojai_sex["MALE"] == 1
        assert action_registry.emojai_sex["FEMALE"] == 2

    def test_zombie_sex_constants(self, action_registry: ActionRegistry) -> None:
        """Test zombie sex constants."""
        assert action_registry.zombie_sex["MALE"] == 1
        assert action_registry.zombie_sex["FEMALE"] == 2
        assert action_registry.zombie_sex["ZOMBIE"] == 9

    def test_emojai_sex_labels(self, action_registry: ActionRegistry) -> None:
        """Test emojai sex labels."""
        assert action_registry.emojai_sex_labels[1] == "male"
        assert action_registry.emojai_sex_labels[2] == "female"

    def test_zombie_sex_labels(self, action_registry: ActionRegistry) -> None:
        """Test zombie sex labels."""
        assert action_registry.zombie_sex_labels[1] == "male"
        assert action_registry.zombie_sex_labels[2] == "female"
        assert action_registry.zombie_sex_labels[9] == "zombie"

    def test_sex_map(self, action_registry: ActionRegistry) -> None:
        """Test base sex_map."""
        assert action_registry.sex_map["MALE"] == 1
        assert action_registry.sex_map["FEMALE"] == 2

    def test_sex_labels(self, action_registry: ActionRegistry) -> None:
        """Test base sex_labels."""
        assert action_registry.sex_labels[1] == "male"
        assert action_registry.sex_labels[2] == "female"


class TestGlobalRegistry:
    """Tests for the global ACTION_REGISTRY instance."""

    def test_action_registry_is_action_registry(self) -> None:
        """Test that ACTION_REGISTRY is an ActionRegistry instance."""
        from src.actions.registry import ACTION_REGISTRY
        from src.actions.registry import ActionRegistry

        assert isinstance(ACTION_REGISTRY, ActionRegistry)

    def test_action_registry_is_singleton(self) -> None:
        """Test that ACTION_REGISTRY is the global ACTION_REGISTRY instance."""
        from src.actions.registry import ACTION_REGISTRY

        assert ACTION_REGISTRY is ACTION_REGISTRY

    def test_all_action_constants_importable(self) -> None:
        """Test that all action constants are importable."""
        from src.actions.registry import (
            ATTACK,
            DEFEND,
            EAT,
            IDLE,
            MATE,
            MOVE_DOWN,
            MOVE_LEFT,
            MOVE_RIGHT,
            MOVE_UP,
            REST,
        )

        assert IDLE == 0
        assert EAT == 1
        assert MOVE_UP == 2
        assert MOVE_DOWN == 3
        assert MOVE_LEFT == 4
        assert MOVE_RIGHT == 5
        assert REST == 6
        assert MATE == 7
        assert ATTACK == 8
        assert DEFEND == 9


class TestUtilityMethods:
    """Tests for utility methods in ActionRegistry."""

    def test_get_action_by_id(self, action_registry: ActionRegistry) -> None:
        """Test get_action by ID."""
        result = action_registry.get_action("ATTACK")
        assert result == 8

    def test_get_action_instance(self, action_registry: ActionRegistry) -> None:
        """Test get_action_instance method."""
        from src.actions.base import Action

        # Create a concrete action implementation for testing
        class TestAction(Action):
            """Test action implementation."""

            def execute(self, actor: object, environment: object) -> bool:
                """Execute the test action."""
                return True

        # Register an action first
        action = TestAction(id=100, name="TEST_ACTION", stamina_cost=1.5)
        action_registry.register(action)

        action_instance = action_registry.get_action_instance(100)
        assert action_instance is not None
        assert isinstance(action_instance, Action)
        assert action_instance.name == "TEST_ACTION"
        assert action_instance.id == 100
        assert action_instance.stamina_cost == 1.5

    def test_get_stamina_cost(self, action_registry: ActionRegistry) -> None:
        """Test get_stamina_cost method."""
        from src.actions.base import Action

        # Create a concrete action implementation for testing
        class TestAction(Action):
            """Test action implementation."""

            def execute(self, actor: object, environment: object) -> bool:
                """Execute the test action."""
                return True

        # Register an action with a stamina cost
        action = TestAction(id=101, name="TEST_ACTION_2", stamina_cost=2.5)
        action_registry.register(action)

        # Now get_stamina_cost should return the registered cost
        assert action_registry.get_stamina_cost(101) == 2.5

    def test_register_action(self, action_registry: ActionRegistry) -> None:
        """Test register method."""
        from src.actions.base import Action

        # Create a concrete action implementation for testing
        class TestAction(Action):
            """Test action implementation."""

            def execute(self, actor: object, environment: object) -> bool:
                """Execute the test action."""
                return True

        action = TestAction(id=101, name="NEW_ACTION", stamina_cost=2.5)
        action_registry.register(action)

        assert action_registry.get_action("NEW_ACTION") == 101
        assert action_registry["NEW_ACTION"] == 101
        assert "NEW_ACTION" in action_registry


class TestEmojiManagement:
    """Tests for emoji management attributes."""

    def test_emojai_emoji_male_attribute(self, action_registry: ActionRegistry) -> None:
        """Test emojai_emoji_male attribute."""
        assert hasattr(action_registry, "emojai_emoji_male")
        assert isinstance(action_registry.emojai_emoji_male, dict)

    def test_emojai_emoji_female_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test emojai_emoji_female attribute."""
        assert hasattr(action_registry, "emojai_emoji_female")
        assert isinstance(action_registry.emojai_emoji_female, dict)

    def test_zombie_emoji_male_attribute(self, action_registry: ActionRegistry) -> None:
        """Test zombie_emoji_male attribute."""
        assert hasattr(action_registry, "zombie_emoji_male")
        assert isinstance(action_registry.zombie_emoji_male, dict)

    def test_zombie_emoji_female_attribute(
        self, action_registry: ActionRegistry
    ) -> None:
        """Test zombie_emoji_female attribute."""
        assert hasattr(action_registry, "zombie_emoji_female")
        assert isinstance(action_registry.zombie_emoji_female, dict)

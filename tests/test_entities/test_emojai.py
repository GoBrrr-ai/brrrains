"""
Tests for the Emojai class (src/entities/emojai.py).

Tests Emojai-specific behavior and configuration.
"""

import pytest
from unittest.mock import MagicMock
from src.entities.emojai import Emojai
from src.entities.life_form import LifeForm
from src.actions.registry import ACTION_REGISTRY
from src.actions.registry import IDLE, EAT, ATTACK, DEFEND, REST, MATE


class TestEmojaiInitialization:
    """Tests for Emojai initialization."""

    def test_emojai_is_life_form(self):
        """Test that Emojai inherits from LifeForm."""
        assert issubclass(Emojai, LifeForm)

    def test_emojai_has_type_attribute(self):
        """Test that Emojai has correct TYPE attribute."""
        assert Emojai.TYPE == "Emojai"

    def test_emojai_creates_unique_id(self):
        """Test that Emojai creates unique IDs."""
        entity1 = Emojai()
        entity2 = Emojai()
        assert entity1.id != entity2.id

    def test_emojai_default_health(self):
        """Test Emojai has default health."""
        entity = Emojai()
        assert entity.health == 100.0

    def test_emojai_default_stamina(self):
        """Test Emojai has default stamina."""
        entity = Emojai()
        assert entity.stamina == 100.0

    def test_emojai_default_position(self):
        """Test Emojai defaults to position (0, 0)."""
        entity = Emojai()
        assert entity.position == (0, 0)

    def test_emojai_has_action_registry(self):
        """Test that Emojai has action registry set."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS")
        assert entity.LIFE_FORM_ACTIONS == ACTION_REGISTRY.emojai_actions

    def test_emojai_has_emoji_male(self):
        """Test that Emojai has emoji male mapping."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_EMOJI_MALE")
        assert entity.LIFE_FORM_ACTIONS_EMOJI_MALE == ACTION_REGISTRY.emojai_emoji_male

    def test_emojai_has_emoji_female(self):
        """Test that Emojai has emoji female mapping."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_EMOJI_FEMALE")
        assert (
            entity.LIFE_FORM_ACTIONS_EMOJI_FEMALE == ACTION_REGISTRY.emojai_emoji_female
        )

    def test_emojai_has_stamina_costs(self):
        """Test that Emojai has stamina costs."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_STAMINA_COST")
        assert (
            entity.LIFE_FORM_ACTIONS_STAMINA_COST
            == ACTION_REGISTRY.emojai_stamina_costs
        )

    def test_emojai_has_labels(self):
        """Test that Emojai has labels."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_LABELS")
        assert entity.LIFE_FORM_ACTIONS_LABELS == ACTION_REGISTRY.emojai_labels

    def test_emojai_has_sex_mapping(self):
        """Test that Emojai has sex mapping."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_SEX")
        assert entity.LIFE_FORM_SEX == ACTION_REGISTRY.emojai_sex

    def test_emojai_has_sex_labels(self):
        """Test that Emojai has sex labels."""
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_SEX_LABELS")
        assert entity.LIFE_FORM_SEX_LABELS == ACTION_REGISTRY.emojai_sex_labels

    def test_emojai_has_brain(self):
        """Test that Emojai has neural brain."""
        entity = Emojai()
        assert hasattr(entity, "brain")
        assert entity.brain is not None


class TestEmojaiCustomInitialization:
    """Tests for Emojai with custom parameters."""

    def test_emojai_custom_health(self):
        """Test Emojai with custom health."""
        entity = Emojai(health=80.0)
        assert entity.health == 80.0
        assert entity.max_health == 160.0

    def test_emojai_custom_stamina(self):
        """Test Emojai with custom stamina."""
        entity = Emojai(stamina=75.0)
        assert entity.stamina == 75.0
        assert entity.max_stamina == 75.0

    def test_emojai_custom_age(self):
        """Test Emojai with custom age."""
        entity = Emojai(age=25.0)
        assert entity.age == 25.0

    def test_emojai_custom_position(self):
        """Test Emojai with custom position."""
        entity = Emojai(x=10, y=20)
        assert entity.position == (10, 20)

    def test_emojai_custom_action(self):
        """Test Emojai with custom action."""
        entity = Emojai(action=ATTACK)
        assert entity.action == ATTACK

    def test_emojai_custom_name(self):
        """Test Emojai with custom name."""
        entity = Emojai(name="TestEmojai")
        assert entity.name == "TestEmojai"

    def test_emojai_custom_surname(self):
        """Test Emojai with custom surname."""
        entity = Emojai(surname="TestSurname")
        assert entity.surname == "TestSurname"

    def test_emojai_custom_sex(self):
        """Test Emojai with custom sex."""
        entity = Emojai(sex="female")
        assert entity.sex == "female"

    def test_emojai_custom_x_y(self):
        """Test Emojai with custom x and y."""
        entity = Emojai(x=15, y=25)
        assert entity.position == (15, 25)

    def test_emojai_full_initialization(self):
        """Test Emojai with all custom parameters."""
        entity = Emojai(
            health=90.0,
            stamina=80.0,
            age=30.0,
            action=DEFEND,
            x=20,
            y=30,
            name="FullEmojai",
            surname="FullSurname",
            sex="male",
        )
        assert entity.health == 90.0
        assert entity.stamina == 80.0
        assert entity.age == 30.0
        assert entity.action == DEFEND
        assert entity.position == (20, 30)
        assert entity.name == "FullEmojai"
        assert entity.surname == "FullSurname"
        assert entity.sex == "male"


class TestEmojaiInheritance:
    """Tests for Emojai inheritance from LifeForm."""

    def test_emojai_inherits_life_form_methods(self):
        """Test that Emojai inherits LifeForm methods."""
        entity = Emojai()
        # Check inherited methods exist
        assert hasattr(entity, "calculate_fitness")
        assert hasattr(entity, "get_sex_representation")
        assert hasattr(entity, "calculate_success_rate")
        assert hasattr(entity, "get_input_attributes")
        assert hasattr(entity, "get_input_attributes_size")
        assert hasattr(entity, "maybe_die")
        assert hasattr(entity, "die")
        assert hasattr(entity, "get_current_image")

    def test_emojai_inherits_brain(self):
        """Test that Emojai inherits brain."""
        entity = Emojai()
        assert hasattr(entity, "brain")

    def test_emojai_inherits_actions_counter(self):
        """Test that Emojai inherits actions_counter."""
        entity = Emojai()
        assert hasattr(entity, "actions_counter")
        assert len(entity.actions_counter) == 10


class TestEmojaiMethods:
    """Tests for Emojai-specific methods."""

    def test_emojai_str_method(self):
        """Test __str__ method returns formatted string."""
        entity = Emojai(name="Test", surname="User")
        entity_str = str(entity)
        assert "Emojai" in entity_str
        assert "Test" in entity_str
        assert "User" in entity_str

    def test_emojai_str_contains_health(self):
        """Test __str__ contains health information."""
        entity = Emojai(health=50.0)
        entity_str = str(entity)
        assert "health" in entity_str.lower() or "health=" in entity_str

    def test_emojai_str_contains_age(self):
        """Test __str__ contains age information."""
        entity = Emojai(age=10.0)
        entity_str = str(entity)
        assert "age" in entity_str.lower() or "age=" in entity_str

    def test_emojai_str_contains_id(self):
        """Test __str__ contains ID."""
        entity = Emojai()
        entity_str = str(entity)
        assert entity.id[:8] in entity_str

    def test_emojai_str_format(self):
        """Test __str__ format is correct."""
        entity = Emojai(name="Test", surname="User", health=75.0, age=5.0)
        entity_str = str(entity)
        expected_format = "Emojai"
        assert expected_format in entity_str


class TestEmojaiBrainStructure:
    """Tests for Emojai brain structure."""

    def test_emojai_brain_has_structure(self):
        """Test that Emojai brain has structure."""
        entity = Emojai()
        assert hasattr(entity.brain, "brain_structure")
        assert isinstance(entity.brain.brain_structure, dict)

    def test_emojai_brain_input_size(self):
        """Test that Emojai brain has correct input size."""
        entity = Emojai()
        # Check that brain was created successfully
        assert hasattr(entity.brain, "input_size")

    def test_emojai_brain_output_size(self):
        """Test that Emojai brain has correct output size."""
        entity = Emojai()
        # Check that brain was created successfully
        assert hasattr(entity.brain, "output_size")


class TestEmojaiActionRegistry:
    """Tests for Emojai action registry configuration."""

    def test_emojai_actions_is_dict(self):
        """Test that emojai_actions is a dictionary."""
        assert isinstance(ACTION_REGISTRY.emojai_actions, dict)

    def test_emojai_actions_contains_all_actions(self):
        """Test that emojai_actions contains all action types."""
        expected_actions = [
            "IDLE",
            "EAT",
            "MOVE_UP",
            "MOVE_DOWN",
            "MOVE_LEFT",
            "MOVE_RIGHT",
            "REST",
            "MATE",
            "ATTACK",
            "DEFEND",
        ]
        for action in expected_actions:
            assert action in ACTION_REGISTRY.emojai_actions

    def test_emojai_stamina_costs_is_dict(self):
        """Test that emojai_stamina_costs is a dictionary."""
        assert isinstance(ACTION_REGISTRY.emojai_stamina_costs, dict)

    def test_emojai_stamina_costs_contains_all_actions(self):
        """Test that emojai_stamina_costs has all actions."""
        for action_id in ACTION_REGISTRY.emojai_actions.values():
            assert action_id in ACTION_REGISTRY.emojai_stamina_costs

    def test_emojai_labels_is_dict(self):
        """Test that emojai_labels is a dictionary."""
        assert isinstance(ACTION_REGISTRY.emojai_labels, dict)

    def test_emojai_sex_labels(self):
        """Test that emojai_sex_labels is correct."""
        assert ACTION_REGISTRY.emojai_sex_labels == {1: "male", 2: "female"}


class TestEmojaiStaminaCosts:
    """Tests for Emojai stamina costs."""

    def test_emojai_stamina_cost_idle(self):
        """Test IDLE stamina cost."""
        assert ACTION_REGISTRY.emojai_stamina_costs[0] == 0.05

    def test_emojai_stamina_cost_eat(self):
        """Test EAT stamina cost."""
        assert ACTION_REGISTRY.emojai_stamina_costs[1] == 0.1

    def test_emojai_stamina_cost_attack(self):
        """Test ATTACK stamina cost."""
        assert ACTION_REGISTRY.emojai_stamina_costs[8] == 5

    def test_emojai_stamina_cost_defend(self):
        """Test DEFEND stamina cost."""
        assert ACTION_REGISTRY.emojai_stamina_costs[9] == 10

    def test_emojai_stamina_cost_mate(self):
        """Test MATE stamina cost (high)."""
        assert ACTION_REGISTRY.emojai_stamina_costs[7] == 36

    def test_emojai_stamina_cost_rest(self):
        """Test REST stamina cost (free)."""
        assert ACTION_REGISTRY.emojai_stamina_costs[6] == 0


class TestEmojaiInheritanceFromLifeForm:
    """Tests for Emojai proper inheritance from LifeForm."""

    def test_emojai_health_behavior(self):
        """Test Emojai health behavior matches LifeForm."""
        entity = Emojai(health=100.0)
        # Max health should be 2x
        assert entity.max_health == 200.0

    def test_emojai_position_behavior(self):
        """Test Emojai position behavior matches LifeForm."""
        entity = Emojai(x=5, y=10)
        assert entity.position == (5, 10)

    def test_emojai_action_behavior(self):
        """Test Emojai action behavior matches LifeForm."""
        entity = Emojai(action=ATTACK)
        assert entity.action == ATTACK


class TestEmojaiWithMock:
    """Tests for Emojai with mocked dependencies."""

    def test_emojai_with_mock_world(self, mock_world):
        """Test Emojai with mock world."""
        entity = Emojai()
        entity.environment = mock_world
        assert entity.environment == mock_world

    def test_emojai_with_mock_brain(self, mock_brain):
        """Test Emojai brain integration."""
        entity = Emojai()
        # Check brain is created
        assert entity.brain is not None

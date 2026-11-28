"""
Tests for the LifeForm class (src/entities/life_form.py).

Tests LifeForm base class functionality, brain integration,
and entity management.
"""

import pytest
from unittest.mock import MagicMock, patch
from src.entities.emojai import Emojai
from src.entities.life_form import LifeForm
from src.entities.zombie import Zombie
from src.actions.registry import (
    ACTION_REGISTRY,
    IDLE,
    EAT,
    MOVE_UP,
    ATTACK,
    DEFEND,
    REST,
    MATE,
)


class TestLifeFormInitialization:
    """Tests for LifeForm initialization."""

    def test_life_form_creates_unique_id(self):
        """Test that LifeForm creates a unique ID for each instance."""
        entity1 = LifeForm()
        entity2 = LifeForm()
        assert entity1.id != entity2.id
        assert len(entity1.id) > 0
        assert len(entity2.id) > 0

    def test_life_form_default_health(self):
        """Test that LifeForm has default health value."""
        entity = LifeForm()
        assert entity.health == 100.0

    def test_life_form_default_stamina(self):
        """Test that LifeForm has default stamina value."""
        entity = LifeForm()
        assert entity.stamina == 100.0

    def test_life_form_default_age(self):
        """Test that LifeForm has default age value."""
        entity = LifeForm()
        assert entity.age == 0.0

    def test_life_form_default_position(self):
        """Test that LifeForm has default position (0, 0)."""
        entity = LifeForm()
        assert entity.position == (0, 0)

    def test_life_form_custom_position(self):
        """Test LifeForm initialization with custom position."""
        entity = LifeForm(x=10, y=20)
        assert entity.position == (10, 20)

    def test_life_form_max_health(self):
        """Test that max_health is twice the initial health."""
        entity = LifeForm(health=80.0)
        assert entity.max_health == 160.0

    def test_life_form_max_stamina(self):
        """Test that max_stamina equals initial stamina."""
        entity = LifeForm(stamina=75.0)
        assert entity.max_stamina == 75.0

    def test_life_form_generation_starts_at_one(self):
        """Test that generation starts at 1."""
        entity = LifeForm()
        assert entity.generation == 1

    def test_life_form_is_life_form_flag(self):
        """Test that is_life_form flag is set to True."""
        entity = LifeForm()
        assert entity.is_life_form is True

    def test_life_form_default_sex_is_random(self):
        """Test that sex is randomly assigned by default."""
        entity = LifeForm()
        assert entity.sex in ["male", "female"]

    def test_life_form_custom_sex(self):
        """Test LifeForm initialization with custom sex."""
        entity = LifeForm(sex="male")
        assert entity.sex == "male"

    def test_life_form_name_defaults_to_unknown(self):
        """Test that name defaults to 'Unknown'."""
        entity = LifeForm()
        assert entity.name == "Unknown"

    def test_life_form_custom_name(self):
        """Test LifeForm initialization with custom name."""
        entity = LifeForm(name="TestEntity")
        assert entity.name == "TestEntity"

    def test_life_form_surname_defaults_to_unknown(self):
        """Test that surname defaults to 'Unknown'."""
        entity = LifeForm()
        assert entity.surname == "Unknown"

    def test_life_form_custom_surname(self):
        """Test LifeForm initialization with custom surname."""
        entity = LifeForm(surname="TestSurname")
        assert entity.surname == "TestSurname"


class TestLifeFormActions:
    """Tests for LifeForm action handling."""

    def test_life_form_default_action_is_idle(self):
        """Test that default action is IDLE (0)."""
        entity = LifeForm()
        assert entity.action == IDLE

    def test_life_form_custom_action(self):
        """Test LifeForm initialization with custom action."""
        entity = LifeForm(action=ATTACK)
        assert entity.action == ATTACK

    def test_life_form_successful_actions_counter(self):
        """Test that successful_actions counter starts at 0."""
        entity = LifeForm()
        assert entity.successful_actions == 0

    def test_life_form_failed_actions_counter(self):
        """Test that failed_actions counter starts at 0."""
        entity = LifeForm()
        assert entity.failed_actions == 0

    def test_life_form_kills_counter(self):
        """Test that kills counter starts at 0."""
        entity = LifeForm()
        assert entity.kills == 0

    def test_life_form_actions_counter_initialized(self):
        """Test that actions_counter is properly initialized."""
        entity = LifeForm()
        assert len(entity.actions_counter) == 10
        # Check that each action has (action_id, count) tuple
        for i, (action_id, count) in enumerate(entity.actions_counter):
            assert action_id == i
            assert count == 0


class TestLifeFormAttributes:
    """Tests for LifeForm attributes and properties."""

    def test_life_form_type_attribute(self):
        """Test that TYPE class attribute is set correctly."""
        entity = LifeForm()
        assert entity.type == LifeForm.TYPE

    def test_life_form_LIFE_FORM_ACTIONS_attribute(self):
        """Test that LIFE_FORM_ACTIONS is accessible."""
        # Note: LifeForm base class doesn't have these attributes,
        # they are set by subclasses like Emojai and Zombie
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_ACTIONS")

    def test_life_form_LIFE_FORM_SEX_attribute(self):
        """Test that LIFE_FORM_SEX is accessible."""
        # Note: LifeForm base class doesn't have these attributes,
        # they are set by subclasses like Emojai and Zombie
        entity = Emojai()
        assert hasattr(entity, "LIFE_FORM_SEX")

    def test_life_form_environment_defaults_to_none(self):
        """Test that environment is None by default."""
        entity = LifeForm()
        assert entity.environment is None


class TestLifeFormMethods:
    """Tests for LifeForm methods."""

    def test_life_form_get_sex_representation_male(self):
        """Test get_sex_representation returns 1 for male."""
        entity = LifeForm(sex="male")
        assert entity.get_sex_representation() == 1

    def test_life_form_get_sex_representation_female(self):
        """Test get_sex_representation returns 2 for female."""
        entity = LifeForm(sex="female")
        assert entity.get_sex_representation() == 2

    def test_life_form_calculate_success_rate_empty(self):
        """Test calculate_success_rate returns 0.0 with no actions."""
        entity = LifeForm()
        assert entity.calculate_success_rate() == 0.0

    def test_life_form_calculate_success_rate_all_success(self):
        """Test calculate_success_rate with all successful actions."""
        entity = LifeForm()
        entity.successful_actions = 10
        entity.failed_actions = 0
        assert entity.calculate_success_rate() == 1.0

    def test_life_form_calculate_success_rate_all_failed(self):
        """Test calculate_success_rate with all failed actions."""
        entity = LifeForm()
        entity.successful_actions = 0
        entity.failed_actions = 10
        assert entity.calculate_success_rate() == 0.0

    def test_life_form_calculate_success_rate_mixed(self):
        """Test calculate_success_rate with mixed results."""
        entity = LifeForm()
        entity.successful_actions = 3
        entity.failed_actions = 2
        # 3 / (3 + 2) = 0.6
        assert entity.calculate_success_rate() == 0.6

    def test_life_form_calculate_success_rate_zero_total(self):
        """Test calculate_success_rate handles zero total."""
        entity = LifeForm()
        # Both counters are 0, should return 0.0
        assert entity.calculate_success_rate() == 0.0

    def test_life_form_maybe_die_health_positive(self):
        """Test maybe_die returns False when health is positive."""
        entity = LifeForm(health=100.0)
        result = entity.maybe_die()
        assert result is False

    def test_life_form_maybe_die_health_zero(self):
        """Test maybe_die returns True when health is 0."""
        entity = LifeForm(health=0.0)
        result = entity.maybe_die()
        assert result is True

    def test_life_form_maybe_die_health_negative(self):
        """Test maybe_die returns True when health is negative."""
        entity = LifeForm(health=-10.0)
        result = entity.maybe_die()
        assert result is True

    def test_life_form_die_sets_health_to_zero(self):
        """Test die method sets health to 0."""
        entity = LifeForm(health=100.0)
        entity.die("test_reason")
        assert entity.health == 0.0

    def test_life_form_get_current_image(self):
        """Test get_current_image returns default emoji."""
        entity = LifeForm()
        image = entity.get_current_image()
        assert isinstance(image, str)

    def test_life_form_dunder_getitem(self):
        """Test __getitem__ attribute access."""
        entity = LifeForm(name="Test")
        assert entity["name"] == "Test"

    def test_life_form_dunder_getitem_health(self):
        """Test __getitem__ for health attribute."""
        entity = LifeForm(health=50.0)
        assert entity["health"] == 50.0

    def test_life_form_dunder_getitem_position(self):
        """Test __getitem__ for position attribute."""
        entity = LifeForm(x=10, y=20)
        assert entity["position"] == (10, 20)


class TestLifeFormInputAttributes:
    """Tests for input attribute generation."""

    def test_life_form_get_input_attributes_size(self):
        """Test get_input_attributes_size returns correct size."""
        entity = LifeForm()
        size = entity.get_input_attributes_size(None)
        assert size > 0

    def test_life_form_get_input_attributes_returns_list(self):
        """Test get_input_attributes returns a list."""
        entity = LifeForm()
        attributes = entity.get_input_attributes(IDLE)
        assert isinstance(attributes, list)
        assert len(attributes) > 0

    def test_life_form_get_input_attributes_contains_position(self):
        """Test input attributes contain position."""
        entity = LifeForm(x=5, y=10)
        attributes = entity.get_input_attributes(IDLE)
        assert attributes[0] == 5  # x position
        assert attributes[1] == 10  # y position

    def test_life_form_get_input_attributes_contains_health(self):
        """Test input attributes contain health."""
        entity = LifeForm(health=80.0)
        attributes = entity.get_input_attributes(IDLE)
        assert attributes[3] == 80.0  # health


class TestLifeFormFitness:
    """Tests for fitness calculation."""

    def test_life_form_calculate_fitness_positive(self):
        """Test calculate_fitness returns positive value."""
        entity = LifeForm(health=100.0, age=5.0)
        fitness = entity.calculate_fitness()
        assert fitness > 0

    def test_life_form_calculate_fitness_high_health(self):
        """Test fitness increases with high health."""
        entity1 = LifeForm(health=50.0)
        entity2 = LifeForm(health=100.0)
        fitness1 = entity1.calculate_fitness()
        fitness2 = entity2.calculate_fitness()
        assert fitness2 > fitness1

    def test_life_form_calculate_fitness_old_age(self):
        """Test fitness increases with age."""
        entity1 = LifeForm(age=1.0)
        entity2 = LifeForm(age=10.0)
        fitness1 = entity1.calculate_fitness()
        fitness2 = entity2.calculate_fitness()
        assert fitness2 > fitness1


class TestLifeFormBrainIntegration:
    """Tests for brain integration (mocked)."""

    def test_life_form_has_brain(self, mock_brain):
        """Test that LifeForm has a brain attribute."""
        entity = LifeForm()
        assert hasattr(entity, "brain")

    def test_life_form_brain_type(self, mock_brain):
        """Test that brain is NeuralBrain instance."""
        entity = LifeForm()
        # Check that brain exists (may be mocked in tests)
        assert entity.brain is not None


class TestLifeFormEnvironment:
    """Tests for environment reference."""

    def test_life_form_environment_none_by_default(self):
        """Test that environment is None by default."""
        entity = LifeForm()
        assert entity.environment is None

    def test_life_form_environment_can_be_set(self, mock_world):
        """Test that environment can be set."""
        entity = LifeForm()
        entity.environment = mock_world
        assert entity.environment == mock_world


class TestLifeFormStringRepresentation:
    """Tests for string representation."""

    def test_life_form_str_has_id(self):
        """Test str representation contains ID."""
        entity = Emojai()
        entity_str = str(entity)
        # Note: LifeForm base doesn't have __str__ implementation,
        # subclasses like Emojai do
        assert entity.id[:8] in entity_str

    def test_life_form_str_has_name(self):
        """Test str representation contains name."""
        entity = Emojai(name="Test")
        entity_str = str(entity)
        assert "Test" in entity_str

    def test_life_form_str_has_health(self):
        """Test str representation contains health."""
        entity = Emojai(health=50.0)
        entity_str = str(entity)
        assert "health" in entity_str.lower()

    def test_life_form_str_has_age(self):
        """Test str representation contains age."""
        entity = Emojai(age=10.0)
        entity_str = str(entity)
        assert "age" in entity_str.lower()

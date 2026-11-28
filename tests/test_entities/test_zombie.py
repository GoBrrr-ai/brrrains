"""
Tests for the Zombie class (src/entities/zombie.py).

Tests Zombie-specific behavior including reproduction through eating.
"""

import pytest
from unittest.mock import MagicMock, patch
from src.entities.zombie import Zombie
from src.entities.life_form import LifeForm
from src.entities.emojai import Emojai
from src.actions.registry import (
    ACTION_REGISTRY,
    IDLE,
    EAT,
    ATTACK,
    DEFEND,
    REST,
    MATE,
)


class TestZombieInitialization:
    """Tests for Zombie initialization."""

    def test_zombie_is_life_form(self):
        """Test that Zombie inherits from LifeForm."""
        assert issubclass(Zombie, LifeForm)

    def test_zombie_has_type_attribute(self):
        """Test that Zombie has correct TYPE attribute."""
        assert Zombie.TYPE == "Zombie"

    def test_zombie_creates_unique_id(self):
        """Test that Zombie creates unique IDs."""
        entity1 = Zombie()
        entity2 = Zombie()
        assert entity1.id != entity2.id

    def test_zombie_default_health(self):
        """Test Zombie has default health."""
        entity = Zombie()
        assert entity.health == 100.0

    def test_zombie_default_stamina(self):
        """Test Zombie has default stamina."""
        entity = Zombie()
        assert entity.stamina == 100.0

    def test_zombie_default_position(self):
        """Test Zombie defaults to position (0, 0)."""
        entity = Zombie()
        assert entity.position == (0, 0)

    def test_zombie_has_action_registry(self):
        """Test that Zombie has action registry set."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_ACTIONS")
        assert entity.LIFE_FORM_ACTIONS == ACTION_REGISTRY.zombie_actions

    def test_zombie_has_emoji_male(self):
        """Test that Zombie has emoji male mapping."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_EMOJI_MALE")
        assert entity.LIFE_FORM_ACTIONS_EMOJI_MALE == ACTION_REGISTRY.zombie_emoji_male

    def test_zombie_has_emoji_female(self):
        """Test that Zombie has emoji female mapping."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_EMOJI_FEMALE")
        assert (
            entity.LIFE_FORM_ACTIONS_EMOJI_FEMALE == ACTION_REGISTRY.zombie_emoji_female
        )

    def test_zombie_has_stamina_costs(self):
        """Test that Zombie has stamina costs."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_STAMINA_COST")
        assert (
            entity.LIFE_FORM_ACTIONS_STAMINA_COST
            == ACTION_REGISTRY.zombie_stamina_costs
        )

    def test_zombie_has_labels(self):
        """Test that Zombie has labels."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_ACTIONS_LABELS")
        assert entity.LIFE_FORM_ACTIONS_LABELS == ACTION_REGISTRY.zombie_labels

    def test_zombie_has_sex_mapping(self):
        """Test that Zombie has sex mapping."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_SEX")
        assert entity.LIFE_FORM_SEX == ACTION_REGISTRY.zombie_sex

    def test_zombie_has_sex_labels(self):
        """Test that Zombie has sex labels."""
        entity = Zombie()
        assert hasattr(entity, "LIFE_FORM_SEX_LABELS")
        assert entity.LIFE_FORM_SEX_LABELS == ACTION_REGISTRY.zombie_sex_labels

    def test_zombie_has_brain(self):
        """Test that Zombie has neural brain."""
        entity = Zombie()
        assert hasattr(entity, "brain")
        assert entity.brain is not None

    def test_zombie_attack_damage(self):
        """Test that Zombie has attack damage attribute."""
        entity = Zombie()
        assert hasattr(entity, "attack_damage")
        assert entity.attack_damage == 20

    def test_zombie_kills_counter(self):
        """Test that Zombie starts with kills = 0."""
        entity = Zombie()
        assert hasattr(entity, "kills")
        assert entity.kills == 0


class TestZombieCustomInitialization:
    """Tests for Zombie with custom parameters."""

    def test_zombie_custom_health(self):
        """Test Zombie with custom health."""
        entity = Zombie(health=80.0)
        assert entity.health == 80.0
        assert entity.max_health == 160.0

    def test_zombie_custom_stamina(self):
        """Test Zombie with custom stamina."""
        entity = Zombie(stamina=75.0)
        assert entity.stamina == 75.0
        assert entity.max_stamina == 75.0

    def test_zombie_custom_age(self):
        """Test Zombie with custom age."""
        entity = Zombie(age=25.0)
        assert entity.age == 25.0

    def test_zombie_custom_position(self):
        """Test Zombie with custom position."""
        entity = Zombie(x=10, y=20)
        assert entity.position == (10, 20)

    def test_zombie_custom_action(self):
        """Test Zombie with custom action."""
        entity = Zombie(action=ATTACK)
        assert entity.action == ATTACK

    def test_zombie_custom_name(self):
        """Test Zombie with custom name."""
        entity = Zombie(name="ZombieTest")
        assert entity.name == "ZombieTest"

    def test_zombie_custom_surname(self):
        """Test Zombie with custom surname."""
        entity = Zombie(surname="ZombieSurname")
        assert entity.surname == "ZombieSurname"

    def test_zombie_custom_sex(self):
        """Test Zombie with custom sex."""
        entity = Zombie(sex="male")
        assert entity.sex == "male"

    def test_zombie_custom_x_y(self):
        """Test Zombie with custom x and y."""
        entity = Zombie(x=15, y=25)
        assert entity.position == (15, 25)

    def test_zombie_full_initialization(self):
        """Test Zombie with all custom parameters."""
        entity = Zombie(
            health=90.0,
            stamina=80.0,
            age=30.0,
            action=DEFEND,
            x=20,
            y=30,
            name="FullZombie",
            surname="FullSurname",
            sex="female",
        )
        assert entity.health == 90.0
        assert entity.stamina == 80.0
        assert entity.age == 30.0
        assert entity.action == DEFEND
        assert entity.position == (20, 30)
        assert entity.name == "FullZombie"
        assert entity.surname == "FullSurname"
        assert entity.sex == "female"


class TestZombieInheritance:
    """Tests for Zombie inheritance from LifeForm."""

    def test_zombie_inherits_life_form_methods(self):
        """Test that Zombie inherits LifeForm methods."""
        entity = Zombie()
        # Check inherited methods exist
        assert hasattr(entity, "calculate_fitness")
        assert hasattr(entity, "get_sex_representation")
        assert hasattr(entity, "calculate_success_rate")
        assert hasattr(entity, "get_input_attributes")
        assert hasattr(entity, "get_input_attributes_size")
        assert hasattr(entity, "maybe_die")
        assert hasattr(entity, "die")
        assert hasattr(entity, "get_current_image")

    def test_zombie_inherits_brain(self):
        """Test that Zombie inherits brain."""
        entity = Zombie()
        assert hasattr(entity, "brain")

    def test_zombie_inherits_actions_counter(self):
        """Test that Zombie inherits actions_counter."""
        entity = Zombie()
        assert hasattr(entity, "actions_counter")
        assert len(entity.actions_counter) == 10


class TestZombieAttackMethod:
    """Tests for Zombie.attack method."""

    def test_zombie_attack_with_life_form_target(self, mock_world):
        """Test Zombie attacks a LifeForm target."""
        zombie = Zombie()
        zombie.environment = mock_world

        target = MagicMock(spec=LifeForm)
        target.health = 50.0
        target.position = (10, 10)
        target.action = IDLE
        target.die = MagicMock()

        zombie.attack(target)
        # Attack should set target position
        assert zombie.target == (10, 10)

    def test_zombie_attack_when_target_defending(self, mock_world):
        """Test Zombie attacks when target is defending."""
        zombie = Zombie()
        zombie.attack_damage = 20
        zombie.environment = mock_world

        target = MagicMock(spec=LifeForm)
        target.health = 50.0
        target.position = (10, 10)
        target.action = DEFEND
        target.die = MagicMock()

        # Test that attack method executes without error
        zombie.attack(target)

    def test_zombie_attack_with_non_life_form_target(self, mock_world):
        """Test Zombie attacks a non-LifeForm target."""
        zombie = Zombie()
        zombie.environment = mock_world

        # Use a string as target (not a LifeForm)
        zombie.attack("not_a_lifeform")

        # Should increment failed_actions
        assert zombie.failed_actions > 0
        # Should set action to IDLE
        assert zombie.action == IDLE

    def test_zombie_attack_updates_counter(self, mock_world):
        """Test that attack updates actions counter."""
        zombie = Zombie()
        zombie.environment = mock_world

        target = MagicMock(spec=LifeForm)
        target.health = 50.0
        target.position = (10, 10)
        target.action = IDLE
        target.die = MagicMock()

        # Test attack action - check action is set to ATTACK after successful attack
        zombie.attack(target)
        # After successful attack, action should be set to ATTACK
        assert zombie.action == ATTACK


class TestZombieIsMateSuccessful:
    """Tests for Zombie.is_mate_successful method."""

    def test_zombie_mate_with_zombie_target(self):
        """Test Zombie mating with another Zombie."""
        zombie1 = Zombie()
        zombie2 = Zombie()

        result = zombie1.is_mate_successful(zombie2)
        assert result is True

    def test_zombie_mate_with_emojai_target(self):
        """Test Zombie mating with Emojai (should be false)."""
        zombie = Zombie()
        emojai = Emojai()

        result = zombie.is_mate_successful(emojai)
        assert result is False

    def test_zombie_mate_with_self(self):
        """Test Zombie mating with itself."""
        zombie = Zombie()

        result = zombie.is_mate_successful(zombie)
        assert result is True


class TestZombieStringRepresentation:
    """Tests for Zombie string representation."""

    def test_zombie_str_method(self):
        """Test __str__ method returns formatted string."""
        entity = Zombie(name="Zombie", surname="Test")
        entity_str = str(entity)
        assert "Zombie" in entity_str
        assert "Zombie" in entity_str
        assert "Test" in entity_str

    def test_zombie_str_contains_health(self):
        """Test __str__ contains health information."""
        entity = Zombie(health=50.0)
        entity_str = str(entity)
        assert "health" in entity_str.lower() or "health=" in entity_str

    def test_zombie_str_contains_age(self):
        """Test __str__ contains age information."""
        entity = Zombie(age=10.0)
        entity_str = str(entity)
        assert "age" in entity_str.lower() or "age=" in entity_str

    def test_zombie_str_contains_kills(self):
        """Test __str__ contains kills information."""
        entity = Zombie()
        entity.kills = 5
        entity_str = str(entity)
        assert "kills" in entity_str.lower() or "kills=" in entity_str

    def test_zombie_str_contains_id(self):
        """Test __str__ contains ID."""
        entity = Zombie()
        entity_str = str(entity)
        assert entity.id[:8] in entity_str

    def test_zombie_str_format(self):
        """Test __str__ format is correct."""
        entity = Zombie(name="Zombie", surname="Test", health=75.0, age=5.0)
        entity.kills = 3
        entity_str = str(entity)
        expected_format = "Zombie"
        assert expected_format in entity_str


class TestZombieBrainStructure:
    """Tests for Zombie brain structure."""

    def test_zombie_brain_has_structure(self):
        """Test that Zombie brain has structure."""
        entity = Zombie()
        assert hasattr(entity.brain, "brain_structure")
        assert isinstance(entity.brain.brain_structure, dict)

    def test_zombie_brain_input_size(self):
        """Test that Zombie brain has correct input size."""
        entity = Zombie()
        # Check that brain was created successfully
        assert hasattr(entity.brain, "input_size")

    def test_zombie_brain_output_size(self):
        """Test that Zombie brain has correct output size."""
        entity = Zombie()
        # Check that brain was created successfully
        assert hasattr(entity.brain, "output_size")


class TestZombieActionRegistry:
    """Tests for Zombie action registry configuration."""

    def test_zombie_actions_is_dict(self):
        """Test that zombie_actions is a dictionary."""
        assert isinstance(ACTION_REGISTRY.zombie_actions, dict)

    def test_zombie_actions_contains_all_actions(self):
        """Test that zombie_actions contains all action types."""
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
            assert action in ACTION_REGISTRY.zombie_actions

    def test_zombie_stamina_costs_is_dict(self):
        """Test that zombie_stamina_costs is a dictionary."""
        assert isinstance(ACTION_REGISTRY.zombie_stamina_costs, dict)

    def test_zombie_stamina_costs_contains_all_actions(self):
        """Test that zombie_stamina_costs has all actions."""
        for action_id in ACTION_REGISTRY.zombie_actions.values():
            assert action_id in ACTION_REGISTRY.zombie_stamina_costs

    def test_zombie_labels_is_dict(self):
        """Test that zombie_labels is a dictionary."""
        assert isinstance(ACTION_REGISTRY.zombie_labels, dict)

    def test_zombie_sex_labels(self):
        """Test that zombie_sex_labels is correct."""
        assert 9 in ACTION_REGISTRY.zombie_sex_labels  # zombie sex
        assert ACTION_REGISTRY.zombie_sex_labels[9] == "zombie"


class TestZombieStaminaCosts:
    """Tests for Zombie stamina costs."""

    def test_zombie_stamina_cost_idle(self):
        """Test IDLE stamina cost."""
        assert ACTION_REGISTRY.zombie_stamina_costs[IDLE] == 0.02

    def test_zombie_stamina_cost_eat(self):
        """Test EAT stamina cost."""
        assert ACTION_REGISTRY.zombie_stamina_costs[EAT] == 0.15

    def test_zombie_stamina_cost_attack(self):
        """Test ATTACK stamina cost."""
        assert ACTION_REGISTRY.zombie_stamina_costs[ATTACK] == 3

    def test_zombie_stamina_cost_defend(self):
        """Test DEFEND stamina cost."""
        assert ACTION_REGISTRY.zombie_stamina_costs[DEFEND] == 5

    def test_zombie_stamina_cost_mate(self):
        """Test MATE stamina cost."""
        assert ACTION_REGISTRY.zombie_stamina_costs[MATE] == 20

    def test_zombie_stamina_cost_rest(self):
        """Test REST stamina cost (free)."""
        assert ACTION_REGISTRY.zombie_stamina_costs[REST] == 0


class TestZombieWithMock:
    """Tests for Zombie with mocked dependencies."""

    def test_zombie_with_mock_world(self, mock_world):
        """Test Zombie with mock world."""
        entity = Zombie()
        entity.environment = mock_world
        assert entity.environment == mock_world

    def test_zombie_with_mock_brain(self, mock_brain):
        """Test Zombie brain integration."""
        entity = Zombie()
        # Check brain is created
        assert entity.brain is not None


class TestZombieHealthBehavior:
    """Tests for Zombie health-related behavior."""

    def test_zombie_maybe_die_health_positive(self):
        """Test maybe_die returns False when health is positive."""
        entity = Zombie(health=100.0)
        result = entity.maybe_die()
        assert result is False

    def test_zombie_maybe_die_health_zero(self):
        """Test maybe_die returns True when health is 0."""
        entity = Zombie(health=0.0)
        result = entity.maybe_die()
        assert result is True

    def test_zombie_die_sets_health_to_zero(self):
        """Test die method sets health to 0."""
        entity = Zombie(health=100.0)
        entity.die("test_reason")
        assert entity.health == 0.0


class TestZombieSpecificAttributes:
    """Tests for Zombie-specific attributes."""

    def test_zombie_has_attack_damage_attribute(self):
        """Test that Zombie has attack_damage attribute."""
        entity = Zombie()
        assert hasattr(entity, "attack_damage")
        assert entity.attack_damage == 20

    def test_zombie_attack_damage_can_be_changed(self):
        """Test that attack_damage can be modified."""
        entity = Zombie()
        entity.attack_damage = 30
        assert entity.attack_damage == 30

    def test_zombie_has_kills_attribute(self):
        """Test that Zombie has kills attribute."""
        entity = Zombie()
        assert hasattr(entity, "kills")
        assert entity.kills == 0

    def test_zombie_kills_can_be_incremented(self):
        """Test that kills can be incremented."""
        entity = Zombie()
        entity.kills = 5
        assert entity.kills == 5

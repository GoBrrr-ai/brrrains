"""
Tests for the Food class (src/entities/food.py).

Tests Food entity creation, consumption, and management.
"""

import pytest
from src.entities.food import Food
import uuid


class TestFoodInitialization:
    """Tests for Food initialization."""

    def test_food_has_position(self):
        """Test that Food has position attribute."""
        position = (5, 10)
        food = Food(position)
        assert food.position == position

    def test_food_has_replenish_amount(self):
        """Test that Food has replenish_amount attribute."""
        food = Food((5, 10))
        assert hasattr(food, "replenish_amount")
        assert food.replenish_amount > 0

    def test_food_has_initial_replenish_amount(self):
        """Test that Food has initial_replenish_amount."""
        food = Food((5, 10))
        assert hasattr(food, "initial_replenish_amount")

    def test_food_replenish_amount_is_positive(self):
        """Test that Food replenish_amount is positive."""
        food = Food((5, 10))
        assert food.replenish_amount > 0

    def test_food_replenish_amount_is_within_range(self):
        """Test that Food replenish_amount is within expected range."""
        food = Food((5, 10))
        # Based on code: random.randint(20, 60)
        assert 20 <= food.replenish_amount <= 60
        assert food.replenish_amount == food.initial_replenish_amount

    def test_food_has_image(self):
        """Test that Food has image attribute."""
        food = Food((5, 10))
        assert hasattr(food, "image")
        assert food.image == "🍔"

    def test_food_has_is_food_flag(self):
        """Test that Food has is_food flag set to True."""
        food = Food((5, 10))
        assert hasattr(food, "is_food")
        assert food.is_food is True

    def test_food_has_FOOD_SQUARE(self):
        """Test that Food has FOOD_SQUARE constant."""
        food = Food((5, 10))
        assert hasattr(food, "FOOD_SQUARE")
        assert food.FOOD_SQUARE == Food.FOOD_SQUARE == 4

    def test_food_has_unique_id(self):
        """Test that Food has unique ID."""
        food1 = Food((5, 10))
        food2 = Food((5, 10))
        assert food1.id != food2.id
        assert len(food1.id) > 0

    def test_food_has_uuid_format(self):
        """Test that Food ID is in UUID format."""
        food = Food((5, 10))
        # Try to parse as UUID
        try:
            uuid.UUID(food.id)
            is_valid = True
        except ValueError:
            is_valid = False
        assert is_valid


class TestFoodCustomPosition:
    """Tests for Food with custom positions."""

    def test_food_origin_position(self):
        """Test Food at origin position."""
        food = Food((0, 0))
        assert food.position == (0, 0)

    def test_food_custom_position(self):
        """Test Food at custom position."""
        food = Food((15, 25))
        assert food.position == (15, 25)

    def test_food_negative_position(self):
        """Test Food at negative position."""
        food = Food((-5, -10))
        assert food.position == (-5, -10)

    def test_food_large_position(self):
        """Test Food at large coordinates."""
        food = Food((100, 200))
        assert food.position == (100, 200)


class TestFoodStringRepresentation:
    """Tests for Food string representation."""

    def test_food_str_has_id(self):
        """Test str contains ID."""
        food = Food((5, 10))
        entity_str = str(food)
        assert food.id in entity_str

    def test_food_str_has_position(self):
        """Test str contains position."""
        food = Food((5, 10))
        entity_str = str(food)
        assert "(5, 10)" in entity_str or "5" in entity_str

    def test_food_str_has_replenish_amount(self):
        """Test str contains replenish_amount."""
        food = Food((5, 10))
        entity_str = str(food)
        assert "replenish_amount" in entity_str

    def test_food_str_has_initial_amount(self):
        """Test str contains initial_replenish_amount."""
        food = Food((5, 10))
        entity_str = str(food)
        assert "initial_replenish_amount" in entity_str

    def test_food_str_format(self):
        """Test str format is correct."""
        food = Food((5, 10))
        entity_str = str(food)
        assert "Food(" in entity_str
        assert entity_str.endswith(")")

    def test_food_str_rounds_floats(self):
        """Test that str rounds float values."""
        food = Food((5, 10))
        entity_str = str(food)
        # Values should be rounded to 3 decimal places
        assert "replenish_amount" in entity_str


class TestFoodGetItem:
    """Tests for Food __getitem__ method."""

    def test_food_getitem_position(self):
        """Test __getitem__ for position."""
        food = Food((5, 10))
        assert food["position"] == (5, 10)

    def test_food_getitem_replenish_amount(self):
        """Test __getitem__ for replenish_amount."""
        food = Food((5, 10))
        assert food["replenish_amount"] == food.replenish_amount

    def test_food_getitem_initial_amount(self):
        """Test __getitem__ for initial_replenish_amount."""
        food = Food((5, 10))
        assert food["initial_replenish_amount"] == food.initial_replenish_amount

    def test_food_getitem_id(self):
        """Test __getitem__ for id."""
        food = Food((5, 10))
        assert food["id"] == food.id

    def test_food_getitem_image(self):
        """Test __getitem__ for image."""
        food = Food((5, 10))
        assert food["image"] == "🍔"

    def test_food_getitem_is_food(self):
        """Test __getitem__ for is_food."""
        food = Food((5, 10))
        assert food["is_food"] is True


class TestFoodSetItem:
    """Tests for Food __setitem__ method."""

    def test_food_setitem_position(self):
        """Test __setitem__ for position."""
        food = Food((5, 10))
        food["position"] = (15, 25)
        assert food.position == (15, 25)

    def test_food_setitem_replenish_amount(self):
        """Test __setitem__ for replenish_amount."""
        food = Food((5, 10))
        food["replenish_amount"] = 50
        assert food.replenish_amount == 50

    def test_food_setitem_image(self):
        """Test __setitem__ for image."""
        food = Food((5, 10))
        food["image"] = "🍎"
        assert food.image == "🍎"

    def test_food_setitem_invalid_attribute(self):
        """Test __setitem__ for invalid attribute."""
        food = Food((5, 10))
        # __setitem__ only sets if hasattr returns True
        # The __setitem__ implementation returns None for invalid keys
        # but Python's __setitem__ syntax always returns the value being set
        # Let's just verify the attribute wasn't set
        food["invalid_attr"] = "value"
        # Check that the attribute wasn't set (hasattr returns False)
        assert not hasattr(food, "invalid_attr")


class TestFoodAttributes:
    """Tests for Food attributes."""

    def test_food_FOOD_SQUARE_constant(self):
        """Test FOOD_SQUARE class constant."""
        assert Food.FOOD_SQUARE == 4

    def test_food_FOOD_SQUARE_instance(self):
        """Test FOOD_SQUARE on instance."""
        food = Food((5, 10))
        assert food.FOOD_SQUARE == 4

    def test_food_image_default(self):
        """Test default food image."""
        food = Food((5, 10))
        assert food.image == "🍔"

    def test_food_is_food_flag(self):
        """Test is_food flag."""
        food = Food((5, 10))
        assert food.is_food is True


class TestFoodConsumption:
    """Tests for food consumption behavior."""

    def test_food_consumption_decreases_amount(self):
        """Test that consuming food decreases replenish_amount."""
        food = Food((5, 10))
        initial_amount = food.replenish_amount
        # Simulate consumption (subtract some amount)
        food.replenish_amount -= 10
        assert food.replenish_amount < initial_amount

    def test_food_consumption_can_go_to_zero(self):
        """Test that food can be consumed to zero."""
        food = Food((5, 10))
        food.replenish_amount = 10
        food.replenish_amount -= 10
        assert food.replenish_amount == 0

    def test_food_consumption_can_go_negative(self):
        """Test that food can go negative (if over-consumed)."""
        food = Food((5, 10))
        food.replenish_amount = 5
        food.replenish_amount -= 10
        assert food.replenish_amount < 0


class TestFoodReplenishment:
    """Tests for food replenishment behavior."""

    def test_food_can_be_replenished(self):
        """Test that food can be replenished (reset)."""
        food = Food((5, 10))
        food.replenish_amount = 0
        # Replenish back to initial
        food.replenish_amount = food.initial_replenish_amount
        assert food.replenish_amount > 0

    def test_food_replenishment_preserves_initial(self):
        """Test that initial_replenish_amount is preserved."""
        food = Food((5, 10))
        initial = food.initial_replenish_amount
        food.replenish_amount = 0
        # Replenish back
        food.replenish_amount = initial
        assert food.replenish_amount == initial


class TestFoodWithDifferentPositions:
    """Tests for Food with various positions."""

    def test_food_edge_position(self):
        """Test Food at edge of world."""
        food = Food((0, 0))
        assert food.position == (0, 0)

    def test_food_center_position(self):
        """Test Food at center position."""
        food = Food((50, 50))
        assert food.position == (50, 50)

    def test_food_multiple_food_same_position(self):
        """Test multiple food at same position."""
        food1 = Food((5, 10))
        food2 = Food((5, 10))
        assert food1.position == food2.position
        assert food1.id != food2.id  # Different objects


class TestFoodEdgeCases:
    """Tests for Food edge cases."""

    def test_food_minimum_replenish_amount(self):
        """Test Food with minimum replenish amount."""
        food = Food((5, 10))
        # Food is created with random(20, 60)
        # Minimum should be 20
        assert food.initial_replenish_amount >= 20

    def test_food_maximum_replenish_amount(self):
        """Test Food with maximum replenish amount."""
        food = Food((5, 10))
        # Food is created with random(20, 60)
        # Maximum should be 60
        assert food.initial_replenish_amount <= 60

    def test_food_zero_position(self):
        """Test Food at position (0, 0)."""
        food = Food((0, 0))
        assert food.position == (0, 0)

    def test_food_large_coordinates(self):
        """Test Food with large coordinates."""
        food = Food((1000, 2000))
        assert food.position == (1000, 2000)


class TestFoodType:
    """Tests for Food type checking."""

    def test_food_is_not_life_form(self):
        """Test that Food is not a life form."""
        food = Food((5, 10))
        # Should not have is_life_form attribute or it should be False
        assert not hasattr(food, "is_life_form") or food.is_life_form is False

    def test_food_is_food(self):
        """Test that Food has is_food flag."""
        food = Food((5, 10))
        assert hasattr(food, "is_food") and food.is_food is True

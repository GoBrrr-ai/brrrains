"""
Tests for the GridCell class (src/entities/grid_cell.py).

Tests GridCell entity management, content tracking, and statistics.
"""

import pytest
from unittest.mock import MagicMock
from src.entities.grid_cell import GridCell
from src.entities.food import Food
import uuid


class TestGridCellInitialization:
    """Tests for GridCell initialization."""

    def test_grid_cell_has_position(self):
        """Test that GridCell has position attribute."""
        position = (5, 10)
        cell = GridCell(position, None)
        assert cell.position == position

    def test_grid_cell_has_value(self):
        """Test that GridCell has value attribute."""
        cell = GridCell((5, 10), None)
        assert hasattr(cell, "value")
        # Default should be EMPTY (0)
        assert cell.value == GridCell.EMPTY

    def test_grid_cell_has_empty_constant(self):
        """Test GridCell.EMPTY constant."""
        assert GridCell.EMPTY == 0

    def test_grid_cell_has_id(self):
        """Test that GridCell has unique ID."""
        cell = GridCell((5, 10), None)
        assert hasattr(cell, "id")
        assert len(cell.id) > 0

    def test_grid_cell_has_unique_id(self):
        """Test that each GridCell has unique ID."""
        cell1 = GridCell((5, 10), None)
        cell2 = GridCell((5, 10), None)
        assert cell1.id != cell2.id

    def test_grid_cell_has_uuid_format(self):
        """Test that GridCell ID is in UUID format."""
        cell = GridCell((5, 10), None)
        try:
            uuid.UUID(cell.id)
            is_valid = True
        except ValueError:
            is_valid = False
        assert is_valid

    def test_grid_cell_has_world_reference(self):
        """Test that GridCell has world reference."""
        mock_world = MagicMock()
        cell = GridCell((5, 10), mock_world)
        assert cell.world == mock_world

    def test_grid_cell_world_none_by_default(self):
        """Test that world can be None."""
        cell = GridCell((5, 10), None)
        assert cell.world is None


class TestGridCellValueManagement:
    """Tests for GridCell value management."""

    def test_grid_cell_clear_value(self):
        """Test clear_value sets value to EMPTY."""
        cell = GridCell((5, 10), None)
        cell.value = "some_value"
        result = cell.clear_value()
        assert result == GridCell.EMPTY
        assert cell.value == GridCell.EMPTY

    def test_grid_cell_get_value(self):
        """Test get_value returns current value."""
        cell = GridCell((5, 10), None)
        assert cell.get_value() == GridCell.EMPTY

    def test_grid_cell_set_value(self):
        """Test set_value changes the value."""
        cell = GridCell((5, 10), None)
        cell.set_value("new_value")
        assert cell.get_value() == "new_value"

    def test_grid_cell_set_value_none(self):
        """Test set_value can be set to None."""
        cell = GridCell((5, 10), None)
        cell.set_value(None)
        assert cell.get_value() is None


class TestGridCellContentChecking:
    """Tests for GridCell content checking methods."""

    def test_grid_cell_is_life_form_false_by_default(self):
        """Test is_life_form returns False by default."""
        cell = GridCell((5, 10), None)
        assert cell.is_life_form() is False

    def test_grid_cell_is_life_form_with_life_form(self, mock_world):
        """Test is_life_form returns True with life form."""
        cell = GridCell((5, 10), mock_world)
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        cell.set_value(mock_life_form)
        assert cell.is_life_form() is True

    def test_grid_cell_is_life_form_checks_hasattr(self):
        """Test is_life_form checks for is_life_form attribute."""
        cell = GridCell((5, 10), None)
        # Test without is_life_form attribute
        mock_value = MagicMock(spec=["other_attr"])
        mock_value.is_life_form = True
        cell.set_value(mock_value)
        # Should work if attribute exists
        assert cell.is_life_form() is True

    def test_grid_cell_is_food_false_by_default(self):
        """Test is_food returns False by default."""
        cell = GridCell((5, 10), None)
        assert cell.is_food() is False

    def test_grid_cell_is_food_with_food(self, mock_world):
        """Test is_food returns True with food."""
        cell = GridCell((5, 10), None)
        food = Food((5, 10))
        cell.set_value(food)
        assert cell.is_food() is True

    def test_grid_cell_is_food_checks_hasattr(self):
        """Test is_food checks for is_food attribute."""
        cell = GridCell((5, 10), None)
        mock_value = MagicMock()
        mock_value.is_food = True
        cell.set_value(mock_value)
        assert cell.is_food() is True

    def test_grid_cell_cell_is_empty_true_by_default(self):
        """Test cell_is_empty returns True by default."""
        cell = GridCell((5, 10), None)
        assert cell.cell_is_empty() is True

    def test_grid_cell_cell_is_empty_false_with_value(self):
        """Test cell_is_empty returns False with value."""
        cell = GridCell((5, 10), None)
        cell.set_value("value")
        assert cell.cell_is_empty() is False

    def test_grid_cell_cell_is_empty_with_food(self):
        """Test cell_is_empty returns False with food."""
        cell = GridCell((5, 10), None)
        food = Food((5, 10))
        cell.set_value(food)
        assert cell.cell_is_empty() is False


class TestGridCellStatistics:
    """Tests for GridCell statistics tracking."""

    def test_grid_cell_starts_with_zero_visits(self):
        """Test that life_forms_visited starts at 0."""
        cell = GridCell((5, 10), None)
        assert cell.life_forms_visited == 0

    def test_grid_cell_starts_with_zero_food_grown(self):
        """Test that food_grown starts at 0."""
        cell = GridCell((5, 10), None)
        assert cell.food_grown == 0

    def test_grid_cell_increments_visits_on_life_form(self, mock_world):
        """Test that visits increment when life form is set."""
        cell = GridCell((5, 10), mock_world)
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        cell.set_value(mock_life_form)
        assert cell.life_forms_visited == 1

    def test_grid_cell_increments_visits_multiple_life_forms(self, mock_world):
        """Test visits increment with multiple life forms."""
        cell = GridCell((5, 10), mock_world)
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        cell.set_value(mock_life_form)
        cell.set_value(mock_life_form)
        # Each set increments the counter
        assert cell.life_forms_visited == 2

    def test_grid_cell_increments_food_grown(self, mock_world):
        """Test that food_grown increments when food is set."""
        cell = GridCell((5, 10), mock_world)
        food = Food((5, 10))
        cell.set_value(food)
        assert cell.food_grown == 1

    def test_grid_cell_increments_food_grown_multiple(self, mock_world):
        """Test food_grown increments with multiple food."""
        cell = GridCell((5, 10), mock_world)
        food = Food((5, 10))
        cell.set_value(food)
        cell.set_value(food)
        assert cell.food_grown == 2


class TestGridCellWithLifeForm:
    """Tests for GridCell with life form content."""

    def test_grid_cell_with_mock_life_form(self, mock_world):
        """Test GridCell with mock life form."""
        cell = GridCell((5, 10), mock_world)
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        cell.set_value(mock_life_form)

        assert cell.is_life_form() is True
        assert cell.life_forms_visited == 1

    def test_grid_cell_replaces_content(self, mock_world):
        """Test that GridCell can replace content."""
        cell = GridCell((5, 10), mock_world)
        mock_life_form1 = MagicMock()
        mock_life_form1.is_life_form = True
        cell.set_value(mock_life_form1)
        assert cell.life_forms_visited == 1

        mock_life_form2 = MagicMock()
        mock_life_form2.is_life_form = True
        cell.set_value(mock_life_form2)
        # Visits should increment
        assert cell.life_forms_visited == 2


class TestGridCellWithFood:
    """Tests for GridCell with food content."""

    def test_grid_cell_with_real_food(self, mock_world):
        """Test GridCell with actual Food object."""
        cell = GridCell((5, 10), mock_world)
        food = Food((5, 10))
        cell.set_value(food)

        assert cell.is_food() is True
        assert cell.food_grown == 1

    def test_grid_cell_food_preserves_food_object(self, mock_world):
        """Test that food object is preserved in GridCell."""
        cell = GridCell((5, 10), mock_world)
        food = Food((5, 10))
        cell.set_value(food)

        assert cell.value is food
        assert cell.value.position == (5, 10)
        assert cell.value.is_food is True


class TestGridCellEdgeCases:
    """Tests for GridCell edge cases."""

    def test_grid_cell_set_value_none(self):
        """Test setting value to None."""
        cell = GridCell((5, 10), None)
        cell.set_value(None)
        # None has no is_life_form or is_food attributes
        assert cell.is_life_form() is False
        assert cell.is_food() is False

    def test_grid_cell_set_value_without_is_life_form(self):
        """Test setting value without is_life_form attribute."""
        cell = GridCell((5, 10), None)
        cell.set_value("string_value")
        assert cell.is_life_form() is False

    def test_grid_cell_set_value_without_is_food(self):
        """Test setting value without is_food attribute."""
        cell = GridCell((5, 10), None)
        cell.set_value("string_value")
        assert cell.is_food() is False

    def test_grid_cell_empty_value_is_zero(self):
        """Test that EMPTY value is 0."""
        cell = GridCell((5, 10), None)
        assert cell.value == 0
        assert GridCell.EMPTY == 0


class TestGridCellStringRepresentation:
    """Tests for GridCell string representation."""

    def test_grid_cell_str_has_id(self):
        """Test str contains ID."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert cell.id in entity_str

    def test_grid_cell_str_has_position(self):
        """Test str contains position."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert "(5, 10)" in entity_str or "5" in entity_str

    def test_grid_cell_str_has_visits(self):
        """Test str contains life_forms_visited."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert "life_forms_visited" in entity_str

    def test_grid_cell_str_has_food_grown(self):
        """Test str contains food_grown."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert "food_grown" in entity_str

    def test_grid_cell_str_has_value(self):
        """Test str contains value."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert "value" in entity_str

    def test_grid_cell_str_format(self):
        """Test str format is correct."""
        cell = GridCell((5, 10), None)
        entity_str = str(cell)
        assert "GridCell(" in entity_str
        assert entity_str.endswith(")")


class TestGridCellDunderMethods:
    """Tests for GridCell __getitem__ and __setitem__."""

    def test_grid_cell_getitem_position(self):
        """Test __getitem__ for position."""
        cell = GridCell((5, 10), None)
        assert cell["position"] == (5, 10)

    def test_grid_cell_getitem_value(self):
        """Test __getitem__ for value."""
        cell = GridCell((5, 10), None)
        cell.value = "test"
        assert cell["value"] == "test"

    def test_grid_cell_getitem_id(self):
        """Test __getitem__ for id."""
        cell = GridCell((5, 10), None)
        assert cell["id"] == cell.id

    def test_grid_cell_setitem_position(self):
        """Test __setitem__ for position."""
        cell = GridCell((5, 10), None)
        cell["position"] = (15, 25)
        assert cell.position == (15, 25)

    def test_grid_cell_setitem_value(self):
        """Test __setitem__ for value."""
        cell = GridCell((5, 10), None)
        cell["value"] = "new_value"
        assert cell.value == "new_value"

    def test_grid_cell_setitem_invalid_attribute(self):
        """Test __setitem__ for invalid attribute."""
        cell = GridCell((5, 10), None)
        # GridCell.__setitem__ only sets if hasattr returns True
        # The __setitem__ implementation returns None for invalid keys
        # but Python's __setitem__ syntax always returns the value being set
        # Let's just verify the attribute wasn't set
        cell["invalid_attr"] = "value"
        # Check that the attribute wasn't set (hasattr returns False)
        assert not hasattr(cell, "invalid_attr")


class TestGridCellMultipleContentTypes:
    """Tests for GridCell with multiple content types."""

    def test_grid_cell_life_form_then_food(self, mock_world):
        """Test GridCell with life form then food."""
        cell = GridCell((5, 10), mock_world)
        # Create a mock with explicit is_life_form=True and is_food=False
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        mock_life_form.is_food = False
        cell.set_value(mock_life_form)

        assert cell.life_forms_visited == 1
        # food_grown stays 0 since no food was set yet
        assert cell.food_grown == 0

        food = Food((5, 10))
        cell.set_value(food)

        # food_grown should increment when food is set
        assert cell.food_grown == 1
        # Visits should still be 1 (only life forms increment)
        assert cell.life_forms_visited == 1

    def test_grid_cell_food_then_life_form(self, mock_world):
        """Test GridCell with food then life form."""
        cell = GridCell((5, 10), mock_world)
        food = Food((5, 10))
        cell.set_value(food)

        assert cell.life_forms_visited == 0
        # food_grown increments when food is set
        assert cell.food_grown == 1

        # Create a mock with explicit is_life_form=True and is_food=False
        mock_life_form = MagicMock()
        mock_life_form.is_life_form = True
        mock_life_form.is_food = False
        cell.set_value(mock_life_form)

        assert cell.life_forms_visited == 1
        # food_grown stays at 1 (no change when setting life form)
        assert cell.food_grown == 1


class TestGridCellValueRetrieval:
    """Tests for GridCell value retrieval."""

    def test_grid_cell_get_value_after_set(self):
        """Test get_value after set_value."""
        cell = GridCell((5, 10), None)
        cell.set_value("test")
        assert cell.get_value() == "test"

    def test_grid_cell_get_value_after_clear(self):
        """Test get_value after clear_value."""
        cell = GridCell((5, 10), None)
        cell.set_value("test")
        cell.clear_value()
        assert cell.get_value() == GridCell.EMPTY

    def test_grid_cell_value_can_be_none(self):
        """Test that GridCell value can be None."""
        cell = GridCell((5, 10), None)
        cell.set_value(None)
        assert cell.get_value() is None


class TestGridCellWorldInteraction:
    """Tests for GridCell world interaction."""

    def test_grid_cell_stores_world_reference(self):
        """Test that GridCell stores world reference."""
        mock_world = MagicMock()
        cell = GridCell((5, 10), mock_world)
        assert cell.world == mock_world

    def test_grid_cell_world_can_be_changed(self):
        """Test that world reference can be changed."""
        mock_world1 = MagicMock()
        mock_world2 = MagicMock()
        cell = GridCell((5, 10), mock_world1)
        assert cell.world == mock_world1

        cell.world = mock_world2
        assert cell.world == mock_world2

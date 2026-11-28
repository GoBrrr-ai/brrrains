"""Tests for the grid module.

This module provides comprehensive tests for the GridManager class
and grid operations.
"""

from __future__ import annotations

import pytest
from typing import Any
from unittest.mock import MagicMock, patch

from src.simulation.grid import GridManager
from src.entities.grid_cell import GridCell
from src.entities.life_form import LifeForm
from src.entities.food import Food


class TestGridManagerInit:
    """Tests for GridManager initialization."""

    def test_init_creates_grid(self, mock_world: Any) -> None:
        """Test that GridManager creates a 2D grid."""
        grid = GridManager(size=20, world=mock_world)

        assert len(grid.cells) == 20
        assert all(len(row) == 20 for row in grid.cells)

    def test_init_initializes_all_cells(self, mock_world: Any) -> None:
        """Test that GridManager initializes all cells."""
        grid = GridManager(size=5, world=mock_world)

        assert len(grid.cells) == 5
        for row in grid.cells:
            for cell in row:
                assert isinstance(cell, GridCell)

    def test_init_sets_size(self, mock_world: Any) -> None:
        """Test that GridManager sets the size attribute."""
        grid = GridManager(size=15, world=mock_world)

        assert grid.size == 15

    def test_init_sets_world_reference(self, mock_world: Any) -> None:
        """Test that GridManager sets the world reference."""
        grid = GridManager(size=10, world=mock_world)

        assert grid.world == mock_world

    def test_init_different_grid_sizes(self, mock_world: Any) -> None:
        """Test GridManager with different grid sizes."""
        for size in [5, 10, 20, 50]:
            grid = GridManager(size=size, world=mock_world)

            assert grid.size == size
            assert len(grid.cells) == size
            assert all(len(row) == size for row in grid.cells)

    def test_init_handles_empty_world(self, mock_world: Any) -> None:
        """Test GridManager with minimal grid."""
        grid = GridManager(size=1, world=mock_world)

        assert len(grid.cells) == 1
        assert len(grid.cells[0]) == 1


class TestGridCellAccess:
    """Tests for cell access methods."""

    def test_get_cell_returns_correct_cell(self, grid_manager: Any) -> None:
        """Test that get_cell returns the correct cell."""
        cell = grid_manager.get_cell(5, 5)

        assert isinstance(cell, GridCell)
        assert cell.position == (5, 5)

    def test_get_cell_returns_different_cells(self, grid_manager: Any) -> None:
        """Test that get_cell returns different cells for different positions."""
        cell1 = grid_manager.get_cell(5, 5)
        cell2 = grid_manager.get_cell(6, 6)

        assert cell1 != cell2
        assert cell1.position != cell2.position

    def test_get_value_returns_cell_value(self, grid_manager: Any) -> None:
        """Test that get_value returns cell value."""
        # Initially cells should be empty
        value = grid_manager.get_value(5, 5)

        assert value == GridCell.EMPTY

    def test_set_value_sets_cell_value(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test that set_value sets cell value."""
        grid_manager.set_value(5, 5, mock_life_form)

        value = grid_manager.get_value(5, 5)
        assert value == mock_life_form

    def test_clear_value_clears_cell(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test that clear_value clears cell."""
        grid_manager.set_value(5, 5, mock_life_form)
        cleared = grid_manager.clear_value(5, 5)

        assert cleared == GridCell.EMPTY
        assert grid_manager.get_value(5, 5) == GridCell.EMPTY

    def test_cell_is_empty_for_empty_cell(self, grid_manager: Any) -> None:
        """Test that cell_is_empty returns True for empty cell."""
        assert grid_manager.cell_is_empty(5, 5) is True

    def test_cell_is_empty_for_occupied_cell(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test that cell_is_empty returns False for occupied cell."""
        grid_manager.set_value(5, 5, mock_life_form)

        assert grid_manager.cell_is_empty(5, 5) is False

    def test_is_life_form_detects_life_form(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test that is_life_form detects life forms."""
        grid_manager.set_value(5, 5, mock_life_form)

        assert grid_manager.is_life_form(5, 5) is True

    def test_is_life_form_for_empty_cell(self, grid_manager: Any) -> None:
        """Test that is_life_form returns False for empty cell."""
        assert grid_manager.is_life_form(5, 5) is False

    def test_is_food_detects_food(self, grid_manager: Any, mock_food: Any) -> None:
        """Test that is_food detects food."""
        grid_manager.set_value(5, 5, mock_food)

        assert grid_manager.is_food(5, 5) is True

    def test_is_food_for_empty_cell(self, grid_manager: Any) -> None:
        """Test that is_food returns False for empty cell."""
        assert grid_manager.is_food(5, 5) is False


class TestGridOperations:
    """Tests for grid operations."""

    def test_get_adjacent_cells_4_directions(self, grid_manager: Any) -> None:
        """Test get_adjacent_cells with include_diagonal=False."""
        cells = grid_manager.get_adjacent_cells(10, 10, include_diagonal=False)

        assert len(cells) == 4
        assert (9, 10) in [c.position for c in cells]
        assert (11, 10) in [c.position for c in cells]
        assert (10, 9) in [c.position for c in cells]
        assert (10, 11) in [c.position for c in cells]

    def test_get_adjacent_cells_8_directions(self, grid_manager: Any) -> None:
        """Test get_adjacent_cells with include_diagonal=True."""
        cells = grid_manager.get_adjacent_cells(10, 10, include_diagonal=True)

        assert len(cells) == 8

    def test_get_adjacent_cells_at_boundary(self, grid_manager: Any) -> None:
        """Test get_adjacent_cells at grid boundary."""
        cells = grid_manager.get_adjacent_cells(0, 0, include_diagonal=True)

        # Should only have 3 adjacent cells at corner
        assert len(cells) == 3

    def test_get_adjacent_cells_at_edge(self, grid_manager: Any) -> None:
        """Test get_adjacent_cells at grid edge."""
        cells = grid_manager.get_adjacent_cells(0, 10, include_diagonal=True)

        # Should only have 5 adjacent cells at edge
        assert len(cells) == 5

    def test_get_adjacent_values_returns_values(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test get_adjacent_values returns cell values."""
        # Place mock_life_form at a neighbor position (9, 10 is left of 10, 10)
        grid_manager.set_value(9, 10, mock_life_form)

        values = grid_manager.get_adjacent_values(10, 10, include_diagonal=False)

        # At least one adjacent cell should contain the life form
        assert mock_life_form in values

    def test_get_adjacent_values_empty_grid(self, grid_manager: Any) -> None:
        """Test get_adjacent_values on empty grid."""
        values = grid_manager.get_adjacent_values(10, 10, include_diagonal=False)

        assert all(v == GridCell.EMPTY for v in values)

    def test_find_nearest_free_square_finds_nearest(self, grid_manager: Any) -> None:
        """Test find_nearest_free_square finds nearest free square."""
        # Set some cells as occupied
        grid_manager.set_value(5, 5, MagicMock())
        grid_manager.set_value(5, 6, MagicMock())

        free_pos = grid_manager.find_nearest_free_square(5, 5)

        # Should return a free position
        assert grid_manager.cell_is_empty(free_pos[0], free_pos[1])

    def test_find_nearest_free_square_returns_tuple(self, grid_manager: Any) -> None:
        """Test find_nearest_free_square returns tuple."""
        pos = grid_manager.find_nearest_free_square(0, 0)

        assert isinstance(pos, tuple)
        assert len(pos) == 2

    def test_find_nearest_free_square_handles_full_grid(
        self, grid_manager: Any
    ) -> None:
        """Test find_nearest_free_square with random fallback."""
        # Fill most of the grid
        for x in range(min(grid_manager.size, 10)):
            for y in range(min(grid_manager.size, 10)):
                grid_manager.set_value(x, y, MagicMock())

        pos = grid_manager.find_nearest_free_square(0, 0)

        # Should return a valid position
        assert 0 <= pos[0] < grid_manager.size
        assert 0 <= pos[1] < grid_manager.size

    def test_find_nearest_free_square_finds_empty(self, grid_manager: Any) -> None:
        """Test find_nearest_free_square finds empty position."""
        # Set some distant cells
        grid_manager.set_value(15, 15, MagicMock())

        pos = grid_manager.find_nearest_free_square(0, 0)

        # The nearest free should be (0, 0) since it's empty
        assert pos == (0, 0)

    def test_find_nearest_free_square_searches_around_center(
        self, grid_manager: Any
    ) -> None:
        """Test find_nearest_free_square searches around center position."""
        # Center position is occupied
        grid_manager.set_value(10, 10, MagicMock())

        pos = grid_manager.find_nearest_free_square(10, 10)

        # Should find a nearby free position
        distance = abs(pos[0] - 10) + abs(pos[1] - 10)
        assert distance > 0

    def test_get_adjacent_entities_by_instance(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test get_adjacent_entities_by_instance returns matching entities."""
        # Place mock_life_form at a neighbor position (9, 10 is left of 10, 10)
        grid_manager.set_value(9, 10, mock_life_form)

        entities = grid_manager.get_adjacent_entities_by_instance(
            10, 10, type(mock_life_form)
        )

        assert mock_life_form in entities

    def test_get_adjacent_entities_by_instance_filters_by_type(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test get_adjacent_entities_by_instance filters by type."""
        other_life_form = MagicMock()
        other_life_form.is_life_form = False
        # Place other_life_form at a neighbor position (9, 10 is left of 10, 10)
        grid_manager.set_value(9, 10, other_life_form)

        entities = grid_manager.get_adjacent_entities_by_instance(
            10, 10, type(mock_life_form)
        )

        assert other_life_form not in entities


class TestGridCell:
    """Tests for GridCell class."""

    def test_cell_initially_empty(self, mock_world: Any) -> None:
        """Test that a new cell is initially empty."""
        cell = GridCell((5, 5), mock_world)

        assert cell.value == GridCell.EMPTY

    def test_cell_sets_value(self, mock_world: Any) -> None:
        """Test that cell can set value."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value("test_value")

        assert cell.get_value() == "test_value"

    def test_cell_clears_value(self, mock_world: Any) -> None:
        """Test that cell can clear value."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value("test_value")
        cleared = cell.clear_value()

        assert cleared == GridCell.EMPTY
        assert cell.get_value() == GridCell.EMPTY

    def test_cell_is_life_form_when_set(
        self, mock_world: Any, mock_life_form: Any
    ) -> None:
        """Test that cell correctly identifies life forms."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value(mock_life_form)

        assert cell.is_life_form() is True

    def test_cell_is_not_life_form_when_empty(self, mock_world: Any) -> None:
        """Test that cell correctly identifies non-life forms."""
        cell = GridCell((5, 5), mock_world)

        assert cell.is_life_form() is False

    def test_cell_is_food_when_set(self, mock_world: Any, mock_food: Any) -> None:
        """Test that cell correctly identifies food."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value(mock_food)

        assert cell.is_food() is True

    def test_cell_is_not_food_when_empty(self, mock_world: Any) -> None:
        """Test that cell correctly identifies non-food."""
        cell = GridCell((5, 5), mock_world)

        assert cell.is_food() is False

    def test_cell_cell_is_empty_when_empty(self, mock_world: Any) -> None:
        """Test that cell_is_empty returns True when empty."""
        cell = GridCell((5, 5), mock_world)

        assert cell.cell_is_empty() is True

    def test_cell_cell_is_empty_when_set(self, mock_world: Any) -> None:
        """Test that cell_is_empty returns False when set."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value("test_value")

        assert cell.cell_is_empty() is False

    def test_cell_sets_statistics_for_life_form(
        self, mock_world: Any, mock_life_form: Any
    ) -> None:
        """Test that cell sets statistics for life forms."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value(mock_life_form)

        assert cell.life_forms_visited > 0

    def test_cell_sets_statistics_for_food(
        self, mock_world: Any, mock_food: Any
    ) -> None:
        """Test that cell sets statistics for food."""
        cell = GridCell((5, 5), mock_world)
        cell.set_value(mock_food)

        assert cell.food_grown > 0

    def test_cell_has_unique_id(self, mock_world: Any) -> None:
        """Test that each cell has a unique ID."""
        cell1 = GridCell((5, 5), mock_world)
        cell2 = GridCell((5, 5), mock_world)

        assert cell1.id != cell2.id

    def test_cell_has_position(self, mock_world: Any) -> None:
        """Test that cell has position attribute."""
        cell = GridCell((5, 5), mock_world)

        assert cell.position == (5, 5)


class TestGridManagerEdgeCases:
    """Tests for GridManager edge cases."""

    def test_init_with_size_one(self, mock_world: Any) -> None:
        """Test GridManager with size 1."""
        grid = GridManager(size=1, world=mock_world)

        assert len(grid.cells) == 1
        assert len(grid.cells[0]) == 1
        assert grid.cell_is_empty(0, 0)

    def test_set_value_at_boundary(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test setting value at grid boundary."""
        max_pos = grid_manager.size - 1
        grid_manager.set_value(max_pos, max_pos, mock_life_form)

        assert grid_manager.get_value(max_pos, max_pos) == mock_life_form

    def test_get_adjacent_cells_at_corner(self, grid_manager: Any) -> None:
        """Test get_adjacent_cells at corner."""
        # Top-left corner
        cells = grid_manager.get_adjacent_cells(0, 0, include_diagonal=True)
        assert len(cells) == 3

        # Top-right corner
        max_pos = grid_manager.size - 1
        cells = grid_manager.get_adjacent_cells(max_pos, 0, include_diagonal=True)
        assert len(cells) == 3

        # Bottom-left corner
        cells = grid_manager.get_adjacent_cells(0, max_pos, include_diagonal=True)
        assert len(cells) == 3

        # Bottom-right corner
        cells = grid_manager.get_adjacent_cells(max_pos, max_pos, include_diagonal=True)
        assert len(cells) == 3

    def test_find_nearest_free_square_on_full_grid(self, mock_world: Any) -> None:
        """Test find_nearest_free_square when grid is full."""
        # Create a grid
        grid = GridManager(size=5, world=mock_world)

        # Fill all cells
        for x in range(5):
            for y in range(5):
                grid.set_value(x, y, MagicMock())

        # Should still return a position (random fallback)
        pos = grid.find_nearest_free_square(0, 0)
        assert 0 <= pos[0] < 5
        assert 0 <= pos[1] < 5

    def test_get_value_outside_bounds(self, grid_manager: Any) -> None:
        """Test get_value with out-of-bounds coordinates."""
        max_pos = grid_manager.size

        with pytest.raises(IndexError):
            grid_manager.get_value(max_pos, 0)

        with pytest.raises(IndexError):
            grid_manager.get_value(0, max_pos)

    def test_set_value_outside_bounds(
        self, grid_manager: Any, mock_life_form: Any
    ) -> None:
        """Test set_value with out-of-bounds coordinates."""
        max_pos = grid_manager.size

        with pytest.raises(IndexError):
            grid_manager.set_value(max_pos, 0, mock_life_form)

        with pytest.raises(IndexError):
            grid_manager.set_value(0, max_pos, mock_life_form)

    def test_clear_value_outside_bounds(self, grid_manager: Any) -> None:
        """Test clear_value with out-of-bounds coordinates."""
        max_pos = grid_manager.size

        with pytest.raises(IndexError):
            grid_manager.clear_value(max_pos, 0)

        with pytest.raises(IndexError):
            grid_manager.clear_value(0, max_pos)

    def test_cell_is_empty_outside_bounds(self, grid_manager: Any) -> None:
        """Test cell_is_empty with out-of-bounds coordinates."""
        max_pos = grid_manager.size

        with pytest.raises(IndexError):
            grid_manager.cell_is_empty(max_pos, 0)

        with pytest.raises(IndexError):
            grid_manager.cell_is_empty(0, max_pos)


class TestGridManagerPerformance:
    """Tests for GridManager performance."""

    def test_large_grid_creation(self, mock_world: Any) -> None:
        """Test GridManager creation with large grid."""
        import time

        start = time.time()

        grid = GridManager(size=100, world=mock_world)

        elapsed = time.time() - start
        assert elapsed < 1.0  # Should be fast

    def test_grid_access_performance(self, mock_world: Any) -> None:
        """Test grid access performance."""
        grid = GridManager(size=100, world=mock_world)

        import time

        start = time.time()

        for _ in range(1000):
            x = grid.get_value(50, 50)

        elapsed = time.time() - start
        assert elapsed < 1.0  # Should be fast

    def test_adjacent_cells_performance(self, mock_world: Any) -> None:
        """Test get_adjacent_cells performance."""
        import time

        grid = GridManager(size=100, world=mock_world)

        start = time.time()

        for _ in range(100):
            cells = grid.get_adjacent_cells(50, 50)

        elapsed = time.time() - start
        assert elapsed < 1.0  # Should be fast

    def test_nearest_free_square_performance(self, mock_world: Any) -> None:
        """Test find_nearest_free_square performance."""
        import time

        grid = GridManager(size=100, world=mock_world)

        start = time.time()

        for _ in range(100):
            pos = grid.find_nearest_free_square(50, 50)

        elapsed = time.time() - start
        assert elapsed < 1.0  # Should be fast

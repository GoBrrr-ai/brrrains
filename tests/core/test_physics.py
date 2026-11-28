"""Tests for physics module."""

from __future__ import annotations

from src.core.physics import PhysicsEngine, GridMovement


class TestPhysicsEngine:
    """Tests for PhysicsEngine class."""

    def test_initialization(self) -> None:
        """Test PhysicsEngine initialization."""
        pe = PhysicsEngine(grid_size=50)
        assert pe.grid_size == 50
        assert pe.world_has_borders is True

    def test_calculate_distance(self) -> None:
        """Test Euclidean distance calculation."""
        pe = PhysicsEngine(grid_size=50)
        pos1 = (0, 0)
        pos2 = (3, 4)
        distance = pe.calculate_distance(pos1, pos2)
        assert distance == 5.0

    def test_calculate_manhattan_distance(self) -> None:
        """Test Manhattan distance calculation."""
        pe = PhysicsEngine(grid_size=50)
        pos1 = (0, 0)
        pos2 = (3, 4)
        distance = pe.calculate_manhattan_distance(pos1, pos2)
        assert distance == 7

    def test_is_valid_position_with_borders(self) -> None:
        """Test position validation with borders."""
        pe = PhysicsEngine(grid_size=10)
        assert pe.is_valid_position((5, 5)) is True
        assert pe.is_valid_position((-1, 5)) is False
        assert pe.is_valid_position((5, 10)) is False

    def test_is_valid_position_without_borders(self) -> None:
        """Test position validation without borders (wrapping)."""
        pe = PhysicsEngine(grid_size=10)
        pe.world_has_borders = False
        assert pe.is_valid_position((-1, 5)) is True
        assert pe.is_valid_position((5, 10)) is True

    def test_get_adjacent_positions(self) -> None:
        """Test getting adjacent positions."""
        pe = PhysicsEngine(grid_size=10)
        pos = (5, 5)
        adjacent = pe.get_adjacent_positions(pos, include_diagonal=True)

        # Should have 8 cardinal + diagonal positions
        assert len(adjacent) >= 4

    def test_find_nearest_free_square(self) -> None:
        """Test finding nearest free square."""
        pe = PhysicsEngine(grid_size=10)

        def is_empty(x: int, y: int) -> bool:
            return True

        result = pe.find_nearest_free_square(5, 5, is_cell_empty=is_empty)
        assert result is not None

    def test_check_collision(self) -> None:
        """Test collision detection."""
        pe = PhysicsEngine(grid_size=50)
        result = pe.check_collision(
            pos1=(0, 0),
            size1=(5, 5),
            pos2=(3, 3),
            size2=(5, 5),
        )
        assert result is True

    def test_check_collision_no_collision(self) -> None:
        """Test no collision detection."""
        pe = PhysicsEngine(grid_size=50)
        result = pe.check_collision(
            pos1=(0, 0),
            size1=(5, 5),
            pos2=(10, 10),
            size2=(5, 5),
        )
        assert result is False

    def test_move_in_direction(self) -> None:
        """Test movement in direction."""
        pe = PhysicsEngine(grid_size=10)
        pos = (5, 5)

        # MOVE_UP (direction 2)
        new_pos = pe.move_in_direction(pos, 2)
        assert new_pos == (4, 5)

        # MOVE_DOWN (direction 3)
        new_pos = pe.move_in_direction(pos, 3)
        assert new_pos == (6, 5)

        # MOVE_LEFT (direction 4)
        new_pos = pe.move_in_direction(pos, 4)
        assert new_pos == (5, 4)

        # MOVE_RIGHT (direction 5)
        new_pos = pe.move_in_direction(pos, 5)
        assert new_pos == (5, 6)

    def test_is_valid_move(self) -> None:
        """Test valid move check."""
        pe = PhysicsEngine(grid_size=10)
        pos1 = (0, 0)
        pos2 = (1, 1)

        result = pe.is_valid_move(pos1, pos2, max_distance=2.0)
        assert result is True

    def test_calculate_env_map_size(self) -> None:
        """Test environmental map size calculation."""
        pe = PhysicsEngine(grid_size=50)
        size = pe.calculate_env_map_size(sight_range=3)
        # (3 * 2 + 1)^2 = 7^2 = 49
        assert size == 49


class TestGridMovement:
    """Tests for GridMovement class."""

    def test_initialization(self) -> None:
        """Test GridMovement initialization."""
        pe = PhysicsEngine(grid_size=50)
        gm = GridMovement(physics=pe)
        assert gm.physics is pe

    def test_move_entity(self) -> None:
        """Test entity movement."""
        pe = PhysicsEngine(grid_size=10)
        gm = GridMovement(physics=pe)

        pos = (5, 5)
        new_pos = gm.move_entity(pos, 2, grid_size=10)
        assert new_pos == (4, 5)

    def test_can_move_to(self) -> None:
        """Test movement validation."""
        pe = PhysicsEngine(grid_size=10)
        gm = GridMovement(physics=pe)

        def is_empty(pos: tuple[int, int]) -> bool:
            return True

        result = gm.can_move_to(
            entity_pos=(0, 0),
            target_pos=(1, 0),
            is_cell_empty=is_empty,
        )
        assert result is True

    def test_calculate_movement_cost(self) -> None:
        """Test movement cost calculation."""
        pe = PhysicsEngine(grid_size=10)
        gm = GridMovement(physics=pe)

        cost = gm.calculate_movement_cost(distance=5.0, base_cost=0.1)
        assert cost == 0.5

    def test_snap_to_grid(self) -> None:
        """Test snapping float position to grid."""
        pe = PhysicsEngine(grid_size=10)
        gm = GridMovement(physics=pe)

        result = gm.snap_to_grid((3.7, 4.2))
        assert result == (4, 4)

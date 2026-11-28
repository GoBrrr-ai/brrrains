"""
Tests for the base entity module (src/entities/base.py).
"""

import pytest
from src.entities.base import LifeForm, BrainCallable
from src.entities.emojai import Emojai
from src.entities.zombie import Zombie


class TestBrainCallableProtocol:
    """Tests for the BrainCallable protocol."""

    def test_protocol_has_forward_method(self):
        """Test that BrainCallable defines forward method."""
        # The protocol defines forward as a method
        assert "forward" in dir(BrainCallable)

    def test_protocol_has_decide_action_method(self):
        """Test that BrainCallable defines decide_action method."""
        assert "decide_action" in dir(BrainCallable)

    def test_protocol_has_store_brain_method(self):
        """Test that BrainCallable defines store_brain method."""
        assert "store_brain" in dir(BrainCallable)

    def test_protocol_has_load_brain_method(self):
        """Test that BrainCallable defines load_brain method."""
        assert "load_brain" in dir(BrainCallable)

    def test_protocol_has_mutate_brain_structure_method(self):
        """Test that BrainCallable defines mutate_brain_structure method."""
        assert "mutate_brain_structure" in dir(BrainCallable)

    def test_protocol_has_crossover_brain_structure_method(self):
        """Test that BrainCallable defines crossover_brain_structure method."""
        assert "crossover_brain_structure" in dir(BrainCallable)


class TestLifeFormAbstractClass:
    """Tests for the LifeForm abstract base class."""

    def test_life_form_is_abstract(self):
        """Test that LifeForm is an abstract class."""
        # Cannot instantiate LifeForm directly
        with pytest.raises(TypeError):
            LifeForm()

    def test_life_form_has_abstract_methods(self):
        """Test that LifeForm has all required abstract methods."""
        # Check that abstract methods are defined
        abstract_methods = [
            "update",
            "get_position",
            "get_energy",
            "die",
            "_process_brain",
            "_consume_energy",
            "_reproduce",
            "get_input_attributes",
            "get_input_attributes_size",
        ]
        for method in abstract_methods:
            assert hasattr(LifeForm, method), f"Missing abstract method: {method}"


class TestLifeFormInitialization:
    """Tests for LifeForm initialization (when subclassed)."""

    def test_life_form_has_default_attributes(self):
        """Test that LifeForm has default attributes set."""

        class ConcreteLifeForm(LifeForm):
            """Concrete implementation of LifeForm."""

            def update(self, delta_time: float = 1.0) -> None:
                pass

            def get_position(self) -> tuple[int, int]:
                return (0, 0)

            def get_energy(self) -> tuple[float, float]:
                return (0.0, 0.0)

            def die(self, reason: str) -> None:
                pass

            def _process_brain(self) -> int:
                return 0

            def _consume_energy(self, action: int) -> float:
                return 0.0

            def _reproduce(self, partner: LifeForm) -> LifeForm | None:
                return None

            def get_input_attributes(self) -> list[float]:
                return [0.0] * 10

            def get_input_attributes_size(self, brain_structure: dict) -> int:
                return 10

        entity = ConcreteLifeForm()
        assert hasattr(entity, "id")
        assert hasattr(entity, "health")
        assert hasattr(entity, "max_health")
        assert hasattr(entity, "stamina")
        assert hasattr(entity, "max_stamina")
        assert hasattr(entity, "age")
        assert hasattr(entity, "position")
        assert hasattr(entity, "action")
        assert hasattr(entity, "type")

    def test_life_form_init_with_custom_values(self):
        """Test LifeForm initialization with custom values."""

        class ConcreteLifeForm(LifeForm):
            """Concrete implementation of LifeForm."""

            def update(self, delta_time: float = 1.0) -> None:
                pass

            def get_position(self) -> tuple[int, int]:
                return (0, 0)

            def get_energy(self) -> tuple[float, float]:
                return (0.0, 0.0)

            def die(self, reason: str) -> None:
                pass

            def _process_brain(self) -> int:
                return 0

            def _consume_energy(self, action: int) -> float:
                return 0.0

            def _reproduce(self, partner: LifeForm) -> LifeForm | None:
                return None

            def get_input_attributes(self) -> list[float]:
                return [0.0] * 10

            def get_input_attributes_size(self, brain_structure: dict) -> int:
                return 10

        entity = ConcreteLifeForm(
            health=80.0,
            stamina=50.0,
            age=25.0,
            action=3,
            x=10,
            y=20,
        )
        assert entity.health == 80.0
        assert entity.stamina == 50.0
        assert entity.age == 25.0
        assert entity.action == 3
        assert entity.position == (10, 20)
        assert entity.max_health == 160.0  # health * 2
        assert entity.max_stamina == 50.0

    def test_life_form_init_with_defaults(self):
        """Test LifeForm initialization with default values."""

        class ConcreteLifeForm(LifeForm):
            """Concrete implementation of LifeForm."""

            def update(self, delta_time: float = 1.0) -> None:
                pass

            def get_position(self) -> tuple[int, int]:
                return (0, 0)

            def get_energy(self) -> tuple[float, float]:
                return (0.0, 0.0)

            def die(self, reason: str) -> None:
                pass

            def _process_brain(self) -> int:
                return 0

            def _consume_energy(self, action: int) -> float:
                return 0.0

            def _reproduce(self, partner: LifeForm) -> LifeForm | None:
                return None

            def get_input_attributes(self) -> list[float]:
                return [0.0] * 10

            def get_input_attributes_size(self, brain_structure: dict) -> int:
                return 10

        entity = ConcreteLifeForm()
        assert entity.health == 100.0
        assert entity.stamina == 100.0
        assert entity.age == 0.0
        assert entity.action == 0
        assert entity.position == (0, 0)
        assert entity.type == "LifeForm"


class TestBrainCallableImplementation:
    """Tests for BrainCallable protocol implementation."""

    def test_mock_brain_implements_protocol(self, mock_brain):
        """Test that a mock brain implements the BrainCallable protocol."""
        # Check all required methods exist
        assert callable(mock_brain.forward)
        assert callable(mock_brain.decide_action)
        assert callable(mock_brain.store_brain)
        assert callable(mock_brain.load_brain)
        assert callable(mock_brain.mutate_brain_structure)
        assert callable(mock_brain.crossover_brain_structure)

    def test_mock_brain_forward_returns_tuple(self, mock_brain):
        """Test that forward method returns a tuple."""
        result = mock_brain.forward("test_input")
        assert isinstance(result, tuple)
        assert len(result) == 2

    def test_mock_brain_decide_action_returns_int(self, mock_brain):
        """Test that decide_action returns an integer."""
        result = mock_brain.decide_action([0.1, 0.2, 0.3])
        assert isinstance(result, int)

    def test_mock_brain_store_brain_returns_dict(self, mock_brain):
        """Test that store_brain returns a dictionary."""
        result = mock_brain.store_brain()
        assert isinstance(result, dict)

    def test_mock_brain_load_brain_accepts_dict(self, mock_brain):
        """Test that load_brain accepts a dictionary."""
        # Should not raise any exception
        mock_brain.load_brain({"key": "value"})

    def test_mock_brain_mutate_brain_structure_returns_dict(self, mock_brain):
        """Test that mutate_brain_structure returns a dictionary."""
        result = mock_brain.mutate_brain_structure({"input": 1})
        assert isinstance(result, dict)

    def test_mock_brain_crossover_brain_structure_returns_dict(self, mock_brain):
        """Test that crossover_brain_structure returns a dictionary."""
        result = mock_brain.crossover_brain_structure({"input1": 1}, {"input2": 2})
        assert isinstance(result, dict)


class TestLifeFormTypeAttribute:
    """Tests for the LifeForm type attribute."""

    def test_life_form_type_is_string(self):
        """Test that LifeForm type is a string."""
        # Note: Base LifeForm class is abstract, so we check the actual
        # implementation classes for type attributes
        assert isinstance(Emojai.TYPE, str)
        assert isinstance(Zombie.TYPE, str)

    def test_life_form_default_type(self):
        """Test the default LifeForm type value."""
        # Check that subclasses have TYPE attribute
        assert hasattr(Emojai, "TYPE")
        assert hasattr(Zombie, "TYPE")

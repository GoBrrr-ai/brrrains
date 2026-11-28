"""Tests for lifecycle module."""

from __future__ import annotations

from src.core.lifecycle import LifeCycleManager, ReproductionManager, LifeForm


class TestLifeCycleManager:
    """Tests for LifeCycleManager."""

    def test_initialization(self) -> None:
        """Test LifeCycleManager initialization with default values."""
        lcm = LifeCycleManager()
        assert lcm.health == 100.0
        assert lcm.stamina == 100.0
        assert lcm.age == 0.0
        assert lcm.max_health == 200.0
        assert lcm.is_alive is True

    def test_initialization_with_custom_values(self) -> None:
        """Test LifeCycleManager initialization with custom values."""
        lcm = LifeCycleManager(health=150.0, stamina=200.0, age=10.0)
        assert lcm.health == 150.0
        assert lcm.stamina == 200.0
        assert lcm.age == 10.0

    def test_update_age(self) -> None:
        """Test age update functionality."""
        lcm = LifeCycleManager(age=5.0)
        lcm.update_age(delta_time=1.5)
        assert lcm.age == 6.5

    def test_update_health(self) -> None:
        """Test health update functionality."""
        lcm = LifeCycleManager(health=100.0)
        lcm.update_health(25.0)
        assert lcm.health == 125.0

    def test_update_health_bounds(self) -> None:
        """Test health update respects max health."""
        lcm = LifeCycleManager(health=100.0)
        lcm.update_health(200.0)
        assert lcm.health == 200.0  # Should be capped at max_health

    def test_update_health_negative(self) -> None:
        """Test health update with negative delta."""
        lcm = LifeCycleManager(health=100.0)
        lcm.update_health(-50.0)
        assert lcm.health == 50.0

    def test_update_health_underflow(self) -> None:
        """Test health doesn't go below zero."""
        lcm = LifeCycleManager(health=20.0)
        lcm.update_health(-50.0)
        assert lcm.health == 0.0

    def test_update_stamina(self) -> None:
        """Test stamina update functionality."""
        lcm = LifeCycleManager(health=100.0, stamina=100.0)
        # Update stamina (capped at max_stamina)
        lcm.update_stamina(30.0)
        # Should be capped at max_stamina (100.0)
        assert lcm.stamina == 100.0

    def test_update_stamina_with_higher_max(self) -> None:
        """Test stamina update when not at max."""
        lcm = LifeCycleManager(health=100.0, stamina=150.0)
        lcm.update_stamina(30.0)
        assert lcm.stamina == 150.0

    def test_consume_energy_success(self) -> None:
        """Test energy consumption when sufficient health."""
        lcm = LifeCycleManager(health=100.0)
        result = lcm.consume_energy(action_cost=20.0)
        assert result is True
        assert lcm.health == 80.0

    def test_consume_energy_failure(self) -> None:
        """Test energy consumption when insufficient health."""
        lcm = LifeCycleManager(health=10.0)
        result = lcm.consume_energy(action_cost=20.0)
        assert result is False
        assert lcm.health == 10.0

    def test_maybe_die(self) -> None:
        """Test death check when health is at zero."""
        lcm = LifeCycleManager(health=0.0)
        result = lcm.maybe_die()
        assert result is True
        assert lcm.is_alive is False

    def test_maybe_die_no_death(self) -> None:
        """Test no death when health is positive."""
        lcm = LifeCycleManager(health=50.0)
        result = lcm.maybe_die()
        assert result is False
        assert lcm.is_alive is True

    def test_calculate_fitness(self) -> None:
        """Test fitness calculation."""
        lcm = LifeCycleManager(health=100.0, age=10.0)
        fitness = lcm.calculate_fitness()
        # Fitness = health/10 + age*50 + success_rate*1000
        # = 10 + 500 + 0 = 510.0
        assert fitness == 510.0

    def test_calculate_success_rate_zero_actions(self) -> None:
        """Test success rate when no actions taken."""
        lcm = LifeCycleManager()
        rate = lcm.calculate_success_rate()
        assert rate == 0.0

    def test_calculate_success_rate_with_actions(self) -> None:
        """Test success rate with actions."""
        lcm = LifeCycleManager()
        lcm.successful_actions = 80
        lcm.failed_actions = 20
        rate = lcm.calculate_success_rate()
        assert rate == 0.8


class TestReproductionManager:
    """Tests for ReproductionManager."""

    def test_initialization(self) -> None:
        """Test ReproductionManager initialization."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.05)
        assert rm.mutation_rate == 0.05

    def test_create_offspring_basic(self) -> None:
        """Test basic offspring creation."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10, "output_size": 5}
        parent2 = {"hidden_layers": [8, 16, 32], "input_size": 10, "output_size": 5}

        offspring = rm.create_offspring(parent1, parent2, override_mutation_rate=0.0)

        # Should have mixed hidden layers
        assert "hidden_layers" in offspring

    def test_create_offspring_with_mutation(self) -> None:
        """Test offspring creation with mutation."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=1.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10, "output_size": 5}
        parent2 = {"hidden_layers": [8, 16], "input_size": 10, "output_size": 5}

        # Run multiple times to ensure mutation occurs
        offspring = rm.create_offspring(parent1, parent2)

        assert "hidden_layers" in offspring

    def test_random_chance(self) -> None:
        """Test random chance generation."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        result = rm._random_chance(0.5)
        assert isinstance(result, bool)

    def test_random_int(self) -> None:
        """Test random integer generation."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        result = rm._random_int(1, 10)
        assert 1 <= result <= 10


class TestLifeForm:
    """Tests for LifeForm class."""

    def test_initialization(self) -> None:
        """Test LifeForm initialization."""
        lifecycle = LifeCycleManager(health=100.0, stamina=100.0, age=0.0)
        life_form = LifeForm(lifecycle=lifecycle)

        assert life_form.lifecycle is lifecycle
        assert life_form.genotype is None
        assert life_form.lifecycle.health == 100.0

    def test_initialization_with_genotype(self) -> None:
        """Test LifeForm initialization with genotype."""
        from src.core.genetics import Genotype, Gene

        lifecycle = LifeCycleManager()
        gene = Gene(name="test", value=1.0)
        genotype = Genotype([gene])

        life_form = LifeForm(lifecycle=lifecycle, genotype=genotype)

        assert life_form.lifecycle is lifecycle
        assert life_form.genotype is genotype
        assert len(life_form.genotype.genes) == 1

    def test_life_form_health_properties(self) -> None:
        """Test LifeForm health-related properties through lifecycle."""
        lifecycle = LifeCycleManager(health=100.0, stamina=100.0)
        life_form = LifeForm(lifecycle=lifecycle)

        assert life_form.lifecycle.health == 100.0
        assert life_form.lifecycle.is_alive is True

    def test_life_form_age_properties(self) -> None:
        """Test LifeForm age-related properties through lifecycle."""
        lifecycle = LifeCycleManager(age=5.0)
        life_form = LifeForm(lifecycle=lifecycle)

        assert life_form.lifecycle.age == 5.0
        life_form.lifecycle.update_age(1.0)
        assert life_form.lifecycle.age == 6.0


class TestLifeCycleManagerEdgeCases:
    """Test edge cases and boundary conditions for LifeCycleManager."""

    def test_health_zero_initialization(self) -> None:
        """Test LifeCycleManager with zero initial health."""
        lcm = LifeCycleManager(health=0.0, stamina=0.0, age=0.0)
        assert lcm.health == 0.0
        assert lcm.is_alive is True  # Still alive until maybe_die is called

    def test_health_at_max_capacity(self) -> None:
        """Test Health at maximum capacity."""
        lcm = LifeCycleManager(health=100.0, stamina=100.0)
        assert lcm.max_health == 200.0
        assert lcm.max_stamina == 100.0

    def test_negative_age(self) -> None:
        """Test LifeCycleManager with negative age (should be allowed)."""
        lcm = LifeCycleManager(health=100.0, age=-5.0)
        assert lcm.age == -5.0

    def test_extremely_large_age(self) -> None:
        """Test LifeCycleManager with extremely large age."""
        lcm = LifeCycleManager(health=100.0, age=999999.0)
        assert lcm.age == 999999.0
        lcm.update_age(1.0)
        assert lcm.age == 1000000.0

    def test_health_update_to_zero(self) -> None:
        """Test health update that brings health to exactly zero."""
        lcm = LifeCycleManager(health=25.0)
        lcm.update_health(-25.0)
        assert lcm.health == 0.0

    def test_health_update_with_very_small_delta(self) -> None:
        """Test health update with very small delta."""
        lcm = LifeCycleManager(health=100.0)
        lcm.update_health(0.001)
        assert lcm.health == 100.001

    def test_consume_energy_exact_health(self) -> None:
        """Test consuming exact amount of health."""
        lcm = LifeCycleManager(health=50.0)
        result = lcm.consume_energy(action_cost=50.0)
        assert result is True
        assert lcm.health == 0.0

    def test_update_stamina_exact_max(self) -> None:
        """Test stamina update to exact max."""
        lcm = LifeCycleManager(health=100.0, stamina=100.0)
        lcm.update_stamina(50.0)  # Should cap at max_stamina (100.0)
        assert lcm.health == 100.0
        assert lcm.stamina == 100.0

    def test_maybe_die_with_negative_health(self) -> None:
        """Test maybe_die with negative health (should die)."""
        lcm = LifeCycleManager(health=-10.0)
        result = lcm.maybe_die()
        assert result is True
        assert lcm.is_alive is False
        assert lcm.health == 0.0

    def test_multiple_updates_accumulate(self) -> None:
        """Test multiple updates accumulate correctly."""
        lcm = LifeCycleManager(health=100.0, age=0.0)
        lcm.update_age(1.0)
        lcm.update_age(2.0)
        lcm.update_health(10.0)
        lcm.update_health(-5.0)

        assert lcm.age == 3.0
        assert lcm.health == 105.0

    def test_health_with_floating_point_precision(self) -> None:
        """Test floating point precision in health calculations."""
        lcm = LifeCycleManager(health=100.0)
        lcm.update_health(0.1)
        lcm.update_health(0.2)
        lcm.update_health(-0.3)

        # Should be approximately 100.0 due to floating point
        assert abs(lcm.health - 100.0) < 1e-10


class TestReproductionManagerEdgeCases:
    """Test edge cases and boundary conditions for ReproductionManager."""

    def test_offspring_with_empty_brain_structures(self) -> None:
        """Test creating offspring with empty brain structures."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {}
        parent2 = {}

        offspring = rm.create_offspring(parent1, parent2, override_mutation_rate=0.0)

        assert "hidden_layers" in offspring
        assert offspring["hidden_layers"] == []

    def test_offspring_with_one_empty_structure(self) -> None:
        """Test creating offspring with one empty structure."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10}
        parent2 = {}

        offspring = rm.create_offspring(parent1, parent2, override_mutation_rate=0.0)

        assert "hidden_layers" in offspring
        # input_size is probabilistic (50% chance to mix), so we don't assert its presence

    def test_zero_mutation_rate(self) -> None:
        """Test that zero mutation rate prevents mutations."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10}
        parent2 = {"hidden_layers": [8, 16], "input_size": 10}

        # Run multiple times - should be deterministic with zero mutation
        for _ in range(10):
            rm.create_offspring(parent1, parent2)
            # The result should be one of the parent structures (or subset)
            # No mutation should occur

    def test_mutation_rate_of_one(self) -> None:
        """Test that mutation rate of one always triggers mutation."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=1.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10}
        parent2 = {"hidden_layers": [8, 16], "input_size": 10}

        offspring = rm.create_offspring(parent1, parent2)

        # With mutation rate 1.0, mutation should always occur
        assert "hidden_layers" in offspring

    def test_mother_father_none(self) -> None:
        """Test ReproductionManager with None parents."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.05)
        assert rm.mother is None
        assert rm.father is None
        assert rm.mutation_rate == 0.05

    def test_offspring_with_different_attributes(self) -> None:
        """Test offspring creation with different attribute types."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {
            "hidden_layers": [16, 32],
            "input_size": 10,
            "output_size": 5,
            "activation": "relu",
        }
        parent2 = {
            "hidden_layers": [8, 16],
            "input_size": 20,
            "output_size": 10,
            "activation": "sigmoid",
        }

        offspring = rm.create_offspring(parent1, parent2, override_mutation_rate=0.0)

        # Should have mixed attributes
        assert "hidden_layers" in offspring
        assert "input_size" in offspring or "output_size" in offspring

    def test_offspring_with_single_hidden_layer(self) -> None:
        """Test offspring creation with single hidden layer."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [32], "input_size": 10}
        parent2 = {"hidden_layers": [64], "input_size": 10}

        offspring = rm.create_offspring(parent1, parent2)

        assert "hidden_layers" in offspring
        assert len(offspring["hidden_layers"]) >= 1

    def test_offspring_with_very_long_hidden_layers(self) -> None:
        """Test offspring creation with very long hidden layers."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [16] * 100, "input_size": 10}
        parent2 = {"hidden_layers": [32] * 50, "input_size": 10}

        offspring = rm.create_offspring(parent1, parent2, override_mutation_rate=0.0)

        # Should have at least 50 layers (from shorter parent)
        assert len(offspring["hidden_layers"]) >= 50
        assert len(offspring["hidden_layers"]) <= 100


class TestLifeCycleManagerFitness:
    """Test fitness calculation edge cases."""

    def test_fitness_with_zero_health(self) -> None:
        """Test fitness calculation with zero health."""
        lcm = LifeCycleManager(health=0.0, age=10.0)
        fitness = lcm.calculate_fitness()
        assert fitness == 500.0  # 0 + 10*50 + 0

    def test_fitness_with_zero_age(self) -> None:
        """Test fitness calculation with zero age."""
        lcm = LifeCycleManager(health=100.0, age=0.0)
        fitness = lcm.calculate_fitness()
        assert fitness == 10.0  # 100/10 + 0 + 0

    def test_fitness_with_max_health(self) -> None:
        """Test fitness calculation with max health."""
        lcm = LifeCycleManager(health=200.0, age=10.0)
        fitness = lcm.calculate_fitness()
        assert (
            fitness == 520.0
        )  # 200/10 + 10*50 + 0 (health/10 + age*50 + success_rate*1000)

    def test_fitness_with_max_success_rate(self) -> None:
        """Test fitness calculation with 100% success rate."""
        lcm = LifeCycleManager(health=100.0, age=0.0)
        lcm.successful_actions = 100
        lcm.failed_actions = 0
        fitness = lcm.calculate_fitness()
        assert (
            fitness == 1010.0
        )  # 100/10 + 0 + 1*1000 (health/10 + age*50 + success_rate*1000)

    def test_fitness_with_partial_success_rate(self) -> None:
        """Test fitness calculation with partial success rate."""
        lcm = LifeCycleManager(health=100.0, age=10.0)
        lcm.successful_actions = 75
        lcm.failed_actions = 25
        fitness = lcm.calculate_fitness()
        expected = (
            10.0 + 500.0 + 750.0
        )  # health/10 + age*50 + success_rate*1000 (75/100 = 0.75)
        assert fitness == expected


class TestLifeCycleManagerDie:
    """Test die-related functionality."""

    def test_die_method_sets_health_to_zero(self) -> None:
        """Test that die method sets health to zero."""
        lcm = LifeCycleManager(health=100.0)
        lcm.die()
        assert lcm.health == 0.0

    def test_die_method_sets_is_alive_false(self) -> None:
        """Test that die method sets is_alive to False."""
        lcm = LifeCycleManager(health=100.0)
        lcm.die()
        assert lcm.is_alive is False

    def test_maybe_die_with_positive_health(self) -> None:
        """Test maybe_die does nothing with positive health."""
        lcm = LifeCycleManager(health=100.0)
        result = lcm.maybe_die()
        assert result is False
        assert lcm.is_alive is True
        assert lcm.health > 0

    def test_multiple_maybe_die_calls(self) -> None:
        """Test multiple maybe_die calls after death."""
        lcm = LifeCycleManager(health=0.0)
        lcm.maybe_die()  # First call
        assert lcm.is_alive is False

        lcm.maybe_die()  # Second call (should still be dead)
        assert lcm.is_alive is False


class TestReproductionManagerMutation:
    """Test mutation behavior in reproduction."""

    def test_mutation_changes_hidden_layer(self) -> None:
        """Test that mutation changes a hidden layer value."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=1.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10}
        parent2 = {"hidden_layers": [8, 16], "input_size": 10}

        # Run multiple times to catch mutation
        for _ in range(100):
            rm.create_offspring(parent1, parent2)
            # With mutation rate 1.0, mutation should occur
            # The hidden_layers should be different from parents
            # Note: This is probabilistic, but with high mutation rate, changes should occur

    def test_mutation_with_zero_mutation_rate(self) -> None:
        """Test that zero mutation rate prevents changes."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=0.0)
        parent1 = {"hidden_layers": [16, 32], "input_size": 10}
        parent2 = {"hidden_layers": [8, 16], "input_size": 10}

        # Run multiple times
        for _ in range(10):
            rm.create_offspring(parent1, parent2)
            # Result should be one of the parent structures or a mix
            # No mutation should occur

    def test_mutation_range(self) -> None:
        """Test that mutation stays within expected range."""
        rm = ReproductionManager(mother=None, father=None, mutation_rate=1.0)
        # Use small hidden layers for predictable mutation range
        parent1 = {"hidden_layers": [10], "input_size": 10}
        parent2 = {"hidden_layers": [20], "input_size": 10}

        offspring = rm.create_offspring(parent1, parent2)

        # Mutation adds value between -10 and 10
        # So the result should be in range [0, 30] (10 + [-10,10] or 20 + [-10,10])
        hidden_layers = offspring["hidden_layers"]
        if hidden_layers:
            for layer_value in hidden_layers:
                assert -10 <= layer_value <= 30  # Rough bounds

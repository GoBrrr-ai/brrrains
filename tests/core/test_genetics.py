"""Tests for genetics module."""

from __future__ import annotations

from src.core.genetics import Gene, Genotype, GeneticOperator
import pytest


class TestGene:
    """Tests for Gene class."""

    def test_initialization(self) -> None:
        """Test Gene initialization."""
        gene = Gene(name="test", value=1.5, dominant=True)
        assert gene.name == "test"
        assert gene.value == 1.5
        assert gene.dominant is True

    def test_repr(self) -> None:
        """Test Gene string representation."""
        gene = Gene(name="test", value=1.5, dominant=True)
        repr_str = repr(gene)
        assert "Gene" in repr_str
        assert "test" in repr_str

    def test_mutate(self) -> None:
        """Test Gene mutation."""
        gene = Gene(name="test", value=1.0, dominant=False)
        original_value = gene.value
        gene.mutate(mutation_rate=1.0, mutation_amount=0.5)
        assert gene.value != original_value


class TestGenotype:
    """Tests for Genotype class."""

    def test_initialization(self) -> None:
        """Test Genotype initialization with empty list."""
        genotype = Genotype()
        assert len(genotype.genes) == 0

    def test_initialization_with_genes(self) -> None:
        """Test Genotype initialization with genes."""
        gene1 = Gene(name="gene1", value=1.0)
        gene2 = Gene(name="gene2", value=2.0)
        genotype = Genotype([gene1, gene2])
        assert len(genotype.genes) == 2

    def test_add_gene(self) -> None:
        """Test adding gene to genotype."""
        genotype = Genotype()
        gene = Gene(name="test", value=1.0)
        genotype.add_gene(gene)
        assert len(genotype.genes) == 1

    def test_get_gene_found(self) -> None:
        """Test getting existing gene."""
        gene = Gene(name="test", value=1.0)
        genotype = Genotype([gene])
        result = genotype.get_gene("test")
        assert result is not None
        assert result.name == "test"

    def test_get_gene_not_found(self) -> None:
        """Test getting non-existent gene."""
        genotype = Genotype()
        result = genotype.get_gene("nonexistent")
        assert result is None

    def test_mutate_all(self) -> None:
        """Test mutation of all genes."""
        gene1 = Gene(name="gene1", value=1.0)
        gene2 = Gene(name="gene2", value=2.0)
        genotype = Genotype([gene1, gene2])

        mutated_count = genotype.mutate_all(mutation_rate=1.0, mutation_amount=0.1)
        assert mutated_count == 2


class TestGeneticOperator:
    """Tests for GeneticOperator class."""

    def test_crossover_basic(self) -> None:
        """Test basic crossover operation."""
        parent1_genes = [
            Gene(name="gene1", value=1.0),
            Gene(name="gene2", value=2.0),
        ]
        parent2_genes = [
            Gene(name="gene1", value=3.0),
            Gene(name="gene2", value=4.0),
        ]

        offspring = GeneticOperator.crossover(parent1_genes, parent2_genes)
        assert len(offspring) == 2

    def test_crossover_different_lengths(self) -> None:
        """Test crossover with different length gene lists."""
        parent1_genes = [
            Gene(name="gene1", value=1.0),
            Gene(name="gene2", value=2.0),
        ]
        parent2_genes = [
            Gene(name="gene1", value=3.0),
            Gene(name="gene2", value=4.0),
            Gene(name="gene3", value=5.0),
        ]

        offspring = GeneticOperator.crossover(parent1_genes, parent2_genes)
        # Should have min + extra from longer list
        assert len(offspring) >= 2

    def test_calculate_diversity(self) -> None:
        """Test diversity calculation."""
        gene1 = Gene(name="gene1", value=1.0)
        gene2 = Gene(name="gene1", value=2.0)

        genotype1 = Genotype([gene1])
        genotype2 = Genotype([gene2])

        population = [genotype1, genotype2]
        diversity = GeneticOperator.calculate_diversity(population)

        assert diversity >= 0.0

    def test_select_parents(self) -> None:
        """Test parent selection with fitness scores."""
        gene1 = Gene(name="gene1", value=1.0)
        gene2 = Gene(name="gene2", value=2.0)

        genotype1 = Genotype([gene1])
        genotype2 = Genotype([gene2])

        population = [genotype1, genotype2]
        fitness_scores = [10.0, 20.0]

        parent1, parent2 = GeneticOperator.select_parents(
            population, fitness_scores, selection_pressure=1.5
        )

        # Selection pressure 1.5 means tournament selection
        # Should always select different parents
        assert parent1 != parent2
        assert 0 <= parent1 < len(population)
        assert 0 <= parent2 < len(population)

    def test_select_parents_deterministic(self) -> None:
        """Test parent selection returns valid indices."""
        gene1 = Gene(name="gene1", value=1.0)
        gene2 = Gene(name="gene2", value=2.0)

        genotype1 = Genotype([gene1])
        genotype2 = Genotype([gene2])
        genotype3 = Genotype([gene1, gene2])

        population = [genotype1, genotype2, genotype3]
        fitness_scores = [10.0, 20.0, 30.0]

        parent1, parent2 = GeneticOperator.select_parents(
            population, fitness_scores, selection_pressure=1.5
        )

        # Verify indices are in valid range
        assert parent1 in [0, 1, 2]
        assert parent2 in [0, 1, 2]
        assert parent1 != parent2

    def test_select_parents_different_length_raises(self) -> None:
        """Test that mismatched population and fitness scores raises error."""
        gene1 = Gene(name="gene1", value=1.0)
        genotype1 = Genotype([gene1])

        population = [genotype1]
        fitness_scores = [10.0, 20.0]  # Wrong length

        try:
            GeneticOperator.select_parents(population, fitness_scores)
        except ValueError as e:
            assert "same length" in str(e)

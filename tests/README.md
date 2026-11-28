# Emojai Game Test Suite

This directory contains all automated tests for the Emojai Game project.

## Test Structure

    tests/
    +--- __init__.py          # Package initialization
    +--- conftest.py          # Pytest configuration and fixtures
    +--- test_core/           # Core module tests
    +--- test_entities/       # Entity class tests
    +--- test_simulation/     # Simulation logic tests
    +--- test_brain/          # Brain module tests
    +--- test_actions/        # Action module tests

## Running Tests

### Run all tests
```bash
pytest
```

### Run tests with coverage
```bash
pytest --cov=src --cov-report=html
```

### Run specific test file
```bash
pytest tests/test_core/test_game.py
```

### Run tests with verbose output
```bash
pytest -v
```

### Run tests matching a pattern
```bash
pytest -k "test_name"
```

## Writing Tests

### Test Naming Convention
- Test functions: `test_<description>()`
- Test classes: `Test<Description>`

### Importing Fixtures
Use the fixtures defined in `conftest.py`:
```python
def test_example(sample_life_form):
    # Use sample_life_form fixture
    pass
```

### Test Categories
- **Unit tests**: Test individual components in isolation
- **Integration tests**: Test component interactions
- **Mock tests**: Test behavior with mocked dependencies

## Fixtures

Common fixtures available in `conftest.py`:

- `sample_life_form`: Minimal life form configuration
- `sample_brain`: Minimal brain configuration
- `sample_config`: Minimal src configuration
- `temp_directory`: Temporary directory for tests
- `temp_file`: Temporary file for tests
- `mock_pygame`: Pygame module mocker

## Code Quality

### Linting
```bash
flake8 src/
```

### Type Checking
```bash
mypy src/
```

### Format
```bash
black src/
```

## Continuous Integration

Tests are run automatically on CI/CD for all pull requests and merges.

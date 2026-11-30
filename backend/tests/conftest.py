"""Run all tests against a throwaway in-memory database (set before the app is imported)."""
import os

os.environ["DATABASE_URL"] = "sqlite://"

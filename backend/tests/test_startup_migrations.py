import asyncio
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from app import main as main_module
from app.db import migrations


class StartupMigrationTests(unittest.TestCase):
    def test_run_migrations_upgrades_fresh_database_to_head(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "startup.db"
            fake_settings = SimpleNamespace(DATABASE_URL=f"sqlite:///{db_path.as_posix()}")
            with mock.patch.object(migrations, "settings", fake_settings):
                migrations.run_migrations()

            connection = sqlite3.connect(db_path)
            try:
                columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
                revision = connection.execute("SELECT version_num FROM alembic_version").fetchone()
            finally:
                connection.close()

            self.assertIn("email_verified_at", columns)
            self.assertIn("password_reset_token_hash", columns)
            self.assertEqual(revision[0], "f4a9c2d7e1b3")

    def test_production_lifespan_runs_migrations(self) -> None:
        fake_settings = SimpleNamespace(is_production=True, RUN_MIGRATIONS_ON_STARTUP=True)
        with mock.patch.object(main_module, "settings", fake_settings), mock.patch.object(
            main_module, "run_migrations"
        ) as run:
            async def exercise() -> None:
                async with main_module.lifespan(main_module.app):
                    pass

            asyncio.run(exercise())
        run.assert_called_once_with()

    def test_non_production_lifespan_skips_migrations(self) -> None:
        fake_settings = SimpleNamespace(is_production=False, RUN_MIGRATIONS_ON_STARTUP=True)
        with mock.patch.object(main_module, "settings", fake_settings), mock.patch.object(
            main_module, "run_migrations"
        ) as run:
            async def exercise() -> None:
                async with main_module.lifespan(main_module.app):
                    pass

            asyncio.run(exercise())
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()

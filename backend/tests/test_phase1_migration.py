import importlib.util
import json
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine, text
from sqlalchemy.pool import StaticPool


MIGRATION_PATH = (
    Path(__file__).resolve().parents[1]
    / "alembic"
    / "versions"
    / "d17e6b8a4c92_normalize_delivery_configuration_json.py"
)
SPEC = importlib.util.spec_from_file_location("phase1_json_normalization_migration", MIGRATION_PATH)
MIGRATION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MIGRATION)

ORDER_MIGRATION_PATH = (
    Path(__file__).resolve().parents[1]
    / "alembic"
    / "versions"
    / "a42c8f71d3e6_normalize_order_package_sizes.py"
)
ORDER_SPEC = importlib.util.spec_from_file_location("phase1_order_json_normalization_migration", ORDER_MIGRATION_PATH)
ORDER_MIGRATION = importlib.util.module_from_spec(ORDER_SPEC)
ORDER_SPEC.loader.exec_module(ORDER_MIGRATION)


class MigrationJsonNormalizationTests(unittest.TestCase):
    def test_fresh_and_double_encoded_configuration_is_normalized_idempotently(self) -> None:
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        try:
            with engine.connect() as connection:
                connection.execute(text(
                    "CREATE TABLE delivery_mode_configs ("
                    "id CHAR(32) PRIMARY KEY, allowed_package_sizes JSON NOT NULL)"
                ))
                connection.execute(text(
                    "CREATE TABLE dispatch_policies ("
                    "id CHAR(32) PRIMARY KEY, ranking_weights JSON NOT NULL, "
                    "priority_rules JSON NOT NULL)"
                ))
                fresh_mode_id = uuid.uuid4()
                encoded_mode_id = uuid.uuid4()
                fresh_policy_id = uuid.uuid4()
                encoded_policy_id = uuid.uuid4()
                package_sizes = ["small", "medium"]
                ranking_weights = {
                    "proximity": 0.4,
                    "same_building": 0.25,
                    "response_rate": 0.15,
                    "acceptance_rate": 0.1,
                    "location_freshness": 0.1,
                }
                priority_rules = {
                    "STANDARD": {
                        "fee_multiplier": 1.0,
                        "eta_extra_minutes": 0,
                        "dispatch_timeout_multiplier": 1.0,
                    }
                }
                connection.execute(
                    text("INSERT INTO delivery_mode_configs (id, allowed_package_sizes) VALUES (:id, :value)"),
                    [
                        {"id": fresh_mode_id.hex, "value": json.dumps(package_sizes)},
                        {"id": encoded_mode_id.hex, "value": json.dumps(json.dumps(package_sizes))},
                    ],
                )
                connection.execute(
                    text(
                        "INSERT INTO dispatch_policies (id, ranking_weights, priority_rules) "
                        "VALUES (:id, :weights, :rules)"
                    ),
                    [
                        {
                            "id": fresh_policy_id.hex,
                            "weights": json.dumps(ranking_weights),
                            "rules": json.dumps(priority_rules),
                        },
                        {
                            "id": encoded_policy_id.hex,
                            "weights": json.dumps(json.dumps(ranking_weights)),
                            "rules": json.dumps(json.dumps(priority_rules)),
                        },
                    ],
                )

                with patch.object(MIGRATION.op, "get_bind", return_value=connection):
                    MIGRATION.upgrade()
                    first_pass = self._raw_configuration(connection)
                    MIGRATION.upgrade()
                    second_pass = self._raw_configuration(connection)

                self.assertEqual(first_pass, second_pass, "Normalization must be idempotent")
                mode_rows = {row["id"]: row for row in first_pass["modes"]}
                policy_rows = {row["id"]: row for row in first_pass["policies"]}
                for row in mode_rows.values():
                    self.assertIsInstance(json.loads(row["allowed_package_sizes"]), list)
                    self.assertEqual(json.loads(row["allowed_package_sizes"]), package_sizes)
                for row in policy_rows.values():
                    self.assertIsInstance(json.loads(row["ranking_weights"]), dict)
                    self.assertIsInstance(json.loads(row["priority_rules"]), dict)
                    self.assertEqual(json.loads(row["ranking_weights"]), ranking_weights)
                    self.assertEqual(json.loads(row["priority_rules"]), priority_rules)
        finally:
            engine.dispose()

    def test_legacy_order_package_sizes_are_normalized_idempotently(self) -> None:
        engine = create_engine("sqlite://")
        try:
            with engine.connect() as connection:
                connection.execute(text(
                    "CREATE TABLE orders (id CHAR(32) PRIMARY KEY, package_sizes JSON NOT NULL)"
                ))
                fresh_id = uuid.uuid4()
                default_id = uuid.uuid4()
                encoded_id = uuid.uuid4()
                connection.execute(
                    text("INSERT INTO orders (id, package_sizes) VALUES (:id, :value)"),
                    [
                        {"id": fresh_id.hex, "value": json.dumps(["medium"])},
                        {"id": default_id.hex, "value": "'[]'"},
                        {"id": encoded_id.hex, "value": json.dumps(json.dumps(["small"]))},
                    ],
                )

                with patch.object(ORDER_MIGRATION.op, "get_bind", return_value=connection):
                    ORDER_MIGRATION.upgrade()
                    first_pass = self._raw_order_package_sizes(connection)
                    ORDER_MIGRATION.upgrade()
                    second_pass = self._raw_order_package_sizes(connection)

                self.assertEqual(first_pass, second_pass, "Normalization must be idempotent")
                values = {row["id"]: json.loads(row["package_sizes"]) for row in first_pass}
                self.assertEqual(values[fresh_id.hex], ["medium"])
                self.assertEqual(values[default_id.hex], [])
                self.assertEqual(values[encoded_id.hex], ["small"])
        finally:
            engine.dispose()

    @staticmethod
    def _raw_order_package_sizes(connection) -> list[dict]:
        return [dict(row) for row in connection.execute(text(
            "SELECT id, package_sizes FROM orders ORDER BY id"
        )).mappings()]

    @staticmethod
    def _raw_configuration(connection) -> dict[str, list]:
        return {
            "modes": [dict(row) for row in connection.execute(text(
                "SELECT id, allowed_package_sizes FROM delivery_mode_configs ORDER BY id"
            )).mappings()],
            "policies": [dict(row) for row in connection.execute(text(
                "SELECT id, ranking_weights, priority_rules FROM dispatch_policies ORDER BY id"
            )).mappings()],
        }


if __name__ == "__main__":
    unittest.main()

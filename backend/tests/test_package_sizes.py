import pytest

from app.core.package_sizes import PACKAGE_SIZES, UNSPECIFIED, normalize_package_size
from app.models.delivery import DeliveryModeConfig
from app.models.enums import DeliveryMode
from app.services.delivery_eligibility_service import PackageLoad, mode_limit_reasons


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("small", "small"),
        ("Small", "small"),
        ("small package", "small"),
        ("SMALL PACKAGE", "small"),
        ("mini box", "small"),
        ("medium", "medium"),
        ("med-sized parcel", "medium"),
        ("Large box", "large"),
        ("big item", "large"),
        ("extra large", "extra_large"),
        ("Extra-Large", "extra_large"),
        ("xlarge", "extra_large"),
        ("XL", "extra_large"),
        ("extra small", "small"),
        ("", UNSPECIFIED),
        ("   ", UNSPECIFIED),
        (None, UNSPECIFIED),
        ("whatever", UNSPECIFIED),
        ("123", UNSPECIFIED),
    ],
)
def test_normalize_package_size(raw, expected):
    assert normalize_package_size(raw) == expected
    if expected != UNSPECIFIED:
        assert expected in PACKAGE_SIZES


def walk_config() -> DeliveryModeConfig:
    return DeliveryModeConfig(
        mode=DeliveryMode.WALK,
        label="Roadman Walk",
        max_distance_km=5,
        max_weight_kg=10,
        max_item_count=5,
        max_order_value_pesewas=50_000,
        allowed_package_sizes=["small", "medium"],
    )


def test_free_text_small_package_is_walk_eligible():
    load = PackageLoad(
        item_count=1,
        weight_kg=1.0,
        package_sizes=(normalize_package_size("small package"),),
        is_fragile=False,
        has_unknown_attributes=False,
    )
    reasons = mode_limit_reasons(
        mode_config=walk_config(),
        distance_km=1.2,
        subtotal_pesewas=3_000,
        load=load,
    )
    assert reasons == []


def test_unspecified_package_size_does_not_block_walk():
    load = PackageLoad(
        item_count=1,
        weight_kg=None,
        package_sizes=(normalize_package_size(None),),
        is_fragile=False,
        has_unknown_attributes=True,
    )
    reasons = mode_limit_reasons(
        mode_config=walk_config(),
        distance_km=1.2,
        subtotal_pesewas=3_000,
        load=load,
    )
    assert not any("package size" in reason.lower() for reason in reasons)


def test_extra_large_still_blocked_for_walk():
    load = PackageLoad(
        item_count=1,
        weight_kg=2.0,
        package_sizes=(normalize_package_size("Extra Large"),),
        is_fragile=False,
        has_unknown_attributes=False,
    )
    reasons = mode_limit_reasons(
        mode_config=walk_config(),
        distance_km=1.2,
        subtotal_pesewas=3_000,
        load=load,
    )
    assert any("Unsupported package size" in reason for reason in reasons)

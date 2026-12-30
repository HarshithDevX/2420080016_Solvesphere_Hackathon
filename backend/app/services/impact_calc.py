"""Impact modeling helpers using documented DEMO emission avoidance factors."""

from typing import Any

DEMO_EMISSION_FACTORS: dict[str, float] = {
    "food_scraps": 1.9,  # kg CO2e avoided per kg diverted (methane avoidance demo estimate)
    "packaging": 1.2,    # kg CO2e avoided per kg diverted (cardboard/box reuse demo estimate)
    "sawdust": 0.8,      # kg CO2e avoided per kg diverted (biomass reuse demo estimate)
}


def calculate_co2e_avoided(material_type: str, quantity_kg: float) -> float:
    """Calculate estimated kg CO2e avoided from diverting a material batch from landfill."""
    if quantity_kg < 0:
        raise ValueError("quantity_kg must be non-negative.")

    normalized = material_type.strip().lower()
    if normalized not in DEMO_EMISSION_FACTORS:
        supported = ", ".join(sorted(DEMO_EMISSION_FACTORS))
        raise ValueError(
            f"Unsupported material_type {material_type!r}; expected one of: {supported}."
        )

    return round(float(quantity_kg) * DEMO_EMISSION_FACTORS[normalized], 2)


def get_emission_assumptions() -> dict[str, Any]:
    """Return documented DEMO emission factors and hackathon modeling disclaimers."""
    return {
        "is_demo_estimate": True,
        "methodology_note": (
            "Demo estimates using placeholder emission factors for hackathon modeling; "
            "not verified lifecycle audits."
        ),
        "unit": "kg CO2e avoided per kg diverted from landfill",
        "factors": dict(DEMO_EMISSION_FACTORS),
        "sources_summary": {
            "food_scraps": "1.9 kg CO2e avoided per kg diverted (methane avoidance demo estimate).",
            "packaging": "1.2 kg CO2e avoided per kg diverted (cardboard/box reuse demo estimate).",
            "sawdust": "0.8 kg CO2e avoided per kg diverted (biomass reuse demo estimate).",
        },
    }

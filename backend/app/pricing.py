"""Transparent, configurable pricing engine for CHAKRA round-trip freight."""
from typing import Dict, List
from .models import PricingConfig


PRICING_DISCLAIMER = (
    "Simulated freight estimate derived from configured distance, capacity and pooling parameters — "
    "not a live commercial carrier quote."
)


def calculate_traditional_farmer_cost(distance_km: float, cfg: PricingConfig) -> float:
    """Estimated cost when a farmer hires an individual vehicle without load pooling."""
    return float(round(cfg.traditional_base_fee + distance_km * cfg.traditional_per_km_rate))


def calculate_traditional_business_cost(distance_km: float, quantity_kg: float, cfg: PricingConfig) -> float:
    """Estimated standalone cost for a rural business arranging an independent inbound trip."""
    return float(round((cfg.traditional_base_fee + distance_km * cfg.traditional_per_km_rate * 1.15) + quantity_kg * 0.15))


def calculate_outbound_pricing(
    outbound_km: float,
    vehicle_rate_per_km: float,
    shipments: List[dict],
    cfg: PricingConfig,
) -> dict:
    """
    Calculate total outbound trip charge and proportional weight allocation per farmer:
      Farmer cost = Total outbound trip charge * (Farmer cargo / Total pooled cargo)
    """
    total_kg = sum(s["quantity_kg"] for s in shipments)
    if total_kg <= 0:
        return {
            "base_dispatch_fee": 0.0,
            "distance_charge": 0.0,
            "subtotal": 0.0,
            "platform_fee": 0.0,
            "total_outbound_charge": 0.0,
            "allocations": [],
            "formula": "",
            "disclaimer": PRICING_DISCLAIMER,
        }

    rate = vehicle_rate_per_km or cfg.default_per_km_rate
    distance_charge = round(outbound_km * rate, 2)
    subtotal = round(cfg.base_dispatch_fee + distance_charge, 2)
    platform_fee = float(round(subtotal * cfg.platform_fee_pct))
    total_charge = float(round(subtotal + platform_fee))

    allocations = []
    running_sum = 0.0
    for idx, item in enumerate(shipments):
        weight = item["quantity_kg"]
        share_ratio = weight / total_kg
        share_pct = round(share_ratio * 100.0, 1)
        if idx < len(shipments) - 1:
            farmer_cost = float(round(total_charge * share_ratio))
            running_sum += farmer_cost
        else:
            # Exact reconciliation so individual shares sum cleanly to total_charge
            farmer_cost = float(round(total_charge - running_sum))

        trad_cost = calculate_traditional_farmer_cost(item["direct_km"], cfg)
        savings = float(round(trad_cost - farmer_cost))
        allocations.append({
            "shipment_id": item["id"],
            "share_pct": share_pct,
            "chakra_cost": farmer_cost,
            "traditional_cost": trad_cost,
            "savings_amount": savings,
            "explanation": (
                f"{weight:g} kg / {total_kg:g} kg ({share_pct:.1f}%) of ₹{total_charge:,.0f} "
                f"pooled route charge = ₹{farmer_cost:,.0f} (vs ₹{trad_cost:,.0f} solo estimate)"
            ),
        })

    return {
        "base_dispatch_fee": float(cfg.base_dispatch_fee),
        "distance_charge": float(round(distance_charge)),
        "subtotal": float(round(subtotal)),
        "platform_fee": platform_fee,
        "total_outbound_charge": total_charge,
        "allocations": allocations,
        "formula": (
            f"(₹{cfg.base_dispatch_fee:g} dispatch + {outbound_km} km × ₹{rate:g}/km) "
            f"+ {cfg.platform_fee_pct * 100:.0f}% coordination fee = ₹{total_charge:,.0f}; "
            "split proportionally by cargo kg"
        ),
        "disclaimer": PRICING_DISCLAIMER,
    }


def calculate_return_pricing(
    return_km: float,
    direct_business_km: float,
    return_kg: float,
    vehicle_rate_per_km: float,
    cfg: PricingConfig,
) -> dict:
    """Calculate discounted backhaul freight charge for rural business return cargo."""
    rate = vehicle_rate_per_km or cfg.default_per_km_rate
    km_component = return_km * rate * cfg.return_per_km_factor
    kg_component = return_kg * cfg.return_per_kg_fee
    subtotal = max(250.0, km_component + kg_component)
    platform_fee = float(round(subtotal * cfg.platform_fee_pct))
    total_return_charge = float(round(subtotal + platform_fee))
    trad_estimate = calculate_traditional_business_cost(direct_business_km, return_kg, cfg)
    savings = float(round(max(0.0, trad_estimate - total_return_charge)))
    return {
        "return_charge": total_return_charge,
        "platform_fee": platform_fee,
        "traditional_estimate": trad_estimate,
        "savings_amount": savings,
        "formula": (
            f"Backhaul rate: max(₹250, {return_km} km × ₹{rate:g} × {cfg.return_per_km_factor} "
            f"+ {return_kg:g} kg × ₹{cfg.return_per_kg_fee}) + {cfg.platform_fee_pct * 100:.0f}% fee = ₹{total_return_charge:,.0f}"
        ),
        "disclaimer": PRICING_DISCLAIMER,
    }


def compute_transporter_settlement(
    outbound_charge: float,
    return_charge: float,
    cfg: PricingConfig,
) -> dict:
    """Compute transporter gross revenue, platform coordination deduction, and net earnings."""
    gross = float(round(outbound_charge + return_charge))
    fee = float(round(gross * cfg.platform_fee_pct))
    net = float(round(gross - fee))
    return {
        "gross_earnings": gross,
        "platform_fee": fee,
        "net_earnings": net,
    }

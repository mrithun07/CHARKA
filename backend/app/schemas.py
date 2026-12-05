"""Pydantic schemas for request validation and API contracts."""
from typing import Any, Optional
from pydantic import BaseModel, Field


class ShipmentCreate(BaseModel):
    farmer_name: str = Field(..., min_length=1, max_length=100)
    village: str = Field(..., min_length=1, max_length=120)
    crop_type: str = Field(..., min_length=1, max_length=80)
    quantity_kg: float = Field(..., gt=0, le=5000)
    pickup_date: str = Field(..., min_length=10, max_length=10)
    destination_mandi: str = Field(..., min_length=1, max_length=120)
    preferred_time: str = Field(default="06:00 AM - 08:00 AM", max_length=40)


class ShipmentConfirmIn(BaseModel):
    trip_id: Optional[int] = None


class VehicleCreate(BaseModel):
    transporter_name: str = Field(..., min_length=1, max_length=100)
    registration: str = Field(..., min_length=3, max_length=32)
    vehicle_type: str = Field(..., min_length=2, max_length=64)
    capacity_kg: float = Field(..., gt=0, le=20000)
    current_location: str = Field(..., min_length=1, max_length=120)
    home_location: Optional[str] = None
    rate_per_km: float = Field(default=18.0, gt=0, le=200)
    is_available: bool = True


class VehicleUpdate(BaseModel):
    vehicle_type: Optional[str] = Field(default=None, min_length=2, max_length=64)
    capacity_kg: Optional[float] = Field(default=None, gt=0, le=20000)
    current_location: Optional[str] = Field(default=None, min_length=1, max_length=120)
    home_location: Optional[str] = None
    rate_per_km: Optional[float] = Field(default=None, gt=0, le=200)
    is_available: Optional[bool] = None
    status_note: Optional[str] = None


class BusinessCargoCreate(BaseModel):
    business_name: str = Field(..., min_length=1, max_length=120)
    cargo_type: str = Field(..., min_length=1, max_length=80)
    quantity_kg: float = Field(..., gt=0, le=10000)
    pickup_location: str = Field(..., min_length=1, max_length=120)
    delivery_location: str = Field(..., min_length=1, max_length=120)
    required_date: str = Field(..., min_length=10, max_length=10)


class BookReturnVehicleIn(BaseModel):
    trip_id: int


class CancellationSimulateIn(BaseModel):
    trip_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    reason: str = "Unexpected mechanical breakdown reported by driver"


class PricingConfigUpdate(BaseModel):
    base_dispatch_fee: float = Field(..., ge=0, le=5000)
    default_per_km_rate: float = Field(..., gt=0, le=200)
    platform_fee_pct: float = Field(..., ge=0, le=0.5)
    traditional_base_fee: float = Field(..., ge=0, le=5000)
    traditional_per_km_rate: float = Field(..., gt=0, le=200)
    return_per_km_factor: float = Field(..., gt=0.1, le=2.0)
    return_per_kg_fee: float = Field(..., ge=0, le=10.0)


class OptimisationStep(BaseModel):
    step: int
    title: str
    status: str
    detail: str
    metrics: Optional[dict[str, Any]] = None

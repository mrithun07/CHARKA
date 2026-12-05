"""SQLAlchemy relational models for CHAKRA."""
import datetime as dt
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from .database import Base


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


class Location(Base):
    __tablename__ = "locations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False, index=True)
    region_label = Column(String(180), nullable=False)
    kind = Column(String(32), nullable=False)  # village | mandi | business
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    role = Column(String(32), nullable=False, index=True)  # admin | farmer | transporter | business
    phone = Column(String(32), nullable=False, default="")
    location_name = Column(String(120), nullable=False, default="")
    organization = Column(String(150), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    vehicles = relationship("Vehicle", back_populates="owner")
    shipments = relationship("Shipment", back_populates="farmer")
    business_cargos = relationship("BusinessCargo", back_populates="business")


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    registration = Column(String(40), unique=True, nullable=False, index=True)
    vehicle_type = Column(String(64), nullable=False)  # Mini truck | Tempo | Tractor-trailer | Pickup van
    capacity_kg = Column(Float, nullable=False)
    current_location = Column(String(120), nullable=False)
    home_location = Column(String(120), nullable=False)
    rate_per_km = Column(Float, nullable=False, default=18.0)
    is_available = Column(Boolean, nullable=False, default=True)
    status_note = Column(String(200), nullable=False, default="Ready for dispatch")

    owner = relationship("User", back_populates="vehicles")
    trips = relationship("Trip", back_populates="vehicle")


class PricingConfig(Base):
    __tablename__ = "pricing_config"

    id = Column(Integer, primary_key=True)
    base_dispatch_fee = Column(Float, nullable=False, default=150.0)
    default_per_km_rate = Column(Float, nullable=False, default=18.0)
    platform_fee_pct = Column(Float, nullable=False, default=0.08)
    traditional_base_fee = Column(Float, nullable=False, default=320.0)
    traditional_per_km_rate = Column(Float, nullable=False, default=16.0)
    return_per_km_factor = Column(Float, nullable=False, default=0.85)
    return_per_kg_fee = Column(Float, nullable=False, default=0.25)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Trip(Base):
    __tablename__ = "trips"

    id = Column(Integer, primary_key=True, index=True)
    trip_code = Column(String(40), unique=True, nullable=False, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    trip_date = Column(String(20), nullable=False)
    status = Column(String(32), nullable=False, default="assigned")  # assigned | accepted | in_transit | completed | cancelled
    is_historical = Column(Boolean, nullable=False, default=False)

    outbound_kg = Column(Float, nullable=False, default=0.0)
    outbound_km = Column(Float, nullable=False, default=0.0)
    outbound_utilisation_pct = Column(Float, nullable=False, default=0.0)
    outbound_charge = Column(Float, nullable=False, default=0.0)
    traditional_outbound_estimate = Column(Float, nullable=False, default=0.0)

    return_kg = Column(Float, nullable=False, default=0.0)
    return_km = Column(Float, nullable=False, default=0.0)
    return_utilisation_pct = Column(Float, nullable=False, default=0.0)
    return_charge = Column(Float, nullable=False, default=0.0)
    traditional_return_estimate = Column(Float, nullable=False, default=0.0)

    transporter_gross_earnings = Column(Float, nullable=False, default=0.0)
    platform_fee = Column(Float, nullable=False, default=0.0)
    transporter_net_earnings = Column(Float, nullable=False, default=0.0)
    empty_km_avoided = Column(Float, nullable=False, default=0.0)

    outbound_route_json = Column(Text, nullable=False, default="[]")
    return_route_json = Column(Text, nullable=False, default="[]")
    outbound_polyline_json = Column(Text, nullable=False, default="[]")
    return_polyline_json = Column(Text, nullable=False, default="[]")
    routing_source = Column(String(64), nullable=False, default="simulated_fallback")
    routing_note = Column(String(255), nullable=False, default="")
    explanation_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    vehicle = relationship("Vehicle", back_populates="trips")
    shipments = relationship("Shipment", back_populates="trip")
    return_cargos = relationship("BusinessCargo", back_populates="trip")


class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    crop_type = Column(String(80), nullable=False)
    cargo_category = Column(String(40), nullable=False, default="perishable_produce")
    quantity_kg = Column(Float, nullable=False)
    pickup_location = Column(String(120), nullable=False)
    destination_mandi = Column(String(120), nullable=False)
    pickup_date = Column(String(20), nullable=False)
    preferred_time = Column(String(40), nullable=False, default="06:00 AM - 08:00 AM")
    delivery_deadline = Column(String(20), nullable=False)
    status = Column(String(40), nullable=False, default="pending")  # pending | assigned | accepted | in_transit | completed | recovery_failed
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=True)

    share_pct = Column(Float, nullable=False, default=0.0)
    chakra_cost = Column(Float, nullable=False, default=0.0)
    traditional_cost = Column(Float, nullable=False, default=0.0)
    savings_amount = Column(Float, nullable=False, default=0.0)
    is_historical = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    farmer = relationship("User", back_populates="shipments")
    trip = relationship("Trip", back_populates="shipments")


class BusinessCargo(Base):
    __tablename__ = "business_cargos"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    cargo_type = Column(String(80), nullable=False)
    cargo_category = Column(String(40), nullable=False, default="agro_inputs")
    quantity_kg = Column(Float, nullable=False)
    pickup_location = Column(String(120), nullable=False)
    delivery_location = Column(String(120), nullable=False)
    required_date = Column(String(20), nullable=False)
    status = Column(String(40), nullable=False, default="pending")  # pending | matched | booked | in_transit | completed | recovery_failed
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=True)

    chakra_charge = Column(Float, nullable=False, default=0.0)
    traditional_estimate = Column(Float, nullable=False, default=0.0)
    savings_amount = Column(Float, nullable=False, default=0.0)
    is_historical = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    business = relationship("User", back_populates="business_cargos")
    trip = relationship("Trip", back_populates="return_cargos")


class OptimisationRun(Base):
    __tablename__ = "optimisation_runs"

    id = Column(Integer, primary_key=True, index=True)
    run_type = Column(String(40), nullable=False)  # optimisation | cancellation_recovery | reset
    status = Column(String(32), nullable=False)  # success | partial | failed
    steps_json = Column(Text, nullable=False, default="[]")
    summary_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    target_role = Column(String(32), nullable=False, default="all")
    severity = Column(String(24), nullable=False, default="info")  # info | success | warning | error
    title = Column(String(140), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

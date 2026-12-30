"""Pydantic v2 request and response schemas with UTC 'Z' timestamp serialization."""

from datetime import datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, field_validator

from .database import to_utc_z

UtcDatetime = Annotated[
    datetime,
    PlainSerializer(lambda v: to_utc_z(v), return_type=str, when_used="json"),
]

MaterialType = Literal["food_scraps", "sawdust", "packaging"]
UserRole = Literal["buyer", "supplier", "agent", "admin"]
ListingStatus = Literal["available", "reserved", "completed", "expired"]
PricingMode = Literal["free", "paid"]
PricingTier = Literal[
    "free_donation",
    "standard",
    "early_drop_25",
    "flash_drop_50",
    "free_rescue",
]
PaymentMethod = Literal["free", "upi_demo", "wallet"]
PaymentStatus = Literal["not_required", "escrow_held", "released", "refunded"]
DeliveryStage = Literal[
    "requested",
    "accepted",
    "arrived_at_supplier",
    "in_transit",
    "arrived_at_receiver",
    "otp_verified",
    "completed",
    "rejected",
]
RequestStatus = Literal["pending", "accepted", "rejected", "completed"]
RequestStatusAction = Literal[
    "accepted",
    "arrived_at_supplier",
    "in_transit",
    "arrived_at_receiver",
    "otp_verified",
    "rejected",
    "completed",
]
UrgencyLevel = Literal["expired", "critical", "high", "moderate", "low"]
TxType = Literal["escrow_hold", "escrow_release", "platform_fee", "escrow_refund"]


class UserRegister(BaseModel):
    """Payload for registering a new EcoConnect user."""

    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole = "buyer"
    locality: str = Field(default="Kukatpally", min_length=2, max_length=100)
    latitude: float = Field(default=17.4849, ge=-90.0, le=90.0)
    longitude: float = Field(default=78.4138, ge=-180.0, le=180.0)
    preferred_material: Optional[MaterialType] = None

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        normalized = value.strip().lower()
        if "@" not in normalized or "." not in normalized.split("@", 1)[-1]:
            raise ValueError("Invalid email address.")
        return normalized


class UserLogin(BaseModel):
    """Payload for password-based user sign-in."""

    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)
    expected_role: Optional[UserRole] = None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class DemoLoginRequest(BaseModel):
    """Payload for instant hackathon demo sign-in by role."""

    role: UserRole


class UserRead(BaseModel):
    """Public user profile returned in auth responses and ledger."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: UserRole
    locality: str
    latitude: float
    longitude: float
    preferred_material: Optional[MaterialType] = None
    wallet_balance_inr: float = 5000.0
    trust_rating: float = 4.8
    ratings_count: int = 12
    is_active: bool = True


class AuthResponse(BaseModel):
    """Authentication response carrying a signed JWT and user profile."""

    access_token: str
    token_type: str = "bearer"
    user: UserRead


class WasteListingCreate(BaseModel):
    """Payload for publishing a new waste material batch."""

    title: str = Field(..., min_length=3, max_length=160)
    material_type: MaterialType
    quantity_kg: float = Field(..., gt=0)
    pricing_mode: PricingMode = "free"
    price_per_kg_inr: float = Field(default=0.0, ge=0.0)
    supplier_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    locality: str = Field(..., min_length=2, max_length=100)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    expiry_hours: float = Field(..., gt=0, le=8760)
    condition_notes: str = Field(default="", max_length=1000)


class WasteListingUpdate(BaseModel):
    """Payload for suppliers or admins editing an active surplus listing."""

    title: Optional[str] = Field(default=None, min_length=3, max_length=160)
    quantity_kg: Optional[float] = Field(default=None, gt=0)
    pricing_mode: Optional[PricingMode] = None
    price_per_kg_inr: Optional[float] = Field(default=None, ge=0.0)
    locality: Optional[str] = Field(default=None, min_length=2, max_length=100)
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    expiry_hours: Optional[float] = Field(default=None, gt=0, le=8760)
    condition_notes: Optional[str] = Field(default=None, max_length=1000)


class WasteListingRead(BaseModel):
    """Enriched listing response including spoilage auto-drop pricing."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    material_type: MaterialType
    quantity_kg: float
    pricing_mode: PricingMode = "free"
    price_per_kg_inr: float = 0.0
    base_price_per_kg_inr: float = 0.0
    effective_price_per_kg_inr: float = 0.0
    discount_percent: int = 0
    pricing_tier: PricingTier = "free_donation"
    supplier_name: str
    supplier_trust_rating: float = 4.8
    locality: str
    latitude: float
    longitude: float
    expires_at: UtcDatetime
    condition_notes: str
    status: ListingStatus
    is_demo_data: bool
    created_at: UtcDatetime
    distance_km: float = Field(..., ge=0.0)
    hours_remaining: float = Field(..., ge=0.0)
    urgency_level: UrgencyLevel
    match_score: int = Field(..., ge=0, le=100)
    match_reason: str
    estimated_co2e_kg: float = Field(..., ge=0.0)


class ClusterStopItem(BaseModel):
    """Single stop inside a multi-vendor Milk-Run cluster."""

    id: int
    title: str
    supplier_name: str
    locality: str
    material_type: MaterialType
    quantity_kg: float
    latitude: float
    longitude: float
    effective_price_per_kg_inr: float
    hours_remaining: float


class MilkRunClusterRead(BaseModel):
    """Bundled multi-stop Milk-Run route within cluster radius."""

    cluster_id: str
    cluster_name: str
    stop_count: int
    listing_ids: list[int]
    stops: list[ClusterStopItem]
    total_kg: float
    total_co2e_kg: float
    total_cost_inr: float
    bundled_route_km: float
    solo_trips_km: float
    fuel_saved_pct: int
    earliest_expiry_hours: float


class ClusterClaimRequest(BaseModel):
    """Payload to claim every listing in a Milk-Run cluster atomically."""

    listing_ids: list[int] = Field(..., min_length=2, max_length=6)
    buyer_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    buyer_locality: Optional[str] = Field(default=None, min_length=2, max_length=100)
    payment_method: PaymentMethod = "upi_demo"
    message: str = Field(default="Claimed via Smart Milk-Run Cluster EV Trip", max_length=1000)


class ClusterClaimResponse(BaseModel):
    """Result summary for an atomic multi-stop cluster claim."""

    claimed_count: int
    total_amount_inr: float
    request_ids: list[int]


class QuickTemplateItem(BaseModel):
    """1-tap daily vendor repeat batch template."""

    id: str
    title: str
    material_type: MaterialType
    quantity_kg: float
    pricing_mode: PricingMode
    price_per_kg_inr: float
    expiry_hours: float
    condition_notes: str
    estimated_co2e_kg: float
    source: str


class QuickTemplatesResponse(BaseModel):
    """Daily vendor habit streak stats and 1-tap closing batch templates."""

    streak_days: int
    total_posted_kg: float
    total_earned_inr: float
    templates: list[QuickTemplateItem]


class MaterialRequestCreate(BaseModel):
    """Payload for requesting pickup of an available listing."""

    listing_id: int = Field(..., gt=0)
    buyer_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    buyer_locality: Optional[str] = Field(default=None, min_length=2, max_length=100)
    requested_qty_kg: float = Field(..., gt=0)
    message: str = Field(default="", max_length=1000)
    payment_method: PaymentMethod = "free"


class MaterialRequestStatusUpdate(BaseModel):
    """Payload for accepting, dispatching, rejecting, or completing a request."""

    status: RequestStatusAction
    otp: Optional[str] = None
    agent_name: Optional[str] = None


class RateRequestPayload(BaseModel):
    """Payload for submitting post-exchange quality rating."""

    rating: int = Field(..., ge=1, le=5)
    feedback: str = Field(default="", max_length=1000)


class AssignAgentPayload(BaseModel):
    """Admin payload for assigning an EV Agent to an accepted delivery."""

    agent_id: int = Field(..., gt=0)


class MaterialRequestRead(BaseModel):
    """Pickup request serialized with parent listing, escrow, OTP, and dispatch metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    listing_title: str
    material_type: MaterialType
    supplier_name: str
    listing_locality: str
    listing_quantity_kg: float
    supplier_lat: float = 17.4483
    supplier_lng: float = 78.3915
    buyer_name: str
    buyer_locality: str
    buyer_lat: float = 17.4849
    buyer_lng: float = 78.4138
    route_distance_km: float = 0.0
    requested_qty_kg: float
    message: str
    status: RequestStatus
    total_amount_inr: float = 0.0
    platform_fee_inr: float = 0.0
    payment_method: PaymentMethod = "free"
    payment_status: PaymentStatus = "not_required"
    pickup_otp: Optional[str] = None
    delivery_stage: DeliveryStage = "requested"
    assigned_agent_id: Optional[int] = None
    assigned_agent_name: Optional[str] = None
    quality_rating: Optional[int] = None
    quality_feedback: Optional[str] = None
    estimated_co2e_kg: float = 0.0
    created_at: UtcDatetime


class MaterialImpactItem(BaseModel):
    """Aggregated diversion metrics for a single material stream."""

    material: MaterialType
    label: str
    kg_diverted: float = Field(..., ge=0.0)
    co2e_avoided_kg: float = Field(..., ge=0.0)
    active_count: int = Field(..., ge=0)


class EmissionAssumptions(BaseModel):
    """Documented DEMO emission factors and modeling disclaimer."""

    is_demo_estimate: bool = True
    methodology_note: str
    unit: str
    factors: dict[str, float]
    sources_summary: dict[str, str]


class ImpactAnalyticsResponse(BaseModel):
    """Live ESG impact summary response matching the exact frontend API contract."""

    total_kg_diverted: float = Field(..., ge=0.0)
    total_co2e_avoided_kg: float = Field(..., ge=0.0)
    completed_exchanges: int = Field(..., ge=0)
    active_listings: int = Field(..., ge=0)
    urgent_listings_count: int = Field(..., ge=0)
    by_material: list[MaterialImpactItem]
    assumptions: EmissionAssumptions
    disclaimer: str


class TransactionLogRead(BaseModel):
    """Serialized financial ledger entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    request_id: Optional[int] = None
    tx_code: str
    tx_type: TxType
    from_party: str
    to_party: str
    amount_inr: float
    payment_method: str
    notes: str
    created_at: UtcDatetime


class LedgerUserSummary(BaseModel):
    """User summary exposed inside the Admin financial ledger."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    role: UserRole
    locality: str
    wallet_balance_inr: float
    trust_rating: float
    ratings_count: int
    is_active: bool = True


class AdminUserCreate(BaseModel):
    """Admin-only user provisioning payload (for EV Agents, Admins, or partners)."""

    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole = "agent"
    locality: str = Field(default="Hyderabad", min_length=2, max_length=100)
    latitude: float = Field(default=17.4399, ge=-90.0, le=90.0)
    longitude: float = Field(default=78.4983, ge=-180.0, le=180.0)

    @field_validator("email")
    @classmethod
    def normalize_admin_create_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if "@" not in normalized or "." not in normalized.split("@", 1)[-1]:
            raise ValueError("Invalid email address.")
        return normalized


class AdminUserModerationUpdate(BaseModel):
    """Admin-only user role and status moderation payload."""

    role: Optional[UserRole] = None
    is_active: Optional[bool] = None


class AdminOverviewResponse(BaseModel):
    """Real-time platform KPIs for the Admin Operations Control Center."""

    active_suppliers: int
    active_receivers: int
    active_agents: int
    available_materials: int
    pending_orders: int
    active_deliveries: int
    total_waste_diverted_kg: float
    total_co2e_avoided_kg: float


class MyWalletResponse(BaseModel):
    """Personal role-scoped wallet and transaction history."""

    wallet_balance_inr: float
    total_received_inr: float
    total_spent_inr: float
    pending_escrow_inr: float
    transactions: list[TransactionLogRead]


class FinanceAnalyticsResponse(BaseModel):
    """Admin financial ledger summary and recent transaction entries."""

    total_gmv_inr: float
    escrow_held_inr: float
    total_released_inr: float
    platform_revenue_inr: float
    transactions: list[TransactionLogRead]
    users: list[LedgerUserSummary]


class ActivityEventRead(BaseModel):
    """Serialized live marketplace activity event."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    summary: str
    material_type: Optional[str] = None
    quantity_kg: Optional[float] = None
    created_at: UtcDatetime

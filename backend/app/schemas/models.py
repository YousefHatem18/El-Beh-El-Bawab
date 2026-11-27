from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

AccountRole = Literal["resident", "provider", "building_admin", "super_admin"]
AvailabilityStatus = Literal["available", "busy", "offline"]
UrgencyLevel = Literal["normal", "urgent", "scheduled"]
PaymentMethod = Literal["cash", "instapay", "wallet"]
RequestStatus = Literal[
    "draft",
    "published",
    "offers_received",
    "offer_accepted",
    "provider_assigned",
    "provider_on_the_way",
    "in_progress",
    "completed_by_provider",
    "confirmed_by_resident",
    "cancelled",
    "disputed",
]


# --- Auth & Profile ---
class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    email: Optional[str] = None
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["resident", "provider", "building_admin"] = "resident"
    invite_code: Optional[str] = None
    apartment_number: Optional[str] = None
    floor_number: Optional[int] = Field(default=None, ge=0, le=100)
    services_offered: Optional[List[str]] = None
    bio_experience: Optional[str] = ""
    # Optional if building_admin creates a brand-new building on signup
    new_building_name: Optional[str] = None
    new_building_address: Optional[str] = None
    new_building_city: Optional[str] = "القاهرة"


class LoginRequest(BaseModel):
    identifier: str = Field(..., description="رقم الهاتف أو البريد الإلكتروني")
    password: str = Field(..., min_length=4)


class PasswordResetRequest(BaseModel):
    identifier: str


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(..., min_length=6, max_length=128)


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[str] = None
    apartment_number: Optional[str] = None
    floor_number: Optional[int] = Field(default=None, ge=0, le=100)
    bio_experience: Optional[str] = None
    services_offered: Optional[List[str]] = None
    availability_status: Optional[AvailabilityStatus] = None
    preferred_language: Optional[Literal["ar", "en"]] = None


class JoinBuildingRequest(BaseModel):
    invite_code: str = Field(..., min_length=3)
    apartment_number: Optional[str] = None
    floor_number: Optional[int] = Field(default=None, ge=0, le=100)


# --- Buildings ---
class BuildingCreate(BaseModel):
    name: str = Field(..., min_length=2)
    address: str = Field(..., min_length=3)
    city: str = "القاهرة"
    district: str = ""
    invite_code: Optional[str] = None
    floors_count: int = Field(default=10, ge=1, le=150)
    units_count: int = Field(default=24, ge=1, le=2000)
    monthly_maintenance_fee: float = Field(default=300.0, ge=0)


class BuildingUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    district: Optional[str] = None
    floors_count: Optional[int] = Field(default=None, ge=1)
    units_count: Optional[int] = Field(default=None, ge=1)
    water_pump_status: Optional[str] = None
    elevator_status: Optional[str] = None
    monthly_maintenance_fee: Optional[float] = Field(default=None, ge=0)
    building_info: Optional[Dict[str, Any]] = None


# --- Service Requests & Offers ---
class ServiceRequestCreate(BaseModel):
    building_id: Optional[int] = None
    category_slug: str = Field(..., min_length=2)
    title: str = Field(..., min_length=3, max_length=180)
    description: str = Field(..., min_length=3)
    dynamic_fields: Dict[str, Any] = Field(default_factory=dict)
    location_notes: str = ""
    urgency: UrgencyLevel = "normal"
    preferred_datetime: Optional[str] = None
    estimated_budget: float = Field(default=0.0, ge=0)
    instructions: str = ""
    payment_method: PaymentMethod = "cash"
    publish_immediately: bool = True


class ServiceRequestUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    dynamic_fields: Optional[Dict[str, Any]] = None
    urgency: Optional[UrgencyLevel] = None
    preferred_datetime: Optional[str] = None
    estimated_budget: Optional[float] = Field(default=None, ge=0)
    instructions: Optional[str] = None
    payment_method: Optional[PaymentMethod] = None
    status: Optional[Literal["draft", "published"]] = None


class OfferCreate(BaseModel):
    service_fee: float = Field(..., ge=0)
    estimated_items_cost: float = Field(default=0.0, ge=0)
    estimated_arrival_minutes: int = Field(default=30, ge=1, le=1440)
    estimated_completion_text: str = ""
    availability_note: str = ""
    notes: str = ""
    cost_breakdown: List[Dict[str, Any]] = Field(default_factory=list)


class OfferAction(BaseModel):
    action: Literal["accept", "reject", "counter", "withdraw"]
    counter_offer_price: Optional[float] = Field(default=None, ge=0)
    note: Optional[str] = ""


class RequestStatusTransition(BaseModel):
    status: RequestStatus
    note: str = ""
    cancellation_reason: Optional[str] = None


# --- Chat ---
class ChatMessageCreate(BaseModel):
    conversation_id: Optional[int] = None
    request_id: Optional[int] = None
    recipient_id: Optional[int] = None
    message_type: Literal["text", "image", "offer", "status_update"] = "text"
    content: str = Field(..., min_length=1)
    attachment_url: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


# --- Wallet & Payments ---
class SubmitBillRequest(BaseModel):
    items_cost: float = Field(..., ge=0)
    service_fee: float = Field(..., ge=0)
    tip_amount: float = Field(default=0.0, ge=0)
    receipt_url: str = ""


class ConfirmPaymentRequest(BaseModel):
    payment_method: PaymentMethod = "cash"
    tip_amount: Optional[float] = Field(default=None, ge=0)
    instapay_reference: str = ""


class VerifyPaymentRequest(BaseModel):
    verified: bool = True
    note: str = ""


class ManualTransactionCreate(BaseModel):
    building_id: int
    tx_type: Literal["tip", "wallet_topup", "maintenance_fee", "refund"] = "wallet_topup"
    amount: float = Field(..., gt=0)
    payment_method: PaymentMethod = "instapay"
    description: str = Field(..., min_length=2)


# --- Building Features & Reviews ---
class AnnouncementCreate(BaseModel):
    building_id: Optional[int] = None
    title: str = Field(..., min_length=3)
    content: str = Field(..., min_length=3)
    priority: Literal["normal", "important", "urgent"] = "normal"
    is_pinned: bool = False


class AnnouncementUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    priority: Optional[Literal["normal", "important", "urgent"]] = None
    is_pinned: Optional[bool] = None


class ReviewCreate(BaseModel):
    request_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: str = ""


class ReportCreate(BaseModel):
    building_id: Optional[int] = None
    target_user_id: Optional[int] = None
    request_id: Optional[int] = None
    report_type: Literal["dispute", "provider_issue", "resident_issue", "abuse"] = "dispute"
    subject: str = Field(..., min_length=3)
    details: str = Field(..., min_length=5)


class ReportResolve(BaseModel):
    status: Literal["investigating", "resolved", "dismissed"]
    resolution_note: str = ""


# --- Admin & SaaS ---
class CategoryCreate(BaseModel):
    slug: str = Field(..., min_length=2)
    name_ar: str = Field(..., min_length=2)
    name_en: str = Field(..., min_length=2)
    icon: str = "✨"
    description_ar: str = ""
    dynamic_schema: List[Dict[str, Any]] = Field(default_factory=list)


class SubscriptionUpdate(BaseModel):
    plan_code: Literal["free", "pro", "enterprise"]
    max_residents: int = Field(..., ge=1)
    max_providers: int = Field(..., ge=1)
    monthly_price_egp: float = Field(..., ge=0)
    status: Literal["active", "trial", "past_due", "cancelled"] = "active"
    features: Dict[str, Any] = Field(default_factory=dict)


# --- AI Assistant ---
class AIAssistantMessageRequest(BaseModel):
    session_id: Optional[str] = None
    building_id: Optional[int] = None
    message: str = Field(..., min_length=1)
    language: Optional[Literal["ar", "en", "auto"]] = "auto"


class AIAssistantPublishRequest(BaseModel):
    session_id: str
    building_id: Optional[int] = None
    confirmed: bool = Field(..., description="Must be explicitly true to publish request")
    category_slug: str
    title: str = Field(..., min_length=3)
    description: str = Field(..., min_length=3)
    dynamic_fields: Dict[str, Any] = Field(default_factory=dict)
    urgency: UrgencyLevel = "normal"
    preferred_datetime: Optional[str] = None
    estimated_budget: float = Field(default=0.0, ge=0)
    instructions: str = ""
    payment_method: PaymentMethod = "cash"

import enum


class UserRole(str, enum.Enum):
    CUSTOMER = "customer"
    VENDOR = "vendor"
    RIDER = "rider"
    ADMIN = "admin"


class VendorCategory(str, enum.Enum):
    FOOD = "food"
    PHARMACY = "pharmacy"
    LOCAL_STORE = "local_store"
    AUTO_CARE = "auto_care"


class OrderStatus(str, enum.Enum):
    PLACED = "placed"
    PAID = "paid"
    ACCEPTED = "accepted"
    PREPARING = "preparing"
    READY = "ready"
    RIDER_ASSIGNED = "rider_assigned"
    PICKED_UP = "picked_up"
    DELIVERED = "delivered"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    PAYMENT_FAILED = "payment_failed"
    REFUNDED = "refunded"
    DISPUTED = "disputed"


class PaymentStatus(str, enum.Enum):
    PENDING = "pending"
    SUCCESS = "success"
    FAILED = "failed"
    REFUNDED = "refunded"


class PaymentMethod(str, enum.Enum):
    CASH = "cash"
    MOMO = "momo"
    CARD = "card"


class OrderRequestStatus(str, enum.Enum):
    OPEN = "open"
    AWAITING_CONFIRMATION = "awaiting_confirmation"
    ACCEPTED = "accepted"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class RequestOfferStatus(str, enum.Enum):
    OFFERED = "offered"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CLOSED = "closed"


class DeliveryMode(str, enum.Enum):
    WALK = "walk"
    CYCLE = "cycle"
    MOTO = "moto"
    DRIVE = "drive"


class DeliveryPriority(str, enum.Enum):
    ECONOMY = "economy"
    STANDARD = "standard"
    EXPRESS = "express"
    IMMEDIATE = "immediate"


class DispatchStatus(str, enum.Enum):
    NOT_STARTED = "not_started"
    SEARCHING = "searching"
    OFFERED = "offered"
    ASSIGNED = "assigned"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class DispatchWaveStatus(str, enum.Enum):
    ACTIVE = "active"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class DispatchOfferStatus(str, enum.Enum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    EXPIRED = "expired"
    WITHDRAWN = "withdrawn"
    CANCELLED = "cancelled"


class PartnerModeStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    SUSPENDED = "suspended"


class DeliveryQuoteStatus(str, enum.Enum):
    ACTIVE = "active"
    CONSUMED = "consumed"
    EXPIRED = "expired"


class VerificationDocumentKind(str, enum.Enum):
    GHANA_CARD_FRONT = "ghana_card_front"
    GHANA_CARD_BACK = "ghana_card_back"
    SELFIE = "selfie"
    DRIVER_LICENCE = "driver_licence"
    VEHICLE_REGISTRATION = "vehicle_registration"
    INSURANCE = "insurance"
    BUSINESS_REGISTRATION = "business_registration"
    CATEGORY_LICENCE = "category_licence"
    PREMISES_PHOTO = "premises_photo"


class VerificationDocumentStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class VendorVerificationStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    SUSPENDED = "suspended"


class LedgerAccountType(str, enum.Enum):
    CUSTOMER_PAYMENT = "customer_payment"
    VENDOR_PAYABLE = "vendor_payable"
    RIDER_PAYABLE = "rider_payable"
    PLATFORM_COMMISSION = "platform_commission"
    PLATFORM_DELIVERY = "platform_delivery"
    PLATFORM_SERVICE = "platform_service"
    PROCESSOR_FEE = "processor_fee"
    REFUND = "refund"
    ADJUSTMENT = "adjustment"
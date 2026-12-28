export type UserRole = 'customer' | 'vendor' | 'rider' | 'admin';
export type VendorCategory = 'food' | 'pharmacy' | 'local_store' | 'auto_care';
export type DeliveryMode = 'walk' | 'cycle' | 'moto' | 'drive';
export type DeliveryPriority = 'economy' | 'standard' | 'express' | 'immediate';
export type PaymentMethod = 'cash' | 'momo' | 'card';

export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  phone_verified?: boolean;
  phone_verified_at?: string | null;
  email_verified?: boolean;
  email_verified_at?: string | null;
  role: UserRole;
  is_active: boolean;
  is_verified?: boolean;
};

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
};

export type Product = {
  id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_category: VendorCategory;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  price_pesewas: number;
  image_url: string | null;
  is_available: boolean;
};

export type PartnerModeStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type PartnerMode = {
  id: string;
  mode: DeliveryMode;
  status: PartnerModeStatus;
  max_weight_kg: number;
  max_item_count: number;
  allowed_package_sizes: string[];
  licence_reference: string | null;
  insurance_reference: string | null;
  vehicle_reference: string | null;
  reviewed_at: string | null;
};

export type RiderProfile = {
  id: string;
  user_id: string;
  vehicle_type: string | null;
  plate_number: string | null;
  active_mode: DeliveryMode | null;
  building_reference: string | null;
  compound_name: string | null;
  modes: PartnerMode[];
  is_available: boolean;
  is_verified: boolean;
  latitude: number | null;
  longitude: number | null;
  location_updated_at: string | null;
};

export type DispatchOfferStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'withdrawn'
  | 'cancelled';

export type RiderOffer = {
  id: string;
  order_id: string;
  mode: DeliveryMode;
  status: DispatchOfferStatus;
  partner_compensation_pesewas: number;
  expires_at: string;
  pickup_area: string;
  destination_area: string;
  pickup_distance_km: number;
  delivery_distance_km: number;
  estimated_pickup_minutes: number;
  estimated_delivery_minutes: number;
  package_summary: string;
  item_count: number;
  total_weight_kg: number | null;
  is_fragile: boolean;
  score: number;
  explanation: string[];
  created_at: string;
};

export type RiderJob = {
  id: string;
  status: string;
  vendor_name: string;
  vendor_phone: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  payment_method: PaymentMethod;
  pickup_address: string | null;
  pickup_landmark: string | null;
  pickup_instructions: string | null;
  pickup_building_reference: string | null;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  distance_km: number | null;
  total_pesewas: number;
  delivery_fee_pesewas: number;
  partner_compensation_pesewas: number | null;
  delivery_proof_uploaded_at: string | null;
  items: { product_name: string; quantity: number }[];
  created_at: string;
};

export type DeliveryOption = {
  quote_id: string;
  vendor_id: string;
  mode: DeliveryMode;
  label: string;
  description: string;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  partner_compensation_pesewas: number;
  estimated_pickup_minutes: number;
  estimated_delivery_minutes: number;
  distance_km: number;
  available_partner_count: number;
  available: boolean;
  recommended: boolean;
  limitations: string[];
  pricing_breakdown: Record<string, number | string>;
  expires_at: string;
};

export type DeliveryOptions = {
  options: DeliveryOption[];
  unavailable: { mode: DeliveryMode; label: string; reasons: string[] }[];
  recommendation_reason: string | null;
};

export type DeliveryTrackingStage =
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'rider_assigned'
  | 'on_the_way'
  | 'arriving'
  | 'delivered'
  | 'cancelled';

export type DeliveryTracking = {
  order_id: string;
  status: string;
  stage: DeliveryTrackingStage | string;
  active_delivery: boolean;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: string;
  estimated_delivery_minutes: number | null;
  eta_minutes: number | null;
  eta_live: boolean;
  distance_remaining_km: number | null;
  next_stop: 'pickup' | 'delivery' | null;
  partner_name: string | null;
  partner_mode: DeliveryMode | null;
  partner_latitude: number | null;
  partner_longitude: number | null;
  partner_location_updated_at: string | null;
  partner_location_age_seconds: number | null;
  partner_location_fresh: boolean;
  location_max_age_seconds: number;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  delivered_at: string | null;
};

export type DeliveryPin = {
  order_id: string;
  delivery_pin: string;
  expires_at: string;
};

export type OrderItem = {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_pesewas: number;
  line_total_pesewas: number;
};

export type Order = {
  id: string;
  vendor_id: string;
  status: string;
  subtotal_pesewas: number;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  total_pesewas: number;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: string;
  partner_compensation_pesewas: number | null;
  estimated_pickup_minutes: number | null;
  estimated_delivery_minutes: number | null;
  pickup_address: string | null;
  pickup_landmark: string | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  items: OrderItem[];
  created_at: string | null;
};

export type VendorProfile = {
  id: string;
  name: string;
  category: VendorCategory;
  slug: string;
  description: string | null;
  image_url: string | null;
  address: string | null;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  pickup_landmark: string | null;
  pickup_instructions: string | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  commission_rate: string | number;
  is_active: boolean;
  is_verified: boolean;
};

export type VendorProduct = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price_pesewas: number;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  stock_quantity: number | null;
  weight_kg: number | null;
  package_size: string | null;
  is_fragile: boolean;
};

export type VendorOrder = {
  id: string;
  status: string;
  subtotal_pesewas: number;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  total_pesewas: number;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  items: OrderItem[];
  created_at: string | null;
};

export type VendorRequestOffer = {
  id: string;
  request_id: string;
  status: 'offered' | 'accepted' | 'declined' | 'closed';
  vendor_name: string;
  quote_id: string | null;
  request: {
    id: string;
    source_product_id: string | null;
    vendor_category: VendorCategory;
    item_name: string;
    quantity: number;
    delivery_address: string;
    delivery_notes: string | null;
    status: string;
    offer_count: number;
    order_id: string | null;
    expires_at: string;
    created_at: string;
  };
  created_at: string;
};

export type BuildingDetails = {
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  location_confirmed: boolean;
};

export type RiderEarnings = {
  today_pesewas: number;
  last_days_pesewas: number;
  total_pesewas: number;
  delivered_today: number;
  delivered_last_days: number;
  delivered_total: number;
  days: number;
};

export type VerificationDocumentStatus = 'pending' | 'approved' | 'rejected';

export type VerificationDocument = {
  id: string;
  kind: string;
  status: VerificationDocumentStatus;
  content_type: string;
  size_bytes: number;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type VerificationOverview = {
  required: string[];
  missing: string[];
  documents: VerificationDocument[];
};

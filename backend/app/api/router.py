from fastapi import APIRouter

from app.api.v1 import admin, auth, delivery, health, media, notifications, order_requests, orders, payments, products, rider, vendor, verification

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(media.router)
api_router.include_router(products.router)
api_router.include_router(delivery.router)
api_router.include_router(orders.router)
api_router.include_router(payments.router)
api_router.include_router(order_requests.router)
api_router.include_router(vendor.router)
api_router.include_router(rider.router)
api_router.include_router(verification.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
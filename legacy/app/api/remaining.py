"""الطلبات المتبقية — البند 8 - الواجهة الرابعة.

ليست صفحة أخطاء تقنية، بل قائمة بالطلبات التي لم تجد تركيبة مناسبة بعد.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.serializers import left_out_brief
from app.db import get_db
from app.engine.planner import left_out_orders

router = APIRouter(prefix="/api", tags=["remaining"])


def build_remaining(db: Session) -> dict:
    orders = left_out_orders(db)
    return {
        "orders": [left_out_brief(order) for order in orders],
        "total_pallets": sum(order.pallet_count for order in orders),
    }


@router.get("/remaining")
def get_remaining(db: Session = Depends(get_db)) -> dict:
    return build_remaining(db)

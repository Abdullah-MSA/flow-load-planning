"""نقطة تشغيل نظام Flow: أربع واجهات + حلقة الأتمتة في الخلفية."""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import config
from app.api import dashboard as dashboard_api
from app.api import plans as plans_api
from app.api import remaining as remaining_api
from app.api.plans import build_plan_detail, build_twin, get_plan_or_404
from app.automation.scheduler import automation_loop, state as automation_state
from app.constants import OrderStatus
from app.db import BASE_DIR, get_db, init_db
from app.models import Order

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
logger = logging.getLogger("flow")

STATIC_DIR = BASE_DIR / "app" / "static"


def asset_version() -> str:
    """بصمة تتغير مع أي تعديل على ملفات التنسيق — تمنع المتصفح من عرض نسخة قديمة."""
    try:
        return str(int(max(path.stat().st_mtime for path in STATIC_DIR.iterdir() if path.is_file())))
    except ValueError:
        return "1"


templates = Jinja2Templates(directory=str(BASE_DIR / "app" / "templates"))
templates.env.globals.update(ASSET_VERSION=asset_version())


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    task = None
    if not config.DISABLE_AUTOMATION:
        task = asyncio.create_task(automation_loop())
        logger.info("بدأت حلقة الأتمتة")
    yield
    automation_state.running = False
    if task is not None:
        task.cancel()


app = FastAPI(title="Flow", lifespan=lifespan, docs_url="/api/docs", redoc_url=None)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

app.include_router(dashboard_api.router)
app.include_router(plans_api.router)
app.include_router(remaining_api.router)


def page_context(db: Session, **extra) -> dict:
    """سياق مشترك: عدد الطلبات المتبقية يظهر في الشريط العلوي."""
    left_out = db.scalar(
        select(func.count(Order.id)).where(
            Order.status == OrderStatus.READY, Order.left_out_reason.is_not(None)
        )
    ) or 0
    return {"left_out_count": left_out, **extra}


# ------------------------------------------------- الواجهة 1: لوحة التحكم
@app.get("/", response_class=HTMLResponse)
def page_dashboard(request: Request, db: Session = Depends(get_db)):
    return templates.TemplateResponse(
        request, "dashboard.html",
        page_context(db, active="dashboard", data=dashboard_api.build_dashboard(db))
    )


# --------------------------------------- الواجهة 2: خطة توزيع الشاحنات
@app.get("/plans/{code}", response_class=HTMLResponse)
def page_plan(code: str, request: Request, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, code)
    return templates.TemplateResponse(
        request, "plan.html", page_context(db, data=build_plan_detail(db, plan))
    )


# ------------------------------------------ الواجهة 3: المحاكاة الرقمية
@app.get("/plans/{code}/twin", response_class=HTMLResponse)
def page_twin(code: str, request: Request, db: Session = Depends(get_db)):
    plan = get_plan_or_404(db, code)
    return templates.TemplateResponse(
        request, "twin.html", page_context(db, data=build_twin(db, plan))
    )


# ---------------------------------------- الواجهة 4: الطلبات المتبقية
@app.get("/remaining", response_class=HTMLResponse)
def page_remaining(request: Request, db: Session = Depends(get_db)):
    return templates.TemplateResponse(
        request, "remaining.html",
        page_context(db, active="remaining", data=remaining_api.build_remaining(db))
    )


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True, "cycles": automation_state.cycles, "last": automation_state.last_message}

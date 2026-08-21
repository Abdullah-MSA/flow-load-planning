"""جداول قاعدة البيانات — البند 6: البيانات التي يحتاجها النظام فقط.

الوحدة الأساسية هي **طلب العميل الكامل** وعدد الطبليات التابعة له.
لا توجد صناديق ولا أبعاد ولا مواقع داخل الشاحنة.
"""

from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.constants import OrderStatus, PlanStatus, TruckStatus
from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def today() -> date:
    return utcnow().date()


class Hub(Base):
    """مركز التوزيع الذي تتجه إليه الطلبات."""

    __tablename__ = "hubs"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(64))

    trucks: Mapped[list["Truck"]] = relationship(back_populates="hub")
    orders: Mapped[list["Order"]] = relationship(back_populates="hub")


class Truck(Base):
    """شاحنة: سعتها تُقاس بعدد الطبليات."""

    __tablename__ = "trucks"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    pallet_capacity: Mapped[int] = mapped_column(Integer)
    hub_id: Mapped[int] = mapped_column(ForeignKey("hubs.id"), index=True)
    status: Mapped[str] = mapped_column(String(16), default=TruckStatus.AVAILABLE, index=True)

    hub: Mapped[Hub] = relationship(back_populates="trucks")


class Order(Base):
    """طلب عميل كامل — لا يُقسَّم بين شاحنتين."""

    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(96))
    hub_id: Mapped[int] = mapped_column(ForeignKey("hubs.id"), index=True)
    pallet_count: Mapped[int] = mapped_column(Integer)
    priority: Mapped[int] = mapped_column(Integer, default=3)   # 1 عالية .. 3 عادية
    ship_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(16), default=OrderStatus.READY, index=True)

    # يُملأ عندما لا تجد الخوارزمية تركيبة تتسع للطلب في الخطة الحالية
    left_out_reason: Mapped[str | None] = mapped_column(String(32))
    left_out_plan_id: Mapped[int | None] = mapped_column(ForeignKey("plans.id"))

    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    hub: Mapped[Hub] = relationship(back_populates="orders")


class Plan(Base):
    """خطة توزيع لمجموعة طلبات متجهة إلى الـ Hub نفسه."""

    __tablename__ = "plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    hub_id: Mapped[int] = mapped_column(ForeignKey("hubs.id"), index=True)
    status: Mapped[str] = mapped_column(String(16), default=PlanStatus.PROCESSING, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    trucks_used: Mapped[int] = mapped_column(Integer, default=0)
    orders_count: Mapped[int] = mapped_column(Integer, default=0)
    loaded_pallets: Mapped[int] = mapped_column(Integer, default=0)
    capacity_pallets: Mapped[int] = mapped_column(Integer, default=0)
    utilization: Mapped[float] = mapped_column(Float, default=0.0)   # %
    split_orders: Mapped[int] = mapped_column(Integer, default=0)    # صفر دائمًا
    left_out_count: Mapped[int] = mapped_column(Integer, default=0)
    note: Mapped[str] = mapped_column(Text, default="")

    hub: Mapped[Hub] = relationship()
    loads: Mapped[list["PlanTruck"]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", order_by="PlanTruck.sequence"
    )

    @property
    def remaining_pallets(self) -> int:
        return self.capacity_pallets - self.loaded_pallets


class PlanTruck(Base):
    """شاحنة داخل الخطة مع التركيبة المختارة من الطلبات الكاملة."""

    __tablename__ = "plan_trucks"

    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"), index=True)
    truck_id: Mapped[int] = mapped_column(ForeignKey("trucks.id"), index=True)
    sequence: Mapped[int] = mapped_column(Integer, default=1)

    capacity_pallets: Mapped[int] = mapped_column(Integer)
    loaded_pallets: Mapped[int] = mapped_column(Integer, default=0)
    remaining_pallets: Mapped[int] = mapped_column(Integer, default=0)
    utilization: Mapped[float] = mapped_column(Float, default=0.0)   # %
    orders_count: Mapped[int] = mapped_column(Integer, default=0)
    split_orders: Mapped[int] = mapped_column(Integer, default=0)    # صفر دائمًا

    plan: Mapped[Plan] = relationship(back_populates="loads")
    truck: Mapped[Truck] = relationship()
    items: Mapped[list["PlanOrder"]] = relationship(
        back_populates="load", cascade="all, delete-orphan", order_by="PlanOrder.sequence"
    )


class PlanOrder(Base):
    """طلب كامل مخصص لشاحنة داخل الخطة."""

    __tablename__ = "plan_orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    load_id: Mapped[int] = mapped_column(ForeignKey("plan_trucks.id"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    sequence: Mapped[int] = mapped_column(Integer, default=1)
    pallet_count: Mapped[int] = mapped_column(Integer)

    load: Mapped[PlanTruck] = relationship(back_populates="items")
    order: Mapped[Order] = relationship()

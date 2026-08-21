"""خطة توزيع الشاحنات والمحاكاة الرقمية."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.serializers import load_brief, pallet_grid, plan_brief
from app.db import get_db
from app.engine.planner import latest_plan
from app.models import Plan

router = APIRouter(prefix="/api", tags=["plans"])


def get_plan_or_404(db: Session, code: str) -> Plan:
    plan = db.scalar(select(Plan).where(Plan.code == code))
    if plan is None:
        raise HTTPException(status_code=404, detail="الخطة غير موجودة")
    return plan


def build_plan_detail(db: Session, plan: Plan) -> dict:
    return {"plan": plan_brief(plan), "loads": [load_brief(load) for load in plan.loads]}


def build_twin(db: Session, plan: Plan) -> dict:
    """شبكة خانات الطبليات لكل شاحنة في الخطة."""
    return {
        "plan": plan_brief(plan),
        "trucks": [
            {**load_brief(load), "cells": pallet_grid(load)} for load in plan.loads
        ],
    }


@router.get("/plans")
def list_plans(db: Session = Depends(get_db)) -> dict:
    plans = list(db.scalars(select(Plan).order_by(Plan.created_at.desc(), Plan.id.desc())))
    return {"plans": [plan_brief(plan) for plan in plans]}


@router.get("/plans/latest")
def current_plan(db: Session = Depends(get_db)) -> dict:
    plan = latest_plan(db)
    if plan is None:
        return {"plan": None, "loads": []}
    return build_plan_detail(db, plan)


@router.get("/plans/{code}")
def plan_detail(code: str, db: Session = Depends(get_db)) -> dict:
    return build_plan_detail(db, get_plan_or_404(db, code))


@router.get("/plans/{code}/twin")
def plan_twin(code: str, db: Session = Depends(get_db)) -> dict:
    return build_twin(db, get_plan_or_404(db, code))

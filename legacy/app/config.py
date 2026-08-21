"""إعدادات تشغيل النظام."""

import os

# زمن دورة الأتمتة بالثواني: سحب الطلبات الجاهزة ثم تشغيل التحسين
PLANNING_INTERVAL_SECONDS = int(os.environ.get("FLOW_INTERVAL", "30"))

# تشغيل مولّد الطلبات الذي يحاكي نظام الطلبات الخارجي
GENERATE_ORDERS = os.environ.get("FLOW_GENERATE_ORDERS", "1") == "1"

# إيقاف حلقة الأتمتة (تستخدمه الاختبارات)
DISABLE_AUTOMATION = os.environ.get("FLOW_DISABLE_AUTOMATION") == "1"

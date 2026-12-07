"""Payment receipt (PDF) for one booking.

The same PDF is downloaded by the customer (Profile → Bookings → Receipt) and by
the team (admin Bookings). It shows what the trip cost, every payment made
(advance, balance, cash/UPI) and any refund.

Business details printed on it (name, address, GSTIN…) are edited in
admin → Settings → Receipt details and kept in site_settings["receipt"].
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from fpdf import FPDF
from sqlalchemy.orm import Session

from authentication.model.model import User
from event.model.model import Event
from part_payment.model import SiteSetting
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from schedule.model.model import EventSchedule
from seat_alerts.email import display_title

IST = timezone(timedelta(hours=5, minutes=30))
KEY = "receipt"
HERE = os.path.dirname(__file__)
PAID_STATUSES = {"SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"}

DEFAULTS = {
    "business_name": "Living The Adventure",
    "address": "Benkar Nagar, Dhayari, Pune, Maharashtra 411041",
    "phone": "+91 93077 85807",
    "email": "info@livingtheadventure.in",
    "gstin": "",
    "note": "",
}
LIMITS = {"business_name": 80, "address": 200, "phone": 30, "email": 80, "gstin": 15, "note": 300}

METHODS = {
    None: "Online (Razorpay)",
    "": "Online (Razorpay)",
    "ONLINE": "Online (Razorpay)",
    "CASH": "Cash",
    "UPI": "UPI",
    "BANK_TRANSFER": "Bank transfer",
    "OTHER": "Other",
}


# ---------- settings ----------

def get_settings(db: Session) -> dict:
    row = db.get(SiteSetting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    return {k: str(value.get(k) if value.get(k) is not None else d).strip() for k, d in DEFAULTS.items()}


def save_settings(db: Session, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, KEY)
    if not row:
        row = SiteSetting(key=KEY)
        db.add(row)
    current = get_settings(db)
    for k in DEFAULTS:
        if k in values and values[k] is not None:
            current[k] = str(values[k]).strip()[: LIMITS[k]]
    current["gstin"] = current["gstin"].upper()
    row.value = current
    row.updated_by = by
    db.commit()
    return get_settings(db)


# ---------- data ----------

def receipt_number(booking: Booking) -> str:
    return f"LTA-{int(booking.id):06d}"


def _ist(value) -> Optional[datetime]:
    """Server times are naive UTC; schedule times are text in India time."""
    if not value:
        return None
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        return value.astimezone(IST) if value.tzinfo else value.replace(tzinfo=IST)
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(IST)


def _day(value) -> str:
    d = _ist(value)
    return d.strftime("%d %b %Y").lstrip("0") if d else "-"


def _day_time(value) -> str:
    d = _ist(value)
    return (d.strftime("%d %b %Y, %I:%M %p").lstrip("0").replace(", 0", ", ")) if d else "-"


def money(amount) -> str:
    value = round(float(amount or 0), 2)
    whole = int(value)
    s = str(abs(whole))
    if len(s) > 3:  # Indian grouping: 1,23,456
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups + [tail])
    paise = round(abs(value) - abs(whole), 2)
    out = f"₹{s}" + (f".{int(round(paise * 100)):02d}" if paise else "")
    return f"-{out}" if value < 0 else out


def is_paid(payment: Optional[Payment]) -> bool:
    return bool(payment and payment.payment_status in PAID_STATUSES and float(payment.amount_paid or 0) > 0)


def receipt_data(db: Session, booking: Booking, payment: Optional[Payment] = None) -> dict:
    payment = payment or db.query(Payment).filter(Payment.booking_id == booking.booking_id).order_by(Payment.id.desc()).first()
    user = db.query(User).filter(User.user_id == booking.user_id).first()
    event = db.query(Event).filter(Event.event_id == booking.event_id).first()
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    sd = (schedule.schedule_data if schedule else {}) or {}
    basic = sd.get("basic_details", {}) or {}
    pickup = next((p for p in (sd.get("pickups") or []) if str(p.get("pickup_uuid")) == str(booking.pickup_uuid)), {}) or {}

    people = int(booking.number_of_people or 1)
    lines = [(f"{money(booking.price_per_person)} × {people} {'person' if people == 1 else 'people'}", float(booking.subtotal or 0))]
    if float(booking.discount_amount or 0) > 0:
        lines.append((booking.discount_label or "Group discount", -float(booking.discount_amount)))
    if float(booking.coupon_discount or 0) > 0:
        lines.append((f"Coupon {booking.coupon_code or ''}".strip(), -float(booking.coupon_discount)))

    total = float(booking.final_amount or 0)
    payments = []
    paid_total = float(payment.amount_paid or 0) if is_paid(payment) else 0.0
    if paid_total:
        balance_paid = float(payment.balance_amount or 0) if payment.balance_paid_at else 0.0
        first = round(paid_total - balance_paid, 2)
        payments.append({
            "label": "Advance" if booking.payment_plan == "PART" else "Payment",
            "date": _day_time(payment.paid_at or payment.created_at),
            "method": METHODS.get((payment.payment_method or "").upper(), payment.payment_method or "Other"),
            "ref": payment.razorpay_payment_id or "",
            "amount": first,
        })
        if balance_paid:
            payments.append({
                "label": "Balance",
                "date": _day_time(payment.balance_paid_at),
                "method": METHODS.get((payment.balance_method or "ONLINE").upper(), payment.balance_method),
                "ref": payment.balance_payment_id or "",
                "amount": balance_paid,
            })
    refunded = float(payment.refunded_amount or 0) if payment else 0.0
    cancelled = booking.booking_status == "CANCELLED"
    due = round(total - paid_total, 2) if not cancelled else 0.0

    name = " ".join(p for p in ((user.first_name if user else None), (user.last_name if user else None)) if p) or "Customer"
    return {
        "number": receipt_number(booking),
        "issued": datetime.now(IST).strftime("%d %b %Y").lstrip("0"),
        "booking_ref": str(booking.booking_id).split("-")[0].upper(),
        "booking_id": str(booking.booking_id),
        "booked_on": _day(booking.created_at),
        "status": "Cancelled" if cancelled else ("Confirmed" if booking.booking_status == "CONFIRMED" else booking.booking_status.title()),
        "customer": {"name": name, "phone": (user.phone if user else "") or "", "email": (user.email if user else "") or ""},
        "trip": {
            "title": display_title(event.title) if event else "Trip",
            "start": _day_time(basic.get("start_datetime")),
            "end": _day_time(basic.get("end_datetime")),
            "pickup": ", ".join(p for p in (pickup.get("pickup_point"), pickup.get("city_name")) if p) or "-",
            "people": people,
        },
        "lines": lines,
        "total": total,
        "payments": payments,
        "paid": paid_total,
        "due": due if due > 0.5 else 0.0,
        "due_by": _day(booking.balance_due_by.isoformat()) if (booking.balance_due_by and due > 0.5) else None,
        "refunded": refunded,
        "refunded_on": _day(payment.refunded_at) if refunded and payment else None,
        "business": get_settings(db),
    }


# ---------- PDF ----------

INK = (17, 24, 39)
BODY = (75, 85, 99)
MUTED = (120, 128, 140)
LINE = (226, 230, 236)
BRAND = (15, 61, 145)
GREEN = (21, 128, 61)
RED = (180, 35, 24)


class _Receipt(FPDF):
    def __init__(self, business: dict):
        super().__init__(format="A4", unit="mm")
        self.business = business
        fonts = os.path.join(HERE, "fonts")
        # Noto Sans (SIL OFL), Latin + Latin-ext merged so ₹ is in the same font.
        self.add_font("Noto", "", os.path.join(fonts, "NotoSans-400.ttf"))
        self.add_font("Noto", "B", os.path.join(fonts, "NotoSans-700.ttf"))
        self.set_margins(16, 16, 16)
        self.set_auto_page_break(True, 22)
        self.set_title("Payment receipt")
        self.set_author(business["business_name"])
        self.set_creator(business["business_name"])

    def footer(self):
        self.set_y(-16)
        self.set_font("Noto", "", 7.5)
        self.set_text_color(*MUTED)
        self.cell(0, 4, "This is a computer-generated receipt and needs no signature.", align="C", new_x="LMARGIN", new_y="NEXT")
        contact = "  ·  ".join(p for p in (self.business["phone"], self.business["email"], "livingtheadventure.in") if p)
        self.cell(0, 4, contact, align="C")


def _clean(text) -> str:
    # Drop emoji and other characters the font can't draw.
    return "".join(ch for ch in str(text or "") if ch in "\n" or (32 <= ord(ch) <= 0x24F) or 0x2000 <= ord(ch) <= 0x20CF or ch == "×").strip()


def build_pdf(data: dict) -> bytes:
    b = data["business"]
    pdf = _Receipt(b)
    pdf.add_page()
    W = pdf.epw
    L = pdf.l_margin

    # Header: the website's logo (infinity mark + name) and address on the left, title on the right.
    top = pdf.get_y()
    mark = os.path.join(HERE, "brand-mark.svg")
    if os.path.exists(mark):
        pdf.image(mark, x=L, y=top, w=14, h=14)
    pdf.set_xy(L + 17, top + 1.2)
    pdf.set_font("Noto", "B", 15)
    pdf.set_text_color(11, 36, 99)  # #0B2463
    pdf.cell(60, 6.5, "Living", new_x="LEFT", new_y="NEXT")
    pdf.set_font("Noto", "", 9.5)
    pdf.set_text_color(30, 79, 180)  # #1E4FB4
    pdf.cell(60, 5, "the Adventure", new_x="LEFT", new_y="NEXT")
    pdf.set_xy(L, top + 17)
    name = _clean(b["business_name"])
    if name and name.lower() != "living the adventure":
        pdf.set_font("Noto", "B", 9)
        pdf.set_text_color(*INK)
        pdf.cell(100, 4.5, name, new_x="LEFT", new_y="NEXT")
    pdf.set_font("Noto", "", 8)
    pdf.set_text_color(*BODY)
    pdf.multi_cell(100, 4, _clean(b["address"]), new_x="LEFT", new_y="NEXT")
    if b["gstin"]:
        pdf.cell(100, 4, f"GSTIN: {_clean(b['gstin'])}", new_x="LEFT", new_y="NEXT")
    left_bottom = pdf.get_y()

    pdf.set_xy(L + W - 70, top)
    pdf.set_font("Noto", "B", 17)
    pdf.set_text_color(*BRAND)
    pdf.cell(70, 8, "Payment receipt", align="R", new_x="LEFT", new_y="NEXT")
    pdf.set_font("Noto", "", 8.5)
    pdf.set_text_color(*BODY)
    for label, value in (("Receipt no.", data["number"]), ("Date", data["issued"]), ("Booking ref", data["booking_ref"])):
        pdf.set_x(L + W - 70)
        pdf.cell(32, 4.8, label, align="R")
        pdf.set_font("Noto", "B", 8.5)
        pdf.set_text_color(*INK)
        pdf.cell(38, 4.8, value, align="R", new_x="LEFT", new_y="NEXT")
        pdf.set_font("Noto", "", 8.5)
        pdf.set_text_color(*BODY)
    pdf.set_y(max(left_bottom, pdf.get_y(), top + 18) + 6)
    _rule(pdf)

    # Billed to + trip, two columns.
    y = pdf.get_y() + 4
    col = (W - 8) / 2
    c = data["customer"]
    t = data["trip"]
    _block(pdf, L, y, col, "Billed to", [c["name"], c["phone"], c["email"]])
    _block(pdf, L + col + 8, y, col, "Trip", [
        t["title"],
        f"{t['start']}  to  {t['end']}" if t["end"] != "-" else t["start"],
        f"Pickup: {t['pickup']}",
        f"Travellers: {t['people']}  ·  Booked on {data['booked_on']}",
    ], bold_first=True)
    pdf.set_y(max(pdf.get_y(), y) + 5)

    # Charges.
    _heading(pdf, "Charges")
    for label, amount in data["lines"]:
        _row(pdf, label, money(amount))
    _rule(pdf, 1)
    _row(pdf, "Total", money(data["total"]), bold=True, size=10.5)
    pdf.ln(4)

    # Payments.
    _heading(pdf, "Payments received")
    if data["payments"]:
        for p in data["payments"]:
            sub = "  ·  ".join(x for x in (p["date"], p["method"], p["ref"]) if x)
            _row(pdf, p["label"], money(p["amount"]), sub=sub)
    else:
        _row(pdf, "No payment yet", money(0))
    _rule(pdf, 1)
    _row(pdf, "Total paid", money(data["paid"]), bold=True, size=10.5, color=GREEN)
    if data["due"]:
        _row(pdf, f"Balance due{' by ' + data['due_by'] if data['due_by'] else ''}", money(data["due"]), bold=True, color=RED)
    if data["refunded"]:
        _row(pdf, f"Refunded{' on ' + data['refunded_on'] if data['refunded_on'] else ''}", f"-{money(data['refunded'])}", bold=True, color=RED)
    pdf.ln(4)

    # Status line.
    pdf.set_font("Noto", "B", 9)
    pdf.set_text_color(*(RED if data["status"] == "Cancelled" else GREEN))
    pdf.cell(W, 5, f"Booking status: {data['status']}", new_x="LMARGIN", new_y="NEXT")
    if b["note"]:
        pdf.ln(2)
        pdf.set_font("Noto", "", 8)
        pdf.set_text_color(*BODY)
        pdf.multi_cell(W, 4, _clean(b["note"]))
    return bytes(pdf.output())


def _rule(pdf: FPDF, gap: float = 0):
    pdf.ln(gap)
    pdf.set_draw_color(*LINE)
    pdf.set_line_width(0.3)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + pdf.epw, pdf.get_y())
    pdf.ln(gap)


def _heading(pdf: FPDF, text: str):
    pdf.set_font("Noto", "B", 8)
    pdf.set_text_color(*MUTED)
    pdf.cell(pdf.epw, 6, text.upper(), new_x="LMARGIN", new_y="NEXT")
    _rule(pdf)
    pdf.ln(1)


def _row(pdf: FPDF, label: str, amount: str, bold=False, size=9.5, color=INK, sub: str = ""):
    W = pdf.epw
    pdf.set_font("Noto", "B" if bold else "", size)
    pdf.set_text_color(*(color if bold else INK))
    y = pdf.get_y()
    pdf.multi_cell(W - 40, 5.6, _clean(label), new_x="RIGHT", new_y="TOP")
    pdf.set_xy(pdf.l_margin + W - 40, y)
    pdf.set_text_color(*color)
    pdf.cell(40, 5.6, amount, align="R", new_x="LMARGIN", new_y="NEXT")
    if sub:
        pdf.set_font("Noto", "", 7.5)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(W - 40, 4, _clean(sub), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(0.8)


def _block(pdf: FPDF, x: float, y: float, w: float, title: str, lines: list, bold_first=False):
    pdf.set_xy(x, y)
    pdf.set_font("Noto", "B", 8)
    pdf.set_text_color(*MUTED)
    pdf.cell(w, 5, title.upper(), new_x="LEFT", new_y="NEXT")
    for i, line in enumerate(l for l in lines if l):
        first = i == 0
        pdf.set_font("Noto", "B" if first else "", 9.5 if first else 8.5)
        pdf.set_text_color(*(INK if first else BODY))
        pdf.set_x(x)
        pdf.multi_cell(w, 4.8 if not first else 5.4, _clean(line), new_x="LEFT", new_y="NEXT")


def filename(data: dict) -> str:
    return f"Receipt-{data['number']}.pdf"

"""Confirms bookings that were paid but still show as unpaid.

The website hears about a payment from the customer's own phone. If they close the
page too early, lose their connection, or that message is refused, Razorpay has the
money but the booking stays unpaid. Every 5 minutes AWS runs this (infra/stack.yaml):
it asks Razorpay about recent unpaid bookings and confirms the ones that were paid.

It only reads from Razorpay. It never charges or refunds anyone.
"""
import logging

from sqlalchemy import text
from sqlalchemy.orm import Session

from authentication.model.model import User
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.razorpay_client import get_razorpay_client
from payment.service.service import confirm_paid_booking, first_amount_paise

logger = logging.getLogger(__name__)

UNPAID = ("PENDING", "FAILED")
LIMIT = 40  # bookings asked about per run, newest first


def paid_in_full(items, order_id: str, paise: int) -> dict | None:
    """The payment that covers this order: received, the exact amount, nothing refunded."""
    return next((p for p in items or [] if p.get("status") == "captured" and p.get("order_id") == order_id
                 and int(p.get("amount") or -1) == paise and not p.get("amount_refunded")), None)


def _unpaid(db: Session):
    return (
        db.query(Booking, Payment)
        .join(Payment, Payment.booking_id == Booking.booking_id)
        .filter(Booking.booking_status == "PENDING", Payment.payment_status.in_(UNPAID), Payment.razorpay_order_id.isnot(None))
    )


def settle(db: Session) -> dict:
    # Two minutes: the customer's own phone gets the first chance.
    ids = [row[0] for row in _unpaid(db)
           .filter(Booking.created_at > text("now() - interval '3 days'"), Booking.created_at < text("now() - interval '2 minutes'"))
           .order_by(Booking.id.desc()).limit(LIMIT).with_entities(Booking.id).all()]
    db.commit()
    confirmed, failed = [], 0
    client = get_razorpay_client() if ids else None
    for booking_id in ids:
        try:
            booking, payment = _unpaid(db).filter(Booking.id == booking_id).first() or (None, None)
            if not booking:
                continue
            found = paid_in_full(client.order.payments(payment.razorpay_order_id).get("items"),
                                 payment.razorpay_order_id, first_amount_paise(booking))
            if not found:
                continue
            # Read again, locked: the customer's phone may have confirmed it meanwhile.
            row = _unpaid(db).filter(Booking.id == booking_id).populate_existing().with_for_update().first()
            if not row:
                continue
            booking, payment = row
            user = db.query(User).filter(User.user_id == booking.user_id).first()
            confirm_paid_booking(db, booking, payment, user, found["id"], None)
            logger.warning("Booking %s was paid but not confirmed; confirmed now", booking.booking_id)
            confirmed.append(str(booking.booking_id))
        except Exception:  # noqa: BLE001 - one bad booking must not stop the others
            logger.exception("Couldn't settle booking number %s", booking_id)
            failed += 1
        finally:
            db.rollback()  # lets go of any lock
    return {"checked": len(ids), "confirmed": confirmed, "failed": failed}

"""Office mailbox in the admin: read and answer info@ email.

GET  /mailbox/status                         is it set up, which address
GET  /mailbox/messages?folder=inbox&page=1&q= list (newest first, 30 a page)
GET  /mailbox/messages/{folder}/{uid}         one email (marks it read)
GET  /mailbox/messages/{folder}/{uid}/files/{index}  download an attachment
POST /mailbox/messages/{folder}/{uid}/flags   {seen?, flagged?}
POST /mailbox/messages/{folder}/{uid}/move    {to: "trash" | "inbox" | "spam"}
POST /mailbox/send                            new email or reply (form data, files allowed)

Area: "mailbox" (the super admin ticks it for whoever answers email).
"""
from __future__ import annotations

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from logs.service.service import create_user_action_log
from office_mail import service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mailbox", tags=["mailbox"])
ACCESS = require_area("mailbox")

MAX_UPLOAD = 4 * 1024 * 1024  # all attachments together (Vercel takes up to ~4.5 MB a request)


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except service.MailboxError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc))
    except HTTPException:
        raise
    except Exception:
        logger.exception("Mailbox error")
        raise HTTPException(status_code=502, detail="The mail server had a problem. Please try again.")


def _folder(folder: str) -> str:
    if folder not in service.FOLDERS:
        raise HTTPException(status_code=404, detail="Unknown folder.")
    return folder


@router.get("/status")
def status(_: str = Depends(ACCESS)):
    return {"configured": service.configured(), "address": service.settings()["user"]}


@router.get("/messages")
def messages(
    folder: str = "inbox",
    page: int = Query(1, ge=1, le=500),
    q: Optional[str] = Query(None, max_length=100),
    unread: bool = False,
    _: str = Depends(ACCESS),
):
    return _run(service.list_messages, _folder(folder), page, q, unread)


@router.get("/messages/{folder}/{uid}")
def message(folder: str, uid: str, _: str = Depends(ACCESS)):
    return _run(service.get_message, _folder(folder), uid, True)


@router.get("/messages/{folder}/{uid}/files/{index}")
def attachment(folder: str, uid: str, index: int, _: str = Depends(ACCESS)):
    filename, ctype, data = _run(service.get_attachment, _folder(folder), uid, index)
    safe = filename.replace('"', "").replace("\n", " ").replace("\r", " ")
    from urllib.parse import quote
    return Response(
        content=data,
        media_type=ctype or "application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(safe)}", "Cache-Control": "private, no-store"},
    )


class FlagsIn(BaseModel):
    seen: Optional[bool] = None
    flagged: Optional[bool] = None


@router.post("/messages/{folder}/{uid}/flags")
def flags(folder: str, uid: str, body: FlagsIn, _: str = Depends(ACCESS)):
    _run(service.set_flags, _folder(folder), uid, body.seen, body.flagged)
    return {"ok": True}


class MoveIn(BaseModel):
    to: str


@router.post("/messages/{folder}/{uid}/move")
def move(folder: str, uid: str, body: MoveIn, admin_id: str = Depends(ACCESS), db: Session = Depends(get_db)):
    _run(service.move, _folder(folder), uid, _folder(body.to))
    try:
        create_user_action_log(db=db, user_id=admin_id, action="MAILBOX_MOVED", entity="MAILBOX",
                               entity_id=f"{folder}/{uid}", description=f"Moved an email from {folder} to {body.to}")
    except Exception:
        db.rollback()
    return {"ok": True}


@router.post("/send")
async def send(
    to: str = Form(...),
    subject: str = Form("", max_length=300),
    body: str = Form("", max_length=100_000),
    cc: str = Form(""),
    reply_folder: Optional[str] = Form(None),
    reply_uid: Optional[str] = Form(None),
    files: List[UploadFile] = File(default=[]),
    admin_id: str = Depends(ACCESS),
    db: Session = Depends(get_db),
):
    attached, total = [], 0
    for f in files or []:
        data = await f.read()
        total += len(data)
        if total > MAX_UPLOAD:
            raise HTTPException(status_code=413, detail="Attachments are too big (4 MB in total at most).")
        attached.append((f.filename or "file", f.content_type or "application/octet-stream", data))
    result = _run(
        service.send,
        [to], [cc] if cc else [], subject, body,
        _folder(reply_folder) if reply_uid else None,
        reply_uid,
        attached,
    )
    try:
        create_user_action_log(
            db=db, user_id=admin_id, action="MAILBOX_SENT", entity="MAILBOX",
            entity_id=None,
            description=f"Sent email '{result['subject']}' to {', '.join(result['sent_to'])}",
        )
    except Exception:
        db.rollback()
    return result

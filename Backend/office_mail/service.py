"""The office mailbox (info@livingtheadventure.in, hosted on Hostinger).

Reads mail over IMAP and sends over SMTP with the mailbox's own login, so
everything stays in the real mailbox: webmail and phone apps see the same
messages, read marks and sent replies.

Settings (AWS parameters under /lta/api / Backend/.env):
    MAILBOX_USER       info@livingtheadventure.in
    MAILBOX_PASS       the mailbox password (set it yourself; never in the code)
    MAILBOX_IMAP_HOST  imap.hostinger.com  (port MAILBOX_IMAP_PORT, 993)
    MAILBOX_SMTP_HOST  smtp.hostinger.com  (port MAILBOX_SMTP_PORT, 465)
    MAILBOX_NAME       Living The Adventure  (the "From" name)
"""
from __future__ import annotations

import html as html_lib
import imaplib
import os
import re
import smtplib
import ssl
import time
from contextlib import contextmanager
from email import message_from_bytes, policy
from email.header import decode_header, make_header
from email.message import EmailMessage, Message
from email.utils import formataddr, getaddresses, make_msgid, parsedate_to_datetime

DEFAULT_ADDRESS = "info@livingtheadventure.in"
PAGE_SIZE = 30
TIMEOUT = 12

# Folder keys the admin shows -> IMAP special-use flag to find them by.
FOLDERS = {
    "inbox": None,
    "sent": "\\Sent",
    "drafts": "\\Drafts",
    "spam": "\\Junk",
    "trash": "\\Trash",
}
# Common names, if the server doesn't mark special folders.
FALLBACK_NAMES = {
    "sent": ["INBOX.Sent", "Sent", "Sent Items", "Sent Messages"],
    "drafts": ["INBOX.Drafts", "Drafts"],
    "spam": ["INBOX.Junk", "INBOX.Spam", "Junk", "Spam"],
    "trash": ["INBOX.Trash", "Trash", "Deleted Items", "Deleted Messages"],
}


class MailboxError(Exception):
    """Something the admin should read, e.g. wrong password or server down."""
    status = 502


class MailboxInputError(MailboxError):
    """A problem with what was asked (bad address, email not found)."""
    status = 400


def settings() -> dict:
    user = (os.getenv("MAILBOX_USER") or DEFAULT_ADDRESS).strip()
    return {
        "user": user,
        "password": os.getenv("MAILBOX_PASS", ""),
        "imap_host": os.getenv("MAILBOX_IMAP_HOST", "imap.hostinger.com"),
        "imap_port": int(os.getenv("MAILBOX_IMAP_PORT", "993")),
        "smtp_host": os.getenv("MAILBOX_SMTP_HOST", "smtp.hostinger.com"),
        "smtp_port": int(os.getenv("MAILBOX_SMTP_PORT", "465")),
        "name": os.getenv("MAILBOX_NAME", "Living The Adventure"),
    }


def configured() -> bool:
    s = settings()
    return bool(s["user"] and s["password"])


# ------------------------------------------------------------------
# Text helpers (pure: easy to test)
# ------------------------------------------------------------------

def decode_text(value) -> str:
    """A header value as plain text (handles =?utf-8?...?= encoded words)."""
    if value is None:
        return ""
    try:
        return str(make_header(decode_header(str(value)))).strip()
    except Exception:
        return str(value).strip()


def addresses(value) -> list[dict]:
    out = []
    for name, addr in getaddresses([decode_text(value)]):
        if addr or name:
            out.append({"name": name.strip(), "email": addr.strip()})
    return out


def iso_date(value) -> str | None:
    try:
        return parsedate_to_datetime(str(value)).isoformat()
    except Exception:
        return None


LIST_RE = re.compile(r'^\((?P<flags>[^)]*)\) (?P<delim>"[^"]*"|NIL) (?P<name>.+)$')


def parse_list_line(line: bytes | str) -> tuple[set[str], str] | None:
    text = line.decode("utf-8", "replace") if isinstance(line, bytes) else line
    m = LIST_RE.match(text.strip())
    if not m:
        return None
    name = m.group("name").strip()
    if name.startswith('"') and name.endswith('"'):
        name = name[1:-1].replace('\\"', '"')
    flags = {f.lower() for f in m.group("flags").split()}
    return flags, name


def pick_folders(list_lines) -> dict[str, str]:
    """Map our folder keys to the server's folder names."""
    parsed = [p for p in (parse_list_line(l) for l in list_lines or [] if l) if p]
    names = {name for _, name in parsed}
    found = {"inbox": "INBOX"}
    for key, flag in FOLDERS.items():
        if key == "inbox":
            continue
        by_flag = next((name for flags, name in parsed if flag and flag.lower() in flags), None)
        by_name = next((n for n in FALLBACK_NAMES[key] if n in names), None)
        if by_flag or by_name:
            found[key] = by_flag or by_name
    return found


def snippet(text: str, length: int = 140) -> str:
    one_line = re.sub(r"\s+", " ", text or "").strip()
    return one_line[:length] + ("…" if len(one_line) > length else "")


def html_to_text(html: str) -> str:
    text = re.sub(r"(?is)<(script|style|head)[^>]*>.*?</\1>", " ", html or "")
    text = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>|</li>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    return html_lib.unescape(text)


def _part_filename(part: Message) -> str | None:
    name = part.get_filename()
    return decode_text(name) if name else None


def read_message(raw: bytes) -> dict:
    """Everything the admin shows for one email: headers, text, HTML, attachments."""
    msg = message_from_bytes(raw, policy=policy.default)
    text_body, html_body, files = "", "", []
    for part in msg.walk():
        if part.is_multipart():
            continue
        ctype = part.get_content_type()
        disposition = (part.get_content_disposition() or "").lower()
        filename = _part_filename(part)
        if disposition == "attachment" or (filename and ctype not in ("text/plain", "text/html")):
            payload = part.get_payload(decode=True) or b""
            files.append({
                "index": len(files),
                "filename": filename or f"attachment-{len(files) + 1}",
                "content_type": ctype,
                "size": len(payload),
                "inline_id": (part.get("Content-ID") or "").strip("<> ") or None,
            })
            continue
        try:
            content = part.get_content()
        except Exception:
            payload = part.get_payload(decode=True) or b""
            content = payload.decode(part.get_content_charset() or "utf-8", "replace")
        if ctype == "text/plain" and not text_body:
            text_body = content
        elif ctype == "text/html" and not html_body:
            html_body = content
    if not text_body and html_body:
        text_body = html_to_text(html_body)
    return {
        "subject": decode_text(msg.get("Subject")) or "(no subject)",
        "from": addresses(msg.get("From")),
        "to": addresses(msg.get("To")),
        "cc": addresses(msg.get("Cc")),
        "reply_to": addresses(msg.get("Reply-To")),
        "date": iso_date(msg.get("Date")),
        "message_id": (msg.get("Message-ID") or "").strip(),
        "references": (msg.get("References") or "").strip(),
        "text": text_body,
        "html": html_body,
        "attachments": files,
    }


def attachment_bytes(raw: bytes, index: int) -> tuple[str, str, bytes] | None:
    msg = message_from_bytes(raw, policy=policy.default)
    n = 0
    for part in msg.walk():
        if part.is_multipart():
            continue
        ctype = part.get_content_type()
        disposition = (part.get_content_disposition() or "").lower()
        filename = _part_filename(part)
        if disposition == "attachment" or (filename and ctype not in ("text/plain", "text/html")):
            if n == index:
                return filename or f"attachment-{n + 1}", ctype, part.get_payload(decode=True) or b""
            n += 1
    return None


def summary_from_header(uid: str, flags: str, header: bytes, size: int | None = None, has_files: bool = False) -> dict:
    msg = message_from_bytes(header, policy=policy.compat32)
    return {
        "uid": uid,
        "subject": decode_text(msg.get("Subject")) or "(no subject)",
        "from": addresses(msg.get("From")),
        "to": addresses(msg.get("To")),
        "date": iso_date(msg.get("Date")),
        "seen": "\\Seen" in flags,
        "flagged": "\\Flagged" in flags,
        "answered": "\\Answered" in flags,
        "has_attachments": has_files,
        "size": size,
    }


FETCH_RE = re.compile(rb"UID (\d+)")
FLAGS_RE = re.compile(rb"FLAGS \(([^)]*)\)")
SIZE_RE = re.compile(rb"RFC822\.SIZE (\d+)")
ATTACH_RE = re.compile(rb'"attachment"|\("name" ', re.I)


def parse_fetch(data) -> list[dict]:
    """Turn an IMAP FETCH (UID FLAGS RFC822.SIZE BODYSTRUCTURE BODY.PEEK[HEADER...]) reply into summaries."""
    out = []
    for item in data or []:
        if not isinstance(item, tuple) or len(item) < 2:
            continue
        meta, header = item[0], item[1]
        uid = FETCH_RE.search(meta)
        if not uid:
            continue
        flags = FLAGS_RE.search(meta)
        size = SIZE_RE.search(meta)
        out.append(summary_from_header(
            uid.group(1).decode(),
            flags.group(1).decode() if flags else "",
            header,
            int(size.group(1)) if size else None,
            bool(ATTACH_RE.search(meta)),
        ))
    return out


def search_criteria(q: str | None, unread_only: bool = False) -> list[str]:
    parts = []
    if unread_only:
        parts.append("UNSEEN")
    q = (q or "").strip().replace('"', "")
    if q:
        parts += ["OR", "OR", "FROM", f'"{q}"', "SUBJECT", f'"{q}"', "TO", f'"{q}"']
    return parts or ["ALL"]


# ------------------------------------------------------------------
# Talking to the mail server
# ------------------------------------------------------------------

@contextmanager
def imap():
    s = settings()
    if not configured():
        raise MailboxError("The mailbox isn't set up yet. Add MAILBOX_PASS to the server settings on AWS.")
    try:
        conn = imaplib.IMAP4_SSL(s["imap_host"], s["imap_port"], ssl_context=ssl.create_default_context(), timeout=TIMEOUT)
    except Exception as exc:
        raise MailboxError("Couldn't reach the mail server. Please try again in a minute.") from exc
    try:
        try:
            conn.login(s["user"], s["password"])
        except imaplib.IMAP4.error as exc:
            raise MailboxError("The mailbox password was refused. Check MAILBOX_PASS in the server settings on AWS.") from exc
        yield conn
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def _quote(name: str) -> str:
    return '"' + name.replace("\\", "\\\\").replace('"', '\\"') + '"'


_folder_cache: dict = {"at": 0.0, "map": None}


def folder_map(conn) -> dict[str, str]:
    if _folder_cache["map"] and time.time() - _folder_cache["at"] < 3600:
        return _folder_cache["map"]
    typ, data = conn.list()
    found = pick_folders(data if typ == "OK" else [])
    _folder_cache.update(at=time.time(), map=found)
    return found


def select(conn, folder_key: str, readonly: bool = True) -> str:
    folders = folder_map(conn)
    name = folders.get(folder_key)
    if not name:
        raise MailboxInputError("That folder doesn't exist in this mailbox.")
    typ, _ = conn.select(_quote(name), readonly=readonly)
    if typ != "OK":
        raise MailboxError("Couldn't open that folder.")
    return name


def list_messages(folder: str = "inbox", page: int = 1, q: str | None = None, unread_only: bool = False) -> dict:
    with imap() as conn:
        folders = folder_map(conn)
        select(conn, folder)
        typ, data = conn.uid("SEARCH", None, *search_criteria(q, unread_only))
        uids = data[0].split() if typ == "OK" and data and data[0] else []
        uids = list(reversed(uids))  # newest first
        total = len(uids)
        page = max(1, page)
        chosen = uids[(page - 1) * PAGE_SIZE: page * PAGE_SIZE]
        items = []
        if chosen:
            typ, data = conn.uid(
                "FETCH", b",".join(chosen).decode(),
                "(UID FLAGS RFC822.SIZE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])",
            )
            items = parse_fetch(data if typ == "OK" else [])
            order = {u.decode(): i for i, u in enumerate(chosen)}
            items.sort(key=lambda m: order.get(m["uid"], 0))
        return {
            "folder": folder,
            "folders": [k for k in FOLDERS if k in folders],
            "page": page,
            "page_size": PAGE_SIZE,
            "total": total,
            "messages": items,
        }


def unread_count() -> int:
    with imap() as conn:
        typ, data = conn.status("INBOX", "(UNSEEN)")
        if typ != "OK" or not data:
            return 0
        m = re.search(rb"UNSEEN (\d+)", data[0])
        return int(m.group(1)) if m else 0


def _fetch_raw(conn, uid: str) -> bytes:
    if not str(uid).isdigit():
        raise MailboxInputError("Email not found.")
    typ, data = conn.uid("FETCH", str(uid), "(BODY.PEEK[])")
    for item in data or []:
        if isinstance(item, tuple) and len(item) >= 2:
            return item[1]
    raise MailboxInputError("Email not found. It may have been moved or deleted.")


def get_message(folder: str, uid: str, mark_read: bool = True) -> dict:
    with imap() as conn:
        select(conn, folder, readonly=not mark_read)
        raw = _fetch_raw(conn, uid)
        if mark_read:
            conn.uid("STORE", str(uid), "+FLAGS.SILENT", "(\\Seen)")
        data = read_message(raw)
        data.update(uid=str(uid), folder=folder)
        return data


def get_attachment(folder: str, uid: str, index: int):
    with imap() as conn:
        select(conn, folder)
        found = attachment_bytes(_fetch_raw(conn, uid), index)
        if not found:
            raise MailboxInputError("Attachment not found.")
        return found


def set_flags(folder: str, uid: str, seen: bool | None = None, flagged: bool | None = None) -> None:
    if not str(uid).isdigit():
        raise MailboxInputError("Email not found.")
    with imap() as conn:
        select(conn, folder, readonly=False)
        if seen is not None:
            conn.uid("STORE", str(uid), "+FLAGS.SILENT" if seen else "-FLAGS.SILENT", "(\\Seen)")
        if flagged is not None:
            conn.uid("STORE", str(uid), "+FLAGS.SILENT" if flagged else "-FLAGS.SILENT", "(\\Flagged)")


def move(folder: str, uid: str, to_folder: str) -> None:
    """Move an email (e.g. to Trash, or out of Spam). Nothing is erased for good."""
    if not str(uid).isdigit():
        raise MailboxInputError("Email not found.")
    with imap() as conn:
        folders = folder_map(conn)
        target = folders.get(to_folder)
        if not target:
            raise MailboxInputError("That folder doesn't exist in this mailbox.")
        select(conn, folder, readonly=False)
        typ, _ = conn.uid("MOVE", str(uid), _quote(target))
        if typ != "OK":
            typ, _ = conn.uid("COPY", str(uid), _quote(target))
            if typ != "OK":
                raise MailboxError("Couldn't move this email.")
            conn.uid("STORE", str(uid), "+FLAGS.SILENT", "(\\Deleted)")
            try:
                conn.uid("EXPUNGE", str(uid))
            except Exception:
                conn.expunge()


def _clean_list(values) -> list[str]:
    out = []
    for v in values or []:
        for _, addr in getaddresses([v]):
            addr = addr.strip()
            if addr and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", addr) and addr.lower() not in [a.lower() for a in out]:
                out.append(addr)
    return out


def build_outgoing(to, cc, subject: str, body: str, reply_to_msg: dict | None = None, files=None) -> tuple[EmailMessage, list[str]]:
    s = settings()
    to_list, cc_list = _clean_list(to), _clean_list(cc)
    if not to_list:
        raise MailboxInputError("Add at least one valid email address in To.")
    if len(to_list) + len(cc_list) > 20:
        raise MailboxInputError("Up to 20 people per email.")
    msg = EmailMessage()
    msg["From"] = formataddr((s["name"], s["user"]))
    msg["To"] = ", ".join(to_list)
    if cc_list:
        msg["Cc"] = ", ".join(cc_list)
    msg["Subject"] = (subject or "").strip() or "(no subject)"
    msg["Message-ID"] = make_msgid(domain=s["user"].split("@")[-1])
    if reply_to_msg and reply_to_msg.get("message_id"):
        msg["In-Reply-To"] = reply_to_msg["message_id"]
        msg["References"] = (reply_to_msg.get("references", "") + " " + reply_to_msg["message_id"]).strip()
    msg.set_content(body or "")
    for name, ctype, data in files or []:
        main, _, sub = (ctype or "application/octet-stream").partition("/")
        msg.add_attachment(data, maintype=main or "application", subtype=sub or "octet-stream", filename=name)
    return msg, to_list + cc_list


def send(to, cc, subject: str, body: str, reply_folder: str | None = None, reply_uid: str | None = None, files=None) -> dict:
    s = settings()
    if not configured():
        raise MailboxError("The mailbox isn't set up yet. Add MAILBOX_PASS to the server settings on AWS.")
    original = None
    if reply_uid:
        with imap() as conn:
            select(conn, reply_folder or "inbox")
            original = read_message(_fetch_raw(conn, reply_uid))
    msg, recipients = build_outgoing(to, cc, subject, body, original, files)
    try:
        context = ssl.create_default_context()
        if s["smtp_port"] == 465:
            with smtplib.SMTP_SSL(s["smtp_host"], s["smtp_port"], context=context, timeout=TIMEOUT) as server:
                server.login(s["user"], s["password"])
                server.send_message(msg, from_addr=s["user"], to_addrs=recipients)
        else:
            with smtplib.SMTP(s["smtp_host"], s["smtp_port"], timeout=TIMEOUT) as server:
                server.starttls(context=context)
                server.login(s["user"], s["password"])
                server.send_message(msg, from_addr=s["user"], to_addrs=recipients)
    except smtplib.SMTPAuthenticationError as exc:
        raise MailboxError("The mailbox password was refused. Check MAILBOX_PASS in the server settings on AWS.") from exc
    except (smtplib.SMTPException, OSError) as exc:
        raise MailboxError("Couldn't send the email. Please try again.") from exc

    # Keep a copy in Sent (Hostinger doesn't do it for SMTP), and mark the original answered.
    try:
        with imap() as conn:
            folders = folder_map(conn)
            if folders.get("sent"):
                conn.append(_quote(folders["sent"]), "(\\Seen)", imaplib.Time2Internaldate(time.time()), msg.as_bytes())
            if reply_uid:
                select(conn, reply_folder or "inbox", readonly=False)
                conn.uid("STORE", str(reply_uid), "+FLAGS.SILENT", "(\\Answered \\Seen)")
    except Exception:
        pass  # the email went out; a missing Sent copy is not worth an error
    return {"sent_to": recipients, "subject": msg["Subject"]}

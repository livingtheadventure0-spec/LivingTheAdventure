"""Create an admin account.

Run from the Backend folder:
    python admin/api/test.py

It asks for the email and password when it runs, so no password is ever
saved in this file (this file is on GitHub).
"""
import getpass
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from admin.service.service import hash_password
from admin.model.model import Admin
from database.database import SessionLocal


def main():
    email = input("Admin email: ").strip()
    password = getpass.getpass("Admin password (not shown): ")
    if not email or len(password) < 8:
        sys.exit("Email is required and the password must be at least 8 characters.")

    db = SessionLocal()
    try:
        if db.query(Admin).filter(Admin.email == email).first():
            sys.exit("An admin with this email already exists.")
        db.add(Admin(email=email, password=hash_password(password)))
        db.commit()
        print("Admin created.")
    finally:
        db.close()


if __name__ == "__main__":
    main()

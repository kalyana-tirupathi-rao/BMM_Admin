"""Tests for the server-side sign-up code (OTP) flow.

Runs against an in-memory stand-in for the MongoDB collections, with email
sending replaced by a stub, so no database or SMTP account is needed:

    cd backend && pip install -r requirements.txt pytest httpx && pytest
"""
from __future__ import annotations

import os
import sys
from datetime import timedelta
from pathlib import Path

import pytest

os.environ["ALLOWED_ADMIN_EMAILS"] = "admin@example.com"
os.environ["SMTP_SENDER_EMAIL"] = "sender@example.com"
os.environ["SMTP_SENDER_PASSWORD"] = "app-password"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as backend  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

PASSWORD = "Str0ng!Pass"


class FakeCollection:
    def __init__(self):
        self.docs: list[dict] = []

    def _match(self, doc, flt):
        return all(doc.get(k) == v for k, v in flt.items())

    async def find_one(self, flt):
        return next((d for d in self.docs if self._match(d, flt)), None)

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def update_one(self, flt, update, upsert=False):
        doc = await self.find_one(flt)
        if doc is None:
            if not upsert:
                return
            doc = dict(flt)
            self.docs.append(doc)
        doc.update(update.get("$set", {}))
        for key, n in update.get("$inc", {}).items():
            doc[key] = doc.get(key, 0) + n

    async def delete_one(self, flt):
        doc = await self.find_one(flt)
        if doc is not None:
            self.docs.remove(doc)

    async def create_index(self, *args, **kwargs):
        return "expires_at_1"


class FakeDb:
    def __init__(self):
        self.users = FakeCollection()
        self.otp_codes = FakeCollection()


@pytest.fixture()
def env(monkeypatch):
    db = FakeDb()
    sent: list[str] = []
    monkeypatch.setattr(backend, "get_previous_db", lambda: db)
    monkeypatch.setattr(backend, "_send_otp_mail", lambda _s, _p, _to, _name, code: sent.append(code))
    # No lifespan: the test client is not used as a context manager, so no real DB connection.
    return TestClient(backend.app), db, sent


def send(client, email="admin@example.com"):
    return client.post("/api/auth/send-otp", json={"name": "Admin", "email": email})


def register(client, otp, email="admin@example.com"):
    return client.post("/api/auth/register", json={"name": "Admin", "email": email, "password": PASSWORD, "otp": otp})


def test_correct_code_creates_account_and_is_single_use(env):
    client, db, sent = env
    assert send(client).status_code == 200
    assert len(sent) == 1 and len(sent[0]) == 6 and sent[0].isdigit()
    stored = db.otp_codes.docs[0]
    assert sent[0] not in str(stored), "the plain code must never be stored"

    assert register(client, sent[0]).status_code == 200
    assert db.users.docs[0]["email"] == "admin@example.com"
    assert db.otp_codes.docs == [], "a used code is deleted"


def test_register_without_code_is_rejected(env):
    client, db, _ = env
    res = client.post("/api/auth/register", json={"name": "A", "email": "admin@example.com", "password": PASSWORD})
    assert res.status_code == 422
    assert db.users.docs == []


def test_register_without_requesting_a_code_is_rejected(env):
    client, db, _ = env
    assert register(client, "123456").status_code == 400
    assert db.users.docs == []


def test_wrong_code_is_rejected_and_counted(env):
    client, db, sent = env
    send(client)
    wrong = "000000" if sent[0] != "000000" else "111111"
    res = register(client, wrong)
    assert res.status_code == 400 and "Incorrect" in res.json()["detail"]
    assert db.otp_codes.docs[0]["attempts"] == 1
    assert db.users.docs == []


def test_too_many_wrong_codes_locks_the_code(env):
    client, db, sent = env
    send(client)
    wrong = "000000" if sent[0] != "000000" else "111111"
    for _ in range(backend.OTP_MAX_ATTEMPTS):
        register(client, wrong)
    assert register(client, sent[0]).status_code == 429, "even the right code fails once locked"
    assert db.users.docs == []


def test_expired_code_is_rejected(env):
    client, db, sent = env
    send(client)
    db.otp_codes.docs[0]["expires_at"] = backend._utcnow() - timedelta(seconds=1)
    assert register(client, sent[0]).status_code == 400
    assert db.users.docs == []


def test_resend_is_limited_to_once_a_minute(env):
    client, db, sent = env
    assert send(client).status_code == 200
    assert send(client).status_code == 429
    db.otp_codes.docs[0]["created_at"] -= backend.OTP_RESEND_AFTER
    assert send(client).status_code == 200
    assert len(sent) == 2
    assert register(client, sent[0]).status_code == 400 or sent[0] == sent[1], "only the newest code works"


def test_unlisted_email_gets_the_same_answer_but_no_email(env):
    client, db, sent = env
    listed = send(client).json()
    unlisted = send(client, "stranger@example.com").json()
    assert listed == unlisted
    assert len(sent) == 1
    assert all(d["email"] == "admin@example.com" for d in db.otp_codes.docs)


def test_email_failure_removes_the_code(env, monkeypatch):
    client, db, _ = env

    def boom(*_args):
        raise OSError("smtp down")

    monkeypatch.setattr(backend, "_send_otp_mail", boom)
    res = send(client)
    assert res.status_code == 502 and "smtp" not in res.json()["detail"].lower()
    assert db.otp_codes.docs == []

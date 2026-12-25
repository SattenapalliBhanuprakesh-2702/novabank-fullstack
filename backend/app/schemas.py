from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=150)
    phone: str = Field(..., min_length=7, max_length=20)
    password: str = Field(..., min_length=6, max_length=100)
    branch_code: str = Field(default="NB001")


class LoginRequest(BaseModel):
    email: str
    password: str


# ---------- Accounts & Admin ----------
class AccountCreate(BaseModel):
    customer_id: int = Field(..., gt=0)
    account_type: str = Field(..., pattern="^(savings|checking)$")
    initial_deposit: Decimal = Field(default=Decimal("0.00"), ge=0)


class AccountStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(active|frozen)$")


# ---------- Transactions & Transfers ----------
class AmountRequest(BaseModel):
    amount: Decimal = Field(..., gt=0)
    description: Optional[str] = Field(default="Online banking transaction", max_length=200)


class TransferRequest(BaseModel):
    from_account_id: int = Field(..., gt=0)
    to_account_id: int = Field(..., gt=0)
    amount: Decimal = Field(..., gt=0)
    description: Optional[str] = Field(default="Online transfer", max_length=200)
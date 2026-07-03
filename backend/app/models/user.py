
from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Table
from sqlalchemy.orm import relationship
from app.database import Base


user_roles = Table(
    "user_roles", Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("role_id", ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
)


class Role(Base):
    __tablename__ = "roles"
    id = Column(Integer, primary_key=True)
    name = Column(String(50), unique=True, nullable=False)   # admin / farmer / researcher
    description = Column(String(200))


class User(Base):
    __tablename__ = "users"
    id              = Column(Integer, primary_key=True)
    email           = Column(String(120), unique=True, nullable=False, index=True)
    full_name       = Column(String(120), nullable=False)
    hashed_password = Column(String(200), nullable=False)
    is_active       = Column(Boolean, default=True, nullable=False)
    phone           = Column(String(40))

    # NEW — pour le rôle "researcher"
    institut        = Column(String(160), nullable=True)

    # ════════ SYSTÈME DE CRÉDITS (Agripredict v6) ════════
    standard_remaining = Column(Integer, default=0, nullable=False)
    improved_remaining = Column(Integer, default=0, nullable=False)
    prediction_credits = Column(Integer, default=0, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    roles = relationship("Role", secondary=user_roles, lazy="joined")

    @property
    def role_names(self):
        return [r.name for r in self.roles]

    def has_role(self, role_name: str) -> bool:
        return role_name in self.role_names
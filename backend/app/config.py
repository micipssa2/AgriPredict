"""Configuration centrale chargée depuis .env"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql://agripredict:agripredict123@localhost:5432/agripredict_db"
    JWT_SECRET: str = "change-me"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440

    ADMIN_EMAIL: str = "admin@agripredict.dz"
    ADMIN_PASSWORD: str = "Admin@2026"

    FRONTEND_URL: str = "http://localhost:5173"


settings = Settings()

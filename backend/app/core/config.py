import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
ROOT_DIR = BASE_DIR.parent

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BASE_DIR / ".env")

APP_NAME = os.getenv("APP_NAME", "البيه البواب - El-Beh El-Bawab")
APP_ENV = os.getenv("APP_ENV", "development")
APP_VERSION = "4.0.0"

db_env = os.getenv("DATABASE_PATH", "backend/el_beh_el_bawab.db")
if not os.path.isabs(db_env):
    if db_env.startswith("backend/") or db_env.startswith("backend\\"):
        DB_PATH = str((ROOT_DIR / db_env).resolve())
    else:
        DB_PATH = str((BASE_DIR / db_env).resolve())
else:
    DB_PATH = db_env

DATABASE_URL = os.getenv("DATABASE_URL", "")
Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)

UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

SECRET_KEY = os.getenv("SECRET_KEY", "el-beh-el-bawab-dev-secret-change-in-prod-2026")
ACCESS_TOKEN_EXPIRE_SECONDS = int(os.getenv("ACCESS_TOKEN_EXPIRE_SECONDS", str(86400 * 7)))

N8N_ASSISTANT_WEBHOOK_URL = os.getenv("N8N_ASSISTANT_WEBHOOK_URL", "")
N8N_ASSISTANT_API_KEY = os.getenv("N8N_ASSISTANT_API_KEY", "")
N8N_ASSISTANT_TIMEOUT = float(os.getenv("N8N_ASSISTANT_TIMEOUT", "30"))

CORS_ORIGINS = [
    o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()
] or ["*"]

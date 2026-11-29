from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.core.config import APP_NAME, APP_VERSION, BASE_DIR, CORS_ORIGINS, UPLOAD_DIR
from app.core.database import init_db
from app.routers import (
    admin,
    ai_assistant,
    auth,
    buildings,
    chat,
    notifications,
    requests,
    reviews,
    wallet,
)

FRONTEND_DIR = BASE_DIR.parent / "frontend"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description="منصة البيه البواب متعددة العمارات (Multi-Tenant SaaS Local Services Marketplace)",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
if FRONTEND_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIR / "assets")), name="assets")
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "app": APP_NAME,
        "version": APP_VERSION,
        "docs": "/docs",
    }


app.include_router(auth.router)
app.include_router(buildings.router)
app.include_router(requests.router)
app.include_router(ai_assistant.router)
app.include_router(chat.router)
app.include_router(notifications.router)
app.include_router(wallet.router)
app.include_router(reviews.router)
app.include_router(admin.router)


@app.get("/", include_in_schema=False)
@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str = ""):
    if full_path.startswith("api/") or full_path.startswith("uploads/"):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = FRONTEND_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file), media_type="text/html")
    return {"message": APP_NAME, "docs": "/docs"}

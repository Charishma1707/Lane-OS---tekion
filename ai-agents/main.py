"""LaneOS AI service entry point.  Run:  uvicorn main:app --port 8000"""
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import protected, public
from utils.config import get_settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app() -> FastAPI:
    """Build the FastAPI app with CORS and the public and key-protected routers."""
    settings = get_settings()
    app = FastAPI(title="LaneOS AI Service", version="0.1.0",
                  description="Stateless agents: diagnosis, inventory, scheduling (OR-Tools), digital twin, customer, analytics, supervisor (LangGraph).")
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","), allow_methods=["*"], allow_headers=["*"])
    app.include_router(public)
    app.include_router(protected)
    return app


app = create_app()

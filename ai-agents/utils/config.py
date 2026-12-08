"""Service configuration. Every tunable lives here and comes from environment variables."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings, read from environment variables and .env."""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- AI provider (switch providers by changing only AI_PROVIDER) ---
    ai_provider: str = "gemini"  # gemini | rules
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_models: str = "gemini-3.5-flash,gemini-3-flash-preview"  # comma-separated; tried when the main model is out of quota
    ai_timeout_seconds: float = 25.0

    # --- Speech and OCR ---
    sarvam_api_key: str = ""
    sarvam_stt_model: str = "saaras:v3"
    sarvam_stt_mode: str = "translate"  # translate = English text, transcribe = original language
    sarvam_tts_model: str = "bulbul:v3"
    sarvam_tts_speaker: str = "ritu"  # a bulbul:v3 voice that supports English, Hindi and Marathi
    # Backup voice when Sarvam cannot speak (for example, out of credit). Voices: Sulafat (warm), Achird (friendly), Kore, Aoede, Puck...
    gemini_tts_model: str = "gemini-3.8-flash-tts"
    gemini_tts_voice: str = "Sulafat"
    ocr_engine: str = "vision"  # paddle | vision

    # --- Decision policy: below this confidence a person must confirm ---
    confidence_threshold: float = 0.95
    solver_time_limit_seconds: float = 5.0
    spend_approval_limit_inr: int = 15000

    # --- RAG (retrieval): see ai-agents/rag/. Every value can be changed in .env, no code edits ---
    embedding_provider: str = "hash"  # local (BGE-small) | gemini | hash (offline fallback, no download)
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    gemini_embedding_model: str = "gemini-embedding-001"
    embedding_dim: int = 384  # every embedder must produce this many numbers (BGE-small is 384)
    rag_store: str = "memory"  # memory (no database) | pgvector (Postgres with the vector extension)
    rag_database_url: str = ""  # Postgres URL for pgvector. Use the session/direct connection, not the transaction pooler
    rag_table: str = "rag_chunks"
    rag_top_k: int = 5
    rag_cache_ttl_seconds: int = 3600
    rag_knowledge_dir: str = ""  # empty = <repo>/rag (holds knowledge/ and samples/)
    redis_url: str = ""  # optional; empty = in-memory cache

    # --- Part hint for repeat problems ---
    complaint_model_path: str = ""  # empty = <repo>/aiml/complaint_model.joblib; no file = "advisor to check"

    # --- Service ---
    service_api_key: str = ""  # optional shared secret the Node backend sends as x-api-key
    cors_origins: str = "http://localhost:4000"


@lru_cache
def get_settings() -> Settings:
    return Settings()

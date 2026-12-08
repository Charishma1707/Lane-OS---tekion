"""Build (or rebuild) the RAG index from rag/knowledge and rag/samples.

Run from the ai-agents folder:   python ingest_knowledge.py
Uses the settings in ai-agents/.env (EMBEDDING_PROVIDER, RAG_STORE, RAG_DATABASE_URL ...).
"""
from api.deps import get_rag_service

if __name__ == "__main__":
    print(get_rag_service().ingest())

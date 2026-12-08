"""Retrieval-Augmented Generation (RAG): find the right passages from our manuals, then answer with citations.

Flow: loader -> chunker -> embeddings -> store (pgvector) -> retriever (hybrid + rerank + compress) -> service.
See rag/service.py for how search and answers work.
"""

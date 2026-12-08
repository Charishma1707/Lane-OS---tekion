# AI service image (FastAPI + LangGraph + OR-Tools). Build context is the repo root.
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PORT=8000
WORKDIR /app
COPY ai-agents/requirements.txt .
RUN pip install -r requirements.txt
# PaddleOCR is optional and large; build with --build-arg WITH_OCR=1 to include it.
ARG WITH_OCR=0
COPY ai-agents/requirements-ocr.txt .
RUN if [ "$WITH_OCR" = "1" ]; then pip install -r requirements-ocr.txt; fi
# Production RAG extras (BGE model, Postgres vector driver, Redis). Build with --build-arg WITH_RAG=1.
ARG WITH_RAG=0
COPY ai-agents/requirements-rag.txt .
RUN if [ "$WITH_RAG" = "1" ]; then pip install -r requirements-rag.txt; fi
COPY ai-agents .
# The knowledge base (manuals, FAQs, samples) lives outside ai-agents/ in the repo.
COPY rag /app/knowledge-base
ENV RAG_KNOWLEDGE_DIR=/app/knowledge-base
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import os,urllib.request;urllib.request.urlopen('http://localhost:'+os.environ['PORT']+'/health')"
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]

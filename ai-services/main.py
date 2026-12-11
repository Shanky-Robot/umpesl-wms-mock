"""
Cortex Base — AI Service (placeholder)

Minimal FastAPI stub. Replace with real email/PDF parsing logic later.
"""

from fastapi import FastAPI

app = FastAPI(title="Cortex Base AI Service", version="0.0.1")


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service", "version": "0.0.1"}

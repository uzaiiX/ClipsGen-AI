# clipsAI Monorepo

This repository contains the full Clips AI system across experimentation, backend APIs, and web frontend.

## Repository Structure

- `Experimantions/`: Python experiments for transcription, clip generation, and smart cropping workflows.
- `api_clipsai/`: FastAPI backend that handles upload, processing pipelines, jobs, and downloadable outputs.
- `web_clipsai/`: Next.js frontend for interacting with the Clips AI pipeline.

## Getting Started

Each sub-project is independently runnable:

1. Backend API (`api_clipsai`)
   - Create and activate a Python virtual environment.
   - Install dependencies from `requirements.txt`.
   - Configure environment values using `.env.example`.
   - Run the FastAPI server.

2. Frontend (`web_clipsai`)
   - Install dependencies with `npm install`.
   - Configure local environment values.
   - Run with `npm run dev`.

3. Experiments (`Experimantions`)
   - Create and activate a Python virtual environment.
   - Install dependencies from `requirements.txt`.
   - Run experiments directly (for example, `experiment.py`).

## Git Ignore Policy

Project-level `.gitignore` files are included at:

- repository root
- `Experimantions/`
- `api_clipsai/`
- `web_clipsai/` (already present)

These ignore files are configured to avoid committing virtual environments, secrets, generated media, and local build/runtime artifacts.

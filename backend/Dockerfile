# Backend — FastAPI (Smart PRD-Based Task Planning & Allocation)
FROM python:3.10-slim

WORKDIR /app

# Install the runtime dependency subset. The --trusted-host flags work around a
# corporate TLS-inspecting proxy that breaks SSL verification during the build;
# they affect only build-time package downloads, never runtime.
COPY requirements.docker.txt .
RUN pip install --no-cache-dir -r requirements.docker.txt \
      --trusted-host pypi.org \
      --trusted-host files.pythonhosted.org \
      --trusted-host pypi.python.org

# Application package only (tests, scripts, .env, venv excluded via .dockerignore)
COPY app ./app

# Default to the self-contained offline demo (mock SLM + mock Jira).
# Override via compose/env to point at a real LM Studio and/or Jira.
ENV USE_MOCK_SLM=true

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

# The call server, for Google Cloud Run
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
# One process: the judge's page follows a call that lives in this process's memory
CMD exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080} --log-level warning

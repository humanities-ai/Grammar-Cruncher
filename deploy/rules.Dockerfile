# The Rule Engine. Build context: services/rule-engine/
#   docker build -f deploy/rules.Dockerfile services/rule-engine
FROM python:3.12.14-slim
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir --require-hashes -r requirements.txt

COPY main.py ./
COPY rules ./rules

RUN useradd --system --no-create-home rules
USER rules
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"
CMD ["uvicorn","main:app","--no-access-log","--host","0.0.0.0","--port","8000"]

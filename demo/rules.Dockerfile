# The Rule Engine (apps/student/rule-engine). API keys arrive at runtime from
# keys.env via compose; the checkout's own .env is excluded from the image.
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py .

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

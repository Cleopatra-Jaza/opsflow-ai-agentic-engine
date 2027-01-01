"""Celery worker configuration for OpsFlow PDF RAG ingestion."""

from celery import Celery

from src.core.config import get_settings

broker_url = get_settings().celery_broker_url
result_backend = get_settings().celery_result_backend

app = Celery(
    "opsflow.worker",
    broker=broker_url,
    result_backend=result_backend,
    backend_serializer="json",
    task_acks_late=True,
    task_retry_policy={"max_retries": 3, "backoff_factor": 1},
)


if __name__ == "__main__":
    app.start()

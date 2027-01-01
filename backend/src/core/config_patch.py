p = 'backend/src/core/config.py'
s = open(p, encoding='utf-8').read()
idx = s.index('    # --- Celery ---')
new_block = '''    # --- Celery ---
    celery_broker_url: str = Field(default=get_settings().celery_broker_url)
    celery_result_backend: str = Field(default=get_settings().celery_result_backend)
    json_serializer: dict = Field(default={})
    task_acks_late: bool = Field(default=True)
    task_retry_policy: dict = Field(default={"max_retries": 3, "backoff_factor": 1})

'''
s = s[:idx] + new_block + s[idx:]
open(p, 'w', encoding='utf-8').write(s)

print('config patched')

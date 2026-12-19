ALERT_PRESETS = [
    {
        "id": "checkout-pool",
        "label": "checkout-api: Pool Exhaustion (503)",
        "service": "checkout-api",
        "severity": "SEV-1",
        "alert_text": (
            "P99 latency jumped to 9.8s on POST /v2/checkout/confirm. "
            "Logs show PgBouncer client_wait_timeout and ConnectionPoolExhausted (HTTP 503). "
            "On-call teammate is considering flushing Redis to clear lock contention."
        ),
        "hint": "Recalls Dec 5 outage, warns against flushing Redis, and applies Priya's rule.",
    },
    {
        "id": "payments-lag",
        "label": "payments-gateway: Kafka Lag + Stripe 429",
        "service": "payments-gateway",
        "severity": "SEV-1",
        "alert_text": (
            "Consumer lag on payment-settled topic passed 32,000 messages. "
            "Workers logging context deadline exceeded and Stripe API HTTP 429 Too Many Requests. "
            "HPA wants to scale replicas from 4 to 10."
        ),
        "hint": "Recalls Dec 8 incident where scaling pods worsened 429s; recommends concurrency cap.",
    },
    {
        "id": "auth-jwks",
        "label": "auth-worker: Spike in 401 InvalidSignature",
        "service": "auth-worker",
        "severity": "SEV-1",
        "alert_text": (
            "Mobile and web clients reporting 38% HTTP 401 InvalidSignature responses "
            "over the last 10 minutes. Pods show healthy HTTP /healthz probes."
        ),
        "hint": "Recalls Dec 9 Vault agent OOM (128Mi) + JWKS refresh endpoint.",
    },
    {
        "id": "notifications-cold",
        "label": "notifications-worker: New SMTP 421 Error (Live Learning)",
        "service": "notifications-worker",
        "severity": "SEV-2",
        "alert_text": (
            "Transactional email queue backing up: SMTP 421 4.7.0 Too many concurrent connections "
            "from host 10.24.8.19 after marketing batch job started."
        ),
        "hint": "Brand new service not in seed data. Resolve & teach the fix, then re-test to prove live learning.",
    },
]

# FUSE gateway in Saudi Arabia

HUMAIN's FUSE environment (`api.fuse.humainaic.com`) accepts calls only from inside Saudi Arabia
(Faris Al-Muqbil, HUMAIN, 2026-12-21). The API runs on Render in Virginia, so a direct call never
connects (`FUSE_NETWORK_ERROR:UND_ERR_CONNECT_TIMEOUT`). The fix is a small reverse proxy on a server
in Saudi Arabia that only forwards the speech call. Nothing else in Sabq goes through it.

## How the API uses it

| Env var (Render, service `sabq.org`) | Meaning |
| --- | --- |
| `FUSE_API_KEY` | HUMAIN inference key, unchanged. Still sent as `Authorization: Bearer`. |
| `FUSE_GATEWAY_URL` | `https://<gateway host>/v1/audio/speech`. Must be https; anything else is ignored. |
| `FUSE_GATEWAY_TOKEN` | Shared secret sent as `X-Sabq-Gateway-Token`; the gateway rejects calls without it. |

Unset `FUSE_GATEWAY_URL` = the API calls FUSE directly again (rollback). If the gateway is down, the
summary-audio chain falls back to the next provider as before.

## Server

- Any small Linux VM in a Saudi region (for example Google Cloud `me-central2` Dammam, e2-micro/small).
  Check its egress IP geolocates to Saudi Arabia before going further.
- A DNS name for it with TLS (Let's Encrypt via certbot, or a proxied Cloudflare record with a
  Cloudflare origin certificate).
- Firewall: allow 443 in (and 80 only for certbot); nothing else.

## nginx site (example)

```nginx
map $http_x_sabq_gateway_token $sabq_gateway_ok {
    default 0;
    "REPLACE_WITH_FUSE_GATEWAY_TOKEN" 1;
}

server {
    listen 443 ssl;
    server_name tts-gw.example.sa;
    ssl_certificate     /etc/letsencrypt/live/tts-gw.example.sa/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/tts-gw.example.sa/privkey.pem;

    client_max_body_size 64k;
    access_log off;            # bodies hold article text; keep logs out

    location = /v1/audio/speech {
        if ($sabq_gateway_ok = 0) { return 403; }
        limit_except POST { deny all; }
        proxy_set_header X-Sabq-Gateway-Token "";
        proxy_set_header Host api.fuse.humainaic.com;
        proxy_ssl_server_name on;
        proxy_ssl_name api.fuse.humainaic.com;
        proxy_read_timeout 30s;
        proxy_pass https://api.fuse.humainaic.com;
    }

    location / { return 404; }
}
```

## Check after setup

1. From the VM: `curl -sS -o /dev/null -w '%{http_code}' https://api.fuse.humainaic.com/v1/audio/speech`
   returns an HTTP code (401/405), not a timeout.
2. Without the token, the gateway returns 403.
3. Set the two env vars on Render, redeploy, then request a summary clip and check
   `X-TTS-Provider: humain` and no `HUMAIN unavailable (FUSE_...)` in the Render logs.

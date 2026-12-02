# Relatório k6 — pico (AC-70)

- Gerado em: `2026-12-02T13:02:20.327Z`
- VUs / iterações: **50**
- Fixture: `../fixtures/sample-5s.mp4` (109114 bytes), fps=1
- AUTH: `http://localhost:3001` · VIDEO: `http://localhost:3002`

## Resultado

| Métrica | Valor |
|---|---|
| COMPLETED | 50 |
| FAILED | 0 |
| stuck QUEUED/PROCESSING | 0 |
| video_final_ok rate | 100.0% |
| 100% terminal (COMPLETED\|FAILED) | SIM |
| 0 em QUEUED após drenagem | SIM |

## Como reproduzir

```bash
k6 run -e AUTH_BASE_URL=http://localhost:3001 -e VIDEO_BASE_URL=http://localhost:3002 test/load/peak.js
```

Homolog: apontar `AUTH_BASE_URL`/`VIDEO_BASE_URL` para o API Gateway.

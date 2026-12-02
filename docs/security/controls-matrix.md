# Matriz de controles (ASVS): FIAP X Video Processor

Nível: **L1 completo para o escopo** + controles **L2** selecionados (marcados com ★). A referência é o `rules/security-playbook.yaml` da spec-skills-lib.

**Revisão local F6.5** (2026-12-02): todos os controles com evidência apontada. Itens de infra AWS (V8.1 checkov/tfsec no cluster) ficam com evidência de *design* até F7/`terraform plan`.

| Controle (playbook) | Implementação | Onde | Verificação | Status | Evidência |
|---|---|---|---|---|---|
| V1.1 SDLC seguro | Threat model, gate de segurança no CI, ADRs | docs, CI | Revisão em PR | ✅ | `docs/security/threat-model.md`; `scripts/security-gate.sh`; ADRs 001–015 |
| V1.2 Requisitos de segurança documentados | RNF-06/07, este documento | `requirements/` | Gate requirements-quality | ✅ | `docs/requirements/requirements.md` (RNF-06/07); esta matriz |
| ★ V1.4 Threat model | [threat-model.md](threat-model.md) | docs | Gate security-review | ✅ | `docs/security/threat-model.md` (T-01..T-13) |
| V2.1 Validação de entrada nas bordas | DTOs com zod (HTTP), zod (mensagens), config zod | todos | Testes unitários (AC-20) | ✅ | `create-video.int-spec.ts` (AC-20); `env.ts` zod; contracts zod |
| V2.4 Output encoding | JSON do framework; `fileName` escapado no e-mail | video, notification | Teste do template | ✅ | `failure-email-template.spec.ts` (escape/strip CR/LF) |
| ★ V2.5 Queries parametrizadas | Prisma; `$queryRaw` só tagged | todos | Lint `no-restricted-syntax` p/ `$queryRawUnsafe` | ✅ | Uso tagged em `advisory-lock.ts` / outbox; regra ESLint no `eslint.config.mjs`; zero `$queryRawUnsafe` no código |
| V3.1 Autenticação básica | E-mail e senha ≥ 12, argon2id, top-10k | auth | AC-10..12 | ✅ | `password.spec.ts`; `login.int-spec.ts` (AC-12); BDD/Postman register/login |
| ★ V3.x Gestão de sessão | Access 15 min, refresh rotativo, reuso, idle 60 min, absoluto 8 h, logout | auth + Redis | AC-14..18 | ✅ | Integration auth refresh/reuse; feature `@ac-14`..`@ac-18` (TTL curto via env) |
| V4.1 Controle de acesso | JWT em `/videos*`; filtro `userId` | gateway, video | AC-13, AC-80 | ✅ | `videos-auth.int-spec.ts`; feature `@ac-80`; Postman download IDOR path |
| ★ V4.2 Negar por padrão | Guard global + `@Public` | auth, video | Teste que varre as rotas | ✅ | `public-routes.spec.ts` (auth); `jwt-auth.guard.spec.ts` |
| V6.1 Sem segredos no código | gitleaks, `.env` fora do git, SM/K8s | todos | security-gate | ✅ | `bash scripts/security-gate.sh` → OK; `.gitignore` + `.env*.example` |
| V7.1 Lockfiles e audit | `yarn.lock`, `yarn npm audit --severity high` | CI | Job audit | ✅ | `security-gate.sh` (audit production); CI quality nos 4 serviços |
| V10.1 Logs sem segredos e PII | Redaction pino | todos | Teste de redaction | ✅ | `redact.spec.ts` (auth e video) |
| ★ V8.1 Dados em repouso e em trânsito | RDS SSL, ElastiCache TLS, S3 SSE+SecureTransport, SQS/SNS SSE, KMS | infra | checkov / tfsec | 🟡 design | ADR-007/008/013; validação checkov no `terraform plan` (F7) |
| ★ V14.1 Headers e transporte | HTTPS gateway, `helmet`, sem CORS | gateway, serviços | Smoke | ✅ local | `helmet()` em `main.ts` (auth/video); HTTPS gateway em F8; Postman/Newman local |
| Rate limiting de auth | Redis fail-closed + `x-client-ip` | auth, gateway | AC-12 | ✅ | `login.int-spec.ts` (6ª → 429); Redis down → 503 |
| Header injection | `Content-Disposition` sanitizado + RFC 5987 | video | Unit | ✅ | `download-filename.spec.ts` |
| Fail-secure de auth | Redis/JWKS indisponível → 503 | auth, video | Int Redis parado | ✅ | `login.int-spec` / guard specs (503 fail-closed) |
| Containers | non-root, rootfs RO, Trivy | todos | Job image | ✅ | Dockerfile `USER 10001`; CI Trivy (ex.: notification [46679350096](https://github.com/dinhogt/fiapx-notification-service/actions/runs/46679350096)) |
| Execução de processo externo | `spawn` com array, timeout, limites | worker | Unit args | ✅ | `media-args.spec.ts`; `process-executor.spec.ts` |

**Fora do escopo (justificado):** SBOM (`sbom_required: false` em mvp), MFA, verificação de e-mail, WAF (o throttling do gateway cobre a demo).

## Checklist de release (security playbook)
- [x] Threat model atualizado se uma fronteira mudou — sem mudança de fronteira nesta revisão; TM vigente
- [x] Audit sem high/critical em aberto — `yarn npm audit --severity high --environment production` no security-gate
- [x] Nenhum segredo no diff (gitleaks verde) — `gitleaks detect` no security-gate + pré-commit de sessão
- [x] Gate de segurança do CI verde nos serviços — evidências em `docs/historico.md` (ex.: notification 46679350096; e2e video 46883998682)

## Como revalidar localmente
```bash
cd fiapx-repos/fiapx-video-service
bash scripts/security-gate.sh
yarn lint
# auth
cd ../fiapx-auth-service && yarn test src/interfaces/http/public-routes.spec.ts src/infrastructure/observability/redact.spec.ts
```

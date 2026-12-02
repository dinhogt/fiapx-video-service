# Revisão de segurança local (F6.5)

Data: **2026-12-02**

## Escopo
Rodar a checklist de [`docs/security/controls-matrix.md`](../security/controls-matrix.md) e apontar evidência por controle (ASVS L1 + L2 selecionados).

## Resultado
| Item | Resultado |
|---|---|
| Controles com evidência | **20/20** (V8.1 = design até F7 checkov) |
| Checklist de release | **4/4** marcados |
| `bash scripts/security-gate.sh` | OK (gitleaks + audit production; allowlist `.env*.example`) |

## Pendência conhecida (não bloqueia F6.5)
- **V8.1 / checkov em homolog:** evidência completa após `terraform plan/apply` (F7). Design documentado em ADR-007/008/013.
- **F0.3 Sonar token:** quality gate Sonar ainda skipped sem `SONAR_TOKEN`.

## Comandos de revalidação
Ver seção final de `controls-matrix.md`.

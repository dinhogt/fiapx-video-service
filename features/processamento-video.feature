# language: pt
Funcionalidade: Processamento de vídeo ponta a ponta
  Como usuário da FIAP X
  Quero cadastrar, autenticar, enviar vídeos e receber frames
  Para validar os critérios de aceite AC-10..18, 20..23, 30, 40, 50, 51, 60 e 80

  @infra
  Cenário: Infraestrutura local responde (pré-requisito do make e2e)
    Dado que a infraestrutura local está disponível

  @depende-apps @ac-10
  Cenário: AC-10 cadastro com e-mail novo
    Dado um usuário "Alice" ainda não cadastrado
    Quando o usuário "Alice" se cadastra com senha válida
    Então a resposta HTTP deve ter status 201
    E a resposta não deve conter o campo "password"

  @depende-apps @ac-11
  Cenário: AC-11 e-mail duplicado retorna 409
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" tenta cadastrar o mesmo e-mail novamente
    Então a resposta HTTP deve ter status 409

  @depende-apps @ac-12
  Cenário: AC-12 credenciais inválidas e rate limit
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" falha o login 5 vezes em sequência
    Então a resposta HTTP deve ter status 401
    Quando o usuário "Alice" tenta login com senha incorreta no mesmo IP
    Então a resposta HTTP deve ter status 429

  @depende-apps @ac-13
  Cenário: AC-13 token ausente ou inválido em /videos
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" chama "/videos" sem token
    Então a resposta HTTP deve ter status 401
    Quando o usuário "Alice" chama "/videos" com token de assinatura inválida
    Então a resposta HTTP deve ter status 401

  @depende-apps @ac-14
  Cenário: AC-14 refresh rotaciona o par de tokens
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" renova o refresh token
    Então a resposta HTTP deve ter status 200
    E o usuário "Alice" deve possuir um novo par de tokens

  @depende-apps @ac-15
  Cenário: AC-15 reuso de refresh revoga a sessão
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" renova o refresh token
    E o usuário "Alice" reapresenta o refresh token anterior
    Então a resposta HTTP deve ter status 401

  @depende-apps @depende-ttl-curto @ac-16
  Cenário: AC-16 idle/absolute TTL invalida o refresh
    # Requer E2E_SHORT_TTL_READY=1 e E2E_IDLE_TTL_WAIT_SECONDS / E2E_ABSOLUTE_TTL_WAIT_SECONDS
    Dado um usuário "Alice" cadastrado e autenticado
    Quando eu aguardo a expiração configurada em "E2E_IDLE_TTL_WAIT_SECONDS"
    E o usuário "Alice" renova o refresh token
    Então a resposta HTTP deve ter status 401

  @depende-apps @ac-17
  Cenário: AC-17 logout revoga o access token em /videos
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" faz logout
    Então a resposta HTTP deve ter status 204
    Quando o usuário "Alice" chama "/videos" com o access token atual
    Então a resposta HTTP deve ter status 401

  @depende-apps @depende-ttl-curto @ac-18
  Cenário: AC-18 access expirado exige refresh sem novo login
    # Requer E2E_SHORT_TTL_READY=1 e E2E_ACCESS_TTL_WAIT_SECONDS
    Dado um usuário "Alice" cadastrado e autenticado
    Quando eu aguardo a expiração configurada em "E2E_ACCESS_TTL_WAIT_SECONDS"
    E o usuário "Alice" chama "/videos" com o access token atual
    Então a resposta HTTP deve ter status 401
    Quando o usuário "Alice" renova o refresh token
    Então a resposta HTTP deve ter status 200
    Quando o usuário "Alice" chama "/videos" com o access token atual
    Então a resposta HTTP deve ter status 200

  @depende-apps @ac-20
  Cenário: AC-20 upload com formato/tamanho/fps inválido
    Dado um usuário "Alice" cadastrado e autenticado
    Quando o usuário "Alice" solicita upload inválido com tamanho acima do limite
    Então a resposta HTTP deve ter status 400
    Quando o usuário "Alice" solicita upload inválido com fps 0.05
    Então a resposta HTTP deve ter status 400

  @depende-apps @ac-21
  Cenário: AC-21 upload válido → confirm → QUEUED
    Dado um usuário "Alice" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    Então a resposta HTTP deve ter status 201
    Quando o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    Então a resposta HTTP deve ter status 202
    E o status do vídeo atual deve ser "QUEUED"

  @depende-apps @ac-22
  Cenário: AC-22 confirm sem objeto no S3 retorna 409
    Dado um usuário "Alice" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" confirma o upload sem objeto no S3
    Então a resposta HTTP deve ter status 409
    E o status do vídeo atual deve ser "PENDING_UPLOAD"

  @depende-apps @ac-23
  Cenário: AC-23 confirm repetido é idempotente
    Dado um usuário "Alice" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    Então a resposta HTTP deve ter status 202
    Quando o usuário "Alice" confirma o mesmo upload novamente
    Então a resposta HTTP deve ter status 202

  @depende-apps @depende-worker-paralelo @ac-30
  Cenário: AC-30 cinco vídeos processam em paralelo até COMPLETED
    # Requer E2E_WORKER_PARALLEL_READY=1 (WORKER_CONCURRENCY >= 2)
    Dado um usuário "Alice" cadastrado e autenticado
    E que o usuário "Alice" enfileira 5 vídeos válidos
    Quando eu observo o processamento paralelo dos vídeos do usuário "Alice"
    Então deve ter havido mais de um vídeo em PROCESSING ao mesmo tempo

  @depende-apps @ac-40
  Cenário: AC-40 listagem mostra apenas os próprios vídeos
    Dado um usuário "Alice" cadastrado e autenticado
    E um usuário "Bob" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    E o usuário "Alice" lista os próprios vídeos
    Então a resposta HTTP deve ter status 200
    E a listagem deve conter apenas vídeos do usuário autenticado

  @depende-apps @ac-50
  Cenário: AC-50 download de COMPLETED devolve zip com PNGs
    Dado um usuário "Alice" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    E eu aguardo o vídeo atual do usuário "Alice" chegar em "COMPLETED"
    E o usuário "Alice" solicita download do vídeo atual
    Então a resposta HTTP deve ter status 200
    E o download deve devolver URL temporária com PNGs compatíveis

  @depende-apps @ac-51
  Cenário: AC-51 download antes de COMPLETED retorna 409
    Dado um usuário "Alice" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o usuário "Alice" solicita download do vídeo atual
    Então a resposta HTTP deve ter status 409

  @depende-apps @ac-60
  Cenário: AC-60 arquivo corrompido → FAILED + e-mail no Mailpit
    Dado um usuário "Alice" cadastrado e autenticado
    E que a caixa de e-mail do Mailpit está vazia
    E que o arquivo de fixture "corrupted.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    E eu aguardo o vídeo atual do usuário "Alice" chegar em "FAILED"
    Então o vídeo atual deve ter motivo de falha legível
    E um e-mail deve chegar no Mailpit

  @depende-apps @ac-80
  Cenário: AC-80 IDOR — usuário B não acessa vídeo de A
    Dado um usuário "Alice" cadastrado e autenticado
    E um usuário "Bob" cadastrado e autenticado
    E que o arquivo de fixture "sample-5s.mp4" será usado no upload
    Quando o usuário "Alice" solicita upload válido do fixture atual
    E o arquivo é enviado pela URL pré-assinada
    E o usuário "Alice" confirma o upload do vídeo atual
    E o usuário "Bob" consulta o vídeo atual do usuário "Alice"
    Então a resposta HTTP deve ter status 404
    Quando o usuário "Bob" tenta baixar o vídeo atual do usuário "Alice"
    Então a resposta HTTP deve ter status 404

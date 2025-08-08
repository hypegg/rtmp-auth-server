# 🐳 Documentação Docker - RTMP Authentication Server

## 📋 Índice

- [Visão Geral](#-visão-geral)
- [Pré-requisitos](#-pré-requisitos)
- [Arquitetura da Imagem](#-arquitetura-da-imagem)
- [Construção da Imagem](#-construção-da-imagem)
- [Execução do Container](#-execução-do-container)
- [Configuração](#-configuração)
- [Volumes e Persistência](#-volumes-e-persistência)
- [Rede e Portas](#-rede-e-portas)
- [Monitoramento e Logs](#-monitoramento-e-logs)
- [Desenvolvimento](#-desenvolvimento)
- [Produção](#-produção)
- [Troubleshooting](#-troubleshooting)
- [Segurança](#-segurança)
- [Performance](#-performance)

## 🎯 Visão Geral

Este projeto fornece uma solução containerizada completa para o **RTMP Authentication Server**, utilizando Docker com multi-stage builds otimizados para diferentes ambientes (desenvolvimento e produção).

### Características Principais

- ✅ **Multi-stage builds** para otimização de tamanho
- ✅ **Imagens Alpine Linux** para segurança e eficiência
- ✅ **Usuário não-root** para segurança
- ✅ **Health checks** integrados
- ✅ **Cache mounts** para builds mais rápidos
- ✅ **Configuração via variáveis de ambiente**
- ✅ **Volumes persistentes** para dados e logs
- ✅ **Suporte a desenvolvimento** com hot reload

## 🔧 Pré-requisitos

### Requisitos de Sistema

- **Docker**: versão 20.10+ (com suporte a BuildKit)
- **Docker Compose**: versão 2.0+ (opcional, mas recomendado)
- **Sistema Operacional**: Linux, macOS, Windows 10/11
- **Memória RAM**: mínimo 512MB, recomendado 1GB+
- **Espaço em Disco**: mínimo 2GB livres

### Verificação dos Pré-requisitos

```bash
# Verificar versão do Docker
docker --version

# Verificar se BuildKit está habilitado
docker buildx version

# Verificar Docker Compose
docker compose version

# Verificar espaço em disco
df -h
```

## 🏗️ Arquitetura da Imagem

### Estágios de Build

```mermaid
graph TD
    A[dependencies] --> B[builder]
    B --> C[production]
    A --> D[development]

    A["🔧 dependencies<br/>- Instala deps sistema<br/>- Cache npm/apk"]
    B["🏗️ builder<br/>- Compila TypeScript<br/>- Gera Prisma client<br/>- Otimiza deps"]
    C["🚀 production<br/>- Imagem final<br/>- Usuário não-root<br/>- Health check"]
    D["💻 development<br/>- Hot reload<br/>- Debug habilitado<br/>- Deps dev"]
```

### Estrutura de Diretórios no Container

```
/app/
├── dist/              # Código compilado
├── node_modules/      # Dependências
├── prisma/           # Schema e migrações
├── data/             # Banco de dados (volume)
├── logs/             # Logs da aplicação (volume)
└── package.json      # Metadados do projeto
```

## 🔨 Construção da Imagem

### Build Básico

```bash
# Build para produção (padrão)
docker build -t rtmp-auth-server .

# Build com argumentos personalizados
docker build \
  --build-arg NODE_VERSION=22-alpine \
  --build-arg APP_VERSION=1.0.0 \
  -t rtmp-auth-server:1.0.0 .
```

### Build para Desenvolvimento

```bash
# Build específico para desenvolvimento
docker build \
  --target development \
  -t rtmp-auth-server:dev .
```

### Build Otimizado com Cache

```bash
# Habilitar BuildKit para cache mounts
export DOCKER_BUILDKIT=1

# Build com cache otimizado
docker build \
  --cache-from rtmp-auth-server:latest \
  --build-arg BUILDKIT_INLINE_CACHE=1 \
  -t rtmp-auth-server:latest .
```

### Argumentos de Build Disponíveis

| Argumento      | Padrão      | Descrição                     |
| -------------- | ----------- | ----------------------------- |
| `NODE_VERSION` | `22-alpine` | Versão da imagem base Node.js |
| `APP_VERSION`  | `1.0.0`     | Versão da aplicação           |

## 🚀 Execução do Container

### Execução Simples

```bash
# Executar em modo produção
docker run -d \
  --name rtmp-auth \
  -p 8080:8080 \
  -v rtmp_data:/app/data \
  -v rtmp_logs:/app/logs \
  rtmp-auth-server:latest
```

### Execução com Configurações Personalizadas

```bash
# Executar com variáveis de ambiente
docker run -d \
  --name rtmp-auth \
  -p 8080:8080 \
  -e LOG_LEVEL=debug \
  -e MAX_STREAM_DURATION_HOURS=48 \
  -e BCRYPT_ROUNDS=14 \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/logs:/app/logs \
  rtmp-auth-server:latest
```

### Execução para Desenvolvimento

```bash
# Executar em modo desenvolvimento com hot reload
docker run -d \
  --name rtmp-auth-dev \
  -p 8080:8080 \
  -p 9229:9229 \
  -v $(pwd)/src:/app/src \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/logs:/app/logs \
  rtmp-auth-server:dev
```

## ⚙️ Configuração

### Variáveis de Ambiente

#### Configurações Básicas

| Variável       | Padrão                   | Descrição                               |
| -------------- | ------------------------ | --------------------------------------- |
| `NODE_ENV`     | `production`             | Ambiente de execução                    |
| `PORT`         | `8080`                   | Porta da aplicação                      |
| `DATABASE_URL` | `file:/app/data/prod.db` | URL do banco de dados                   |
| `LOG_LEVEL`    | `info`                   | Nível de log (debug, info, warn, error) |
| `LOG_FILE`     | `/app/logs/app.log`      | Arquivo de log                          |

#### Configurações de Segurança

| Variável         | Padrão | Descrição                            |
| ---------------- | ------ | ------------------------------------ |
| `BCRYPT_ROUNDS`  | `12`   | Rounds do bcrypt para hash de senhas |
| `JWT_SECRET`     | -      | Chave secreta para JWT (obrigatório) |
| `JWT_EXPIRES_IN` | `24h`  | Tempo de expiração do JWT            |

#### Rate Limiting

| Variável                       | Padrão   | Descrição                     |
| ------------------------------ | -------- | ----------------------------- |
| `RATE_LIMIT_WINDOW_MS`         | `900000` | Janela de rate limit (15 min) |
| `RATE_LIMIT_MAX_REQUESTS`      | `100`    | Máximo de requests por janela |
| `AUTH_RATE_LIMIT_WINDOW_MS`    | `900000` | Janela para autenticação      |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | `5`      | Máximo de tentativas de auth  |

#### Configurações de Stream

| Variável                    | Padrão | Descrição                                |
| --------------------------- | ------ | ---------------------------------------- |
| `MAX_STREAM_DURATION_HOURS` | `24`   | Duração máxima do stream (0 = ilimitado) |
| `CLEANUP_INTERVAL_MINUTES`  | `30`   | Intervalo de limpeza automática          |

### Arquivo de Configuração

Crie um arquivo `.env` para configurações locais:

```bash
# .env
NODE_ENV=production
PORT=8080
LOG_LEVEL=info
BCRYPT_ROUNDS=12
JWT_SECRET=sua_chave_secreta_muito_segura_aqui
MAX_STREAM_DURATION_HOURS=24
CLEANUP_INTERVAL_MINUTES=30
```

## 💾 Volumes e Persistência

### Volumes Recomendados

```bash
# Criar volumes nomeados
docker volume create rtmp_data
docker volume create rtmp_logs

# Verificar volumes
docker volume ls
docker volume inspect rtmp_data
```

### Estrutura de Dados

```
data/
├── prod.db           # Banco SQLite principal
├── prod.db-journal   # Journal do SQLite
└── backups/          # Backups automáticos

logs/
├── app.log           # Log principal
├── error.log         # Logs de erro
└── access.log        # Logs de acesso
```

### Backup e Restore

```bash
# Backup do banco de dados
docker exec rtmp-auth sqlite3 /app/data/prod.db ".backup /app/data/backup-$(date +%Y%m%d).db"

# Backup completo dos volumes
docker run --rm \
  -v rtmp_data:/data \
  -v rtmp_logs:/logs \
  -v $(pwd)/backup:/backup \
  alpine tar czf /backup/rtmp-backup-$(date +%Y%m%d).tar.gz /data /logs

# Restore do backup
docker run --rm \
  -v rtmp_data:/data \
  -v $(pwd)/backup:/backup \
  alpine tar xzf /backup/rtmp-backup-20250101.tar.gz -C /
```

## 🌐 Rede e Portas

### Portas Expostas

| Porta  | Serviço       | Ambiente        |
| ------ | ------------- | --------------- |
| `8080` | API HTTP      | Produção/Dev    |
| `9229` | Debug Node.js | Desenvolvimento |

### Configuração de Rede

```bash
# Criar rede personalizada
docker network create rtmp-network

# Executar com rede personalizada
docker run -d \
  --name rtmp-auth \
  --network rtmp-network \
  -p 8080:8080 \
  rtmp-auth-server:latest
```

### Proxy Reverso (Nginx)

```nginx
# nginx.conf
server {
    listen 80;
    server_name rtmp-auth;

    location / {
        proxy_pass http://rtmp-auth:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /health {
        proxy_pass http://rtmp-auth:8080/health;
        access_log off;
    }
}
```

## 📊 Monitoramento e Logs

### Health Check

```bash
# Verificar status do health check
docker inspect --format='{{.State.Health.Status}}' rtmp-auth

# Ver histórico de health checks
docker inspect --format='{{range .State.Health.Log}}{{.Output}}{{end}}' rtmp-auth
```

### Logs da Aplicação

```bash
# Ver logs em tempo real
docker logs -f rtmp-auth

# Ver logs com timestamp
docker logs -t rtmp-auth

# Ver últimas 100 linhas
docker logs --tail 100 rtmp-auth

# Filtrar logs por nível
docker logs rtmp-auth 2>&1 | grep ERROR
```

### Métricas do Container

```bash
# Estatísticas em tempo real
docker stats rtmp-auth

# Uso de recursos
docker exec rtmp-auth top

# Informações do sistema
docker exec rtmp-auth df -h
docker exec rtmp-auth free -m
```

## 💻 Desenvolvimento

### Setup de Desenvolvimento

```bash
# 1. Build da imagem de desenvolvimento
docker build --target development -t rtmp-auth-server:dev .

# 2. Executar com hot reload
docker run -d \
  --name rtmp-auth-dev \
  -p 8080:8080 \
  -p 9229:9229 \
  -v $(pwd)/src:/app/src \
  -v $(pwd)/prisma:/app/prisma \
  -e NODE_ENV=development \
  -e LOG_LEVEL=debug \
  rtmp-auth-server:dev

# 3. Conectar debugger (VS Code)
# Adicionar ao launch.json:
{
  "type": "node",
  "request": "attach",
  "name": "Docker Debug",
  "address": "localhost",
  "port": 9229,
  "localRoot": "${workspaceFolder}/src",
  "remoteRoot": "/app/src"
}
```

### Comandos Úteis para Desenvolvimento

```bash
# Executar testes no container
docker exec rtmp-auth-dev npm test

# Executar linting
docker exec rtmp-auth-dev npm run lint

# Executar migrações do banco
docker exec rtmp-auth-dev npx prisma db push

# Acessar shell do container
docker exec -it rtmp-auth-dev sh

# Reiniciar aplicação
docker restart rtmp-auth-dev
```

## 🏭 Produção

### Docker Compose para Produção

```yaml
# docker-compose.prod.yml
version: "3.8"

services:
  rtmp-auth:
    build:
      context: .
      target: production
    image: rtmp-auth-server:latest
    container_name: rtmp-auth-prod
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      - NODE_ENV=production
      - LOG_LEVEL=info
      - BCRYPT_ROUNDS=14
      - MAX_STREAM_DURATION_HOURS=24
    volumes:
      - rtmp_data:/app/data
      - rtmp_logs:/app/logs
    networks:
      - rtmp-network
    healthcheck:
      test:
        [
          "CMD",
          "wget",
          "--no-verbose",
          "--tries=1",
          "--spider",
          "http://localhost:8080/health",
        ]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 15s
    deploy:
      resources:
        limits:
          memory: 512M
          cpus: "0.5"
        reservations:
          memory: 256M
          cpus: "0.25"

volumes:
  rtmp_data:
    driver: local
  rtmp_logs:
    driver: local

networks:
  rtmp-network:
    driver: bridge
```

### Deploy em Produção

```bash
# 1. Build otimizado para produção
docker build \
  --target production \
  --build-arg NODE_VERSION=22-alpine \
  --build-arg APP_VERSION=$(git describe --tags) \
  -t rtmp-auth-server:$(git describe --tags) \
  -t rtmp-auth-server:latest .

# 2. Deploy com Docker Compose
docker compose -f docker-compose.prod.yml up -d

# 3. Verificar status
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f
```

### Atualizações Zero-Downtime

```bash
#!/bin/bash
# deploy.sh - Script de deploy zero-downtime

set -e

IMAGE_TAG=${1:-latest}
CONTAINER_NAME="rtmp-auth-prod"
NEW_CONTAINER_NAME="${CONTAINER_NAME}-new"

echo "🚀 Iniciando deploy da versão ${IMAGE_TAG}..."

# 1. Pull da nova imagem
docker pull rtmp-auth-server:${IMAGE_TAG}

# 2. Executar novo container
docker run -d \
  --name ${NEW_CONTAINER_NAME} \
  --network rtmp-network \
  -v rtmp_data:/app/data \
  -v rtmp_logs:/app/logs \
  rtmp-auth-server:${IMAGE_TAG}

# 3. Aguardar health check
echo "⏳ Aguardando health check..."
until [ "$(docker inspect --format='{{.State.Health.Status}}' ${NEW_CONTAINER_NAME})" = "healthy" ]; do
  sleep 5
done

# 4. Atualizar proxy (se usando)
# nginx -s reload

# 5. Parar container antigo
docker stop ${CONTAINER_NAME}
docker rm ${CONTAINER_NAME}

# 6. Renomear novo container
docker rename ${NEW_CONTAINER_NAME} ${CONTAINER_NAME}

echo "✅ Deploy concluído com sucesso!"
```

## 🔍 Troubleshooting

### Problemas Comuns

#### Container não inicia

```bash
# Verificar logs de inicialização
docker logs rtmp-auth

# Verificar configurações
docker inspect rtmp-auth

# Testar manualmente
docker run --rm -it rtmp-auth-server:latest sh
```

#### Banco de dados corrompido

```bash
# Verificar integridade do SQLite
docker exec rtmp-auth sqlite3 /app/data/prod.db "PRAGMA integrity_check;"

# Reparar banco (se necessário)
docker exec rtmp-auth sqlite3 /app/data/prod.db ".recover" > recovered.sql
```

#### Performance baixa

```bash
# Verificar recursos
docker stats rtmp-auth

# Verificar logs de performance
docker logs rtmp-auth | grep -i "slow\|timeout\|memory"

# Ajustar limites de memória
docker update --memory=1g rtmp-auth
```

#### Problemas de rede

```bash
# Testar conectividade
docker exec rtmp-auth wget -qO- http://localhost:8080/health

# Verificar portas
docker port rtmp-auth
netstat -tlnp | grep 8080

# Verificar DNS
docker exec rtmp-auth nslookup google.com
```

### Comandos de Diagnóstico

```bash
# Informações completas do container
docker inspect rtmp-auth

# Processos em execução
docker exec rtmp-auth ps aux

# Uso de disco
docker exec rtmp-auth df -h

# Variáveis de ambiente
docker exec rtmp-auth env

# Teste de conectividade interna
docker exec rtmp-auth curl -f http://localhost:8080/health
```

## 🔒 Segurança

### Práticas de Segurança Implementadas

- ✅ **Usuário não-root**: Container executa como `rtmpauth` (UID 1001)
- ✅ **Imagem Alpine**: Base mínima com menos superfície de ataque
- ✅ **Multi-stage builds**: Reduz tamanho e remove ferramentas de build
- ✅ **Secrets management**: Variáveis sensíveis via environment
- ✅ **Health checks**: Monitoramento automático de saúde
- ✅ **Resource limits**: Prevenção de DoS por consumo de recursos

### Configurações de Segurança Recomendadas

```bash
# Executar com usuário não-root explícito
docker run -d \
  --name rtmp-auth \
  --user 1001:1001 \
  --read-only \
  --tmpfs /tmp \
  --tmpfs /var/tmp \
  --cap-drop ALL \
  --cap-add CHOWN \
  --cap-add SETGID \
  --cap-add SETUID \
  --security-opt no-new-privileges:true \
  rtmp-auth-server:latest
```

### Scan de Vulnerabilidades

```bash
# Scan com Docker Scout
docker scout cves rtmp-auth-server:latest

# Scan com Trivy
trivy image rtmp-auth-server:latest

# Scan com Snyk
snyk container test rtmp-auth-server:latest
```

## ⚡ Performance

### Otimizações Implementadas

- ✅ **Cache mounts**: Acelera builds subsequentes
- ✅ **Multi-stage builds**: Reduz tamanho final da imagem
- ✅ **Alpine Linux**: Imagem base leve e rápida
- ✅ **Node.js otimizado**: Configurações de produção
- ✅ **Dependências mínimas**: Apenas o necessário para produção

### Métricas de Performance

```bash
# Tamanho da imagem
docker images rtmp-auth-server

# Tempo de inicialização
time docker run --rm rtmp-auth-server:latest echo "Container started"

# Uso de memória em runtime
docker stats --no-stream rtmp-auth

# Benchmark de requests
ab -n 1000 -c 10 http://localhost:8080/health
```

### Tuning de Performance

```bash
# Configurações de Node.js para produção
docker run -d \
  --name rtmp-auth \
  -e NODE_OPTIONS="--max-old-space-size=512 --optimize-for-size" \
  -e UV_THREADPOOL_SIZE=4 \
  --memory=1g \
  --cpus=1.0 \
  rtmp-auth-server:latest
```

---

## 📞 Suporte

Para suporte técnico ou dúvidas:

- 🐛 **Issues**: [GitHub Issues](https://github.com/hypegg/rtmp-auth-server/issues)
- 📖 **Documentação**: [Wiki do Projeto](https://github.com/hypegg/rtmp-auth-server/wiki)

---

**Versão da Documentação**: 1.0.0  
**Última Atualização**: 08/08/2025  
**Compatibilidade**: Docker 20.10+, Node.js 22+

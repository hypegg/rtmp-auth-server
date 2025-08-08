# 🐳 Guia Completo Docker - RTMP Authentication Server

## 📋 Resumo Executivo

Este projeto fornece uma **solução containerizada completa** para o RTMP Authentication Server, incluindo:

- ✅ **Dockerfile otimizado** com multi-stage builds
- ✅ **Docker Compose** para produção e desenvolvimento
- ✅ **Scripts automatizados** de build (Bash e PowerShell)
- ✅ **Documentação técnica detalhada**
- ✅ **Configurações de segurança** e performance
- ✅ **Suporte a diferentes ambientes**

## 🚀 Início Rápido

### 1. Pré-requisitos

```bash
# Verificar se Docker está instalado
docker --version

# Verificar se Docker Compose está disponível
docker compose version

# Iniciar Docker Desktop (Windows/Mac)
# Ou iniciar serviço Docker (Linux)
sudo systemctl start docker
```

### 2. Build e Execução Rápida

```bash
# Clone ou navegue até o diretório do projeto
cd rtmp-auth-server

# Build da imagem de produção
docker build --target production -t rtmp-auth-server:latest .

# Executar container
docker run -d \
  --name rtmp-auth \
  -p 8080:8080 \
  -v rtmp_data:/app/data \
  -v rtmp_logs:/app/logs \
  rtmp-auth-server:latest

# Verificar se está funcionando
curl http://localhost:8080/health
```

### 3. Usando Docker Compose (Recomendado)

```bash
# Produção
docker compose up -d

# Desenvolvimento
docker compose -f docker-compose.dev.yml up -d

# Com Nginx RTMP
docker compose --profile nginx up -d
```

## 📁 Estrutura dos Arquivos Docker

```
.
├── Dockerfile                # Dockerfile
├── .dockerignore             # Exclusões para contexto de build
├── docker-compose.yml        # Configuração de produção
├── docker-compose.dev.yml    # Configuração de desenvolvimento
├── build.sh                  # Script de build (Linux/Mac)
├── build.ps1                 # Script de build (Windows)
├── DOCKER.md                 # Documentação técnica completa
└── README-DOCKER.md          # Este guia resumido
```

## 🏗️ Arquitetura da Solução

### Multi-Stage Build

1. **dependencies**: Instala dependências do sistema e npm
2. **builder**: Compila TypeScript e otimiza dependências
3. **production**: Imagem final otimizada para produção
4. **development**: Imagem para desenvolvimento com debug

### Características de Segurança

- ✅ Usuário não-root (`rtmpauth:1001`)
- ✅ Imagem Alpine Linux (base mínima)
- ✅ Capabilities limitadas
- ✅ Read-only filesystem (onde possível)
- ✅ Health checks integrados
- ✅ Resource limits configurados

## ⚙️ Configuração

### Variáveis de Ambiente Principais

| Variável                    | Padrão                   | Descrição                   |
| --------------------------- | ------------------------ | --------------------------- |
| `NODE_ENV`                  | `production`             | Ambiente de execução        |
| `PORT`                      | `8080`                   | Porta da aplicação          |
| `DATABASE_URL`              | `file:/app/data/prod.db` | URL do banco                |
| `LOG_LEVEL`                 | `info`                   | Nível de log                |
| `BCRYPT_ROUNDS`             | `12`                     | Rounds do bcrypt            |
| `MAX_STREAM_DURATION_HOURS` | `24`                     | Duração máxima do stream    |
| `JWT_SECRET`                | -                        | **OBRIGATÓRIO** em produção |

### Arquivo .env de Exemplo

```bash
# .env
NODE_ENV=production
PORT=8080
LOG_LEVEL=info
BCRYPT_ROUNDS=12
JWT_SECRET=sua_chave_secreta_muito_segura_aqui
MAX_STREAM_DURATION_HOURS=24
CLEANUP_INTERVAL_MINUTES=30

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
AUTH_RATE_LIMIT_WINDOW_MS=900000
AUTH_RATE_LIMIT_MAX_REQUESTS=5
```

## 🔧 Scripts de Build

### Linux/Mac (build.sh)

```bash
# Dar permissão de execução
chmod +x build.sh

# Build de produção
./build.sh production

# Build de desenvolvimento
./build.sh development

# Build completo
./build.sh all --app-version 1.0.0

# Build com push para registry
./build.sh production --registry myregistry.com/user --push

# Limpar imagens
./build.sh clean
```

### Windows (build.ps1)

```powershell
# Build de produção
.\build.ps1 production

# Build de desenvolvimento
.\build.ps1 development

# Build completo
.\build.ps1 all -AppVersion 1.0.0

# Build com push para registry
.\build.ps1 production -Registry myregistry.com/user -Push

# Limpar imagens
.\build.ps1 clean
```

## 🚀 Ambientes

### Produção

```bash
# Usando Docker Compose
docker compose up -d

# Verificar status
docker compose ps
docker compose logs -f rtmp-auth

# Acessar aplicação
curl http://localhost:8080/health
```

### Desenvolvimento

```bash
# Usando Docker Compose para desenvolvimento
docker compose -f docker-compose.dev.yml up -d

# Acessos disponíveis:
# - API: http://localhost:8080
# - Debug: chrome://inspect (localhost:9229)
# - Adminer: http://localhost:8081
# - Mailhog: http://localhost:8025
```

## 📊 Monitoramento

### Health Checks

```bash
# Verificar status do health check
docker inspect --format='{{.State.Health.Status}}' rtmp-auth

# Ver logs do health check
docker inspect --format='{{range .State.Health.Log}}{{.Output}}{{end}}' rtmp-auth
```

### Logs

```bash
# Logs em tempo real
docker logs -f rtmp-auth

# Logs com timestamp
docker logs -t rtmp-auth

# Últimas 100 linhas
docker logs --tail 100 rtmp-auth
```

### Métricas

```bash
# Estatísticas de recursos
docker stats rtmp-auth

# Informações do container
docker inspect rtmp-auth
```

## 💾 Backup e Restore

### Backup

```bash
# Backup do banco de dados
docker exec rtmp-auth sqlite3 /app/data/prod.db ".backup /app/data/backup-$(date +%Y%m%d).db"

# Backup completo dos volumes
docker run --rm \
  -v rtmp_data:/data \
  -v rtmp_logs:/logs \
  -v $(pwd)/backup:/backup \
  alpine tar czf /backup/rtmp-backup-$(date +%Y%m%d).tar.gz /data /logs
```

### Restore

```bash
# Restore do backup
docker run --rm \
  -v rtmp_data:/data \
  -v $(pwd)/backup:/backup \
  alpine tar xzf /backup/rtmp-backup-20250101.tar.gz -C /
```

## 🔍 Troubleshooting

### Problemas Comuns

#### Docker não está rodando

```bash
# Windows: Iniciar Docker Desktop
# Linux: Iniciar serviço
sudo systemctl start docker

# Verificar status
docker info
```

#### Container não inicia

```bash
# Verificar logs de inicialização
docker logs rtmp-auth

# Verificar configurações
docker inspect rtmp-auth

# Testar manualmente
docker run --rm -it rtmp-auth-server:latest sh
```

#### Problemas de permissão

```bash
# Verificar usuário do container
docker exec rtmp-auth id

# Verificar permissões dos volumes
docker exec rtmp-auth ls -la /app/data /app/logs
```

#### Performance baixa

```bash
# Verificar recursos
docker stats rtmp-auth

# Ajustar limites de memória
docker update --memory=1g rtmp-auth
```

### Comandos de Diagnóstico

```bash
# Informações completas
docker inspect rtmp-auth

# Processos em execução
docker exec rtmp-auth ps aux

# Uso de disco
docker exec rtmp-auth df -h

# Teste de conectividade
docker exec rtmp-auth wget -qO- http://localhost:8080/health
```

## 🔒 Segurança

### Práticas Implementadas

- ✅ Usuário não-root
- ✅ Imagem Alpine (base mínima)
- ✅ Multi-stage builds
- ✅ Capabilities limitadas
- ✅ Health checks
- ✅ Resource limits
- ✅ Secrets via environment

### Configurações Recomendadas

```bash
# Executar com segurança máxima
docker run -d \
  --name rtmp-auth \
  --user 1001:1001 \
  --read-only \
  --tmpfs /tmp \
  --cap-drop ALL \
  --cap-add CHOWN \
  --cap-add SETGID \
  --cap-add SETUID \
  --security-opt no-new-privileges:true \
  rtmp-auth-server:latest
```

## ⚡ Performance

### Otimizações Implementadas

- ✅ Cache mounts para builds
- ✅ Multi-stage builds
- ✅ Alpine Linux
- ✅ Node.js otimizado
- ✅ Dependências mínimas

### Métricas Esperadas

- **Tamanho da imagem**: ~150-200MB
- **Tempo de build**: 2-5 minutos
- **Tempo de inicialização**: 5-15 segundos
- **Uso de memória**: 100-300MB

## 📚 Documentação Adicional

- **[DOCKER.md](./DOCKER.md)**: Documentação técnica completa
- **[docker-compose.yml](./docker-compose.yml)**: Configuração de produção
- **[docker-compose.dev.yml](./docker-compose.dev.yml)**: Configuração de desenvolvimento
- **[Dockerfile](./Dockerfile)**: Dockerfile otimizado

## 🆘 Suporte

Para suporte técnico:

- 🐛 **Issues**: GitHub Issues
- 📖 **Docs**: Documentação do projeto

---

**Versão**: 1.0.0  
**Compatibilidade**: Docker 20.10+, Node.js 22+  
**Última Atualização**: 08/08/2025

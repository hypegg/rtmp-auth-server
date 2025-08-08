# 🔐 RTMP Authentication Server

Sistema de autenticação robusto e seguro para aplicações de streaming RTMP em tempo real, desenvolvido com Node.js, TypeScript, Express e Prisma.

## 📋 Características

- ✅ **Autenticação baseada em chave**: Sistema seguro com nome de usuário e chave de stream
- ✅ **Banco de dados SQLite**: Leve e eficiente com Prisma ORM
- ✅ **CLI completo**: Gerenciamento de usuários via linha de comando
- ✅ **Rate Limiting**: Proteção contra ataques de força bruta
- ✅ **Logs detalhados**: Sistema de logging com Winston
- ✅ **Docker Ready**: Configuração completa para containerização
- ✅ **Segurança**: Hash de senhas, validação de entrada, proteção CSRF
- ✅ **Monitoramento**: Health checks e estatísticas em tempo real
- ✅ **TypeScript**: Código type-safe e bem documentado

## 🚀 Início Rápido

### Pré-requisitos

- Node.js 18+
- npm ou yarn
- Docker (opcional)

### Instalação Local

```bash
# Clonar repositório
git clone <repository-url>
cd rtmp-auth-server

# Instalar dependências
npm install

# Configurar banco de dados
npm run db:push

# Compilar TypeScript
npm run build

# Criar primeiro usuário
npm run cli create hypegg --description "Usuário principal"

# Iniciar servidor
npm start
```

### Instalação com Docker

```bash
# Construir e iniciar
docker-compose up -d

# Criar usuário
docker-compose exec rtmp-auth node dist/cli.js create hypegg

# Ver logs
docker-compose logs -f rtmp-auth
```

## 📖 Uso

### Configuração do Nginx RTMP

Adicione ao seu `nginx.conf`:

```nginx
rtmp {
    server {
        listen 1935;

        application live {
            live on;

            # Autenticação via este servidor
            on_publish localhost:8080/on_publish;

            # Opcional: notificação de fim de stream
            on_publish_done localhost:8080/on_publish_done;
        }
    }
}
```

### Streaming com OBS

1. **Servidor**: `rtmp://seu-servidor:1935/live`
2. **Chave de Stream**: `nome_usuario?key=sua_chave_aqui`

Exemplo:

- **Servidor**: `rtmp://localhost:1935/live`
- **Chave**: `hypegg?key=sk_hypegg_2025_A7B9C3D5E8F1G4H6J9K2L5M8N1P4Q7R0`

## 🛠️ CLI - Gerenciamento de Usuários

### Comandos Básicos

```bash
# Ajuda
npm run cli help

# Criar usuário
npm run cli create streamer --description "Streamer principal"

# Listar usuários
npm run cli list

# Ver detalhes
npm run cli show hypegg

# Atualizar usuário
npm run cli update hypegg --description "Nova descrição"

# Desbloquear usuário
npm run cli unlock hypegg

# Deletar usuário
npm run cli delete streamer

# Estatísticas
npm run cli stats

# Gerar chave
npm run cli generate-key mystream
```

### Opções Avançadas

```bash
# Criar com chave personalizada
npm run cli create user1 --key sk_custom_2025_ABC123

# Criar com data de expiração
npm run cli create temp --expires 2025-12-31

# Criar com metadados
npm run cli create api --metadata '{"type":"api","version":"1.0"}'

# Listar apenas ativos
npm run cli list --active true

# Buscar usuários
npm run cli list --search "stream"

# Paginação
npm run cli list --page 2 --limit 20
```

## 🔧 API REST

### Endpoints Principais

#### Autenticação RTMP

```http
POST /on_publish
Content-Type: application/x-www-form-urlencoded

name=hypegg&key=sk_hypegg_2025_A7B9C3D5E8F1G4H6J9K2L5M8N1P4Q7R0
```

#### Gerenciamento de Usuários

```http
# Listar usuários
GET /api/users?page=1&limit=10&active=true

# Criar usuário
POST /api/users
{
  "name": "streamer",
  "key": "sk_streamer_2025_XYZ789",
  "description": "Novo streamer"
}

# Atualizar usuário
PUT /api/users/{id}
{
  "description": "Descrição atualizada",
  "isActive": true
}

# Deletar usuário
DELETE /api/users/{id}

# Desbloquear usuário
POST /api/users/{id}/unlock
```

#### Monitoramento

```http
# Health check
GET /health

# Status detalhado
GET /status

# Estatísticas
GET /api/users/stats

# Sessões de streaming
GET /api/sessions?active=true
```

## ⚙️ Configuração

### Variáveis de Ambiente

```bash
# Banco de dados
DATABASE_URL="file:./dev.db"

# Servidor
PORT=8080
NODE_ENV=development

# Segurança
JWT_SECRET=your-super-secret-jwt-key
BCRYPT_ROUNDS=12

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
AUTH_RATE_LIMIT_WINDOW_MS=900000
AUTH_RATE_LIMIT_MAX_REQUESTS=5

# Logging
LOG_LEVEL=info
LOG_FILE=logs/app.log

# Streaming
MAX_STREAM_DURATION_HOURS=24
CLEANUP_INTERVAL_MINUTES=30
```

### Configuração de Produção

```bash
# .env.production
NODE_ENV=production
DATABASE_URL="file:/app/data/prod.db"
LOG_LEVEL=warn
BCRYPT_ROUNDS=12
JWT_SECRET=your-production-secret-key
```

## 🐳 Docker

### Comandos Docker

```bash
# Construir imagem
docker build -t rtmp-auth .

# Executar container
docker run -d -p 8080:8080 -v rtmp_data:/app/data rtmp-auth

# Docker Compose (recomendado)
docker-compose up -d

# Desenvolvimento
docker-compose --profile dev up -d

# Com Nginx
docker-compose --profile nginx up -d

# CLI no container
docker-compose exec rtmp-auth node dist/cli.js help
```

### Volumes

- `/app/data` - Banco de dados SQLite
- `/app/logs` - Arquivos de log

## 📊 Monitoramento e Logs

### Estrutura de Logs

```
logs/
├── app.log          # Logs gerais da aplicação
├── error.log        # Logs de erro
├── auth.log         # Logs de autenticação
├── stream.log       # Logs de streaming
├── exceptions.log   # Exceções não tratadas
└── rejections.log   # Promise rejections
```

### Métricas Disponíveis

- Total de usuários
- Usuários ativos/inativos
- Usuários bloqueados
- Logins nas últimas 24h
- Sessões de streaming ativas
- Performance de autenticação

## 🔒 Segurança

### Recursos de Segurança

- **Hash de senhas**: bcrypt com salt rounds configuráveis
- **Rate Limiting**: Proteção contra ataques de força bruta
- **Validação de entrada**: Joi para validação rigorosa
- **Headers de segurança**: Helmet.js
- **Bloqueio automático**: Após 5 tentativas falhadas
- **Logs de auditoria**: Todas as tentativas de autenticação
- **Sanitização**: Limpeza de dados de entrada

### Formato de Chaves

As chaves seguem o padrão: `sk_[prefixo]_[ano]_[32_caracteres_aleatórios]`

Exemplo: `sk_hypegg_2025_A7B9C3D5E8F1G4H6J9K2L5M8N1P4Q7R0`

## 🧪 Desenvolvimento

### Scripts Disponíveis

```bash
npm run build        # Compilar TypeScript
npm run start        # Iniciar servidor (produção)
npm run dev          # Iniciar servidor (desenvolvimento)
npm run cli          # Interface de linha de comando
npm run db:generate  # Gerar cliente Prisma
npm run db:push      # Aplicar schema ao banco
npm run db:migrate   # Criar migração
npm run db:studio    # Abrir Prisma Studio
```

### Estrutura do Projeto

```
├── src/
│   ├── cli.ts                 # Interface de linha de comando
│   ├── server.ts              # Servidor Express principal
│   ├── controllers/
│   │   └── userController.ts  # Controlador de usuários
│   ├── middleware/
│   │   └── auth.ts            # Middleware de autenticação
│   └── utils/
│       ├── logger.ts          # Sistema de logging
│       └── validation.ts      # Validação de dados
├── prisma/
│   └── schema.prisma          # Schema do banco de dados
├── logs/                      # Arquivos de log
├── Dockerfile                 # Configuração Docker
├── docker-compose.yml         # Orquestração Docker
└── package.json               # Dependências e scripts
```

## 🤝 Contribuição

1. Fork o projeto
2. Crie uma branch para sua feature (`git checkout -b feature/AmazingFeature`)
3. Commit suas mudanças (`git commit -m 'Add some AmazingFeature'`)
4. Push para a branch (`git push origin feature/AmazingFeature`)
5. Abra um Pull Request

## 📝 Licença

Este projeto está licenciado sob a Licença MIT - veja o arquivo [LICENSE](LICENSE) para detalhes.

## 🆘 Suporte

### Problemas Comuns

**Erro de conexão com banco de dados**

```bash
# Verificar se o banco foi criado
npm run db:push

# Regenerar cliente Prisma
npm run db:generate
```

**Usuário bloqueado**

```bash
# Desbloquear via CLI
npm run cli unlock nome_usuario
```

**Problemas de permissão no Docker**

```bash
# Verificar volumes
docker volume ls

# Recriar volumes
docker-compose down -v
docker-compose up -d
```

### Logs de Debug

```bash
# Ativar logs detalhados
export LOG_LEVEL=debug
npm run dev

# Ver logs em tempo real
tail -f logs/app.log
```

---

**Desenvolvido com ❤️ para a comunidade de streaming**

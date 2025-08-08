#!/bin/sh
# ============================================================================
# Script de inicialização para container Docker
# Configura banco de dados e inicia servidor
# ============================================================================

set -e

echo "🚀 Iniciando RTMP Auth Server..."

# Função para log com timestamp
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1"
}

# Verificar se diretórios existem
log "📁 Verificando diretórios..."
if [ ! -d "/app/data" ]; then
    log "❌ Diretório /app/data não encontrado"
    exit 1
fi

if [ ! -d "/app/logs" ]; then
    log "❌ Diretório /app/logs não encontrado"
    exit 1
fi

# Verificar se banco de dados existe
if [ ! -f "/app/data/prod.db" ]; then
    log "🗄️  Banco de dados não encontrado. Criando..."
    
    # Executar migrações do Prisma
    cd /app
    npx prisma db push --accept-data-loss
    
    if [ $? -eq 0 ]; then
        log "✅ Banco de dados criado com sucesso"
    else
        log "❌ Erro ao criar banco de dados"
        exit 1
    fi
else
    log "✅ Banco de dados encontrado"
fi

# Verificar conectividade do banco
log "🔍 Testando conexão com banco de dados..."
cd /app
node -e "const { PrismaClient } = require('@prisma/client'); const prisma = new PrismaClient(); prisma.\$connect().then(() => { console.log('✅ Conexão OK'); process.exit(0); }).catch((e) => { console.error('❌ Erro de conexão:', e.message); process.exit(1); });"

if [ $? -ne 0 ]; then
    log "❌ Falha na conexão com banco de dados"
    exit 1
fi

# Verificar se há usuários no sistema
log "👥 Verificando usuários no sistema..."
USER_COUNT=$(node -e "const { PrismaClient } = require('@prisma/client'); const prisma = new PrismaClient(); prisma.user.count().then(count => { console.log(count); process.exit(0); }).catch(() => { console.log('0'); process.exit(0); });")

if [ "$USER_COUNT" -eq 0 ]; then
    log "⚠️  Nenhum usuário encontrado no sistema"
    log "💡 Use o CLI para criar usuários: docker exec -it <container> node dist/cli.js create <nome>"
else
    log "✅ Sistema possui $USER_COUNT usuário(s)"
fi

# Verificar variáveis de ambiente críticas
log "🔧 Verificando configuração..."
if [ -z "$DATABASE_URL" ]; then
    log "❌ DATABASE_URL não definida"
    exit 1
fi

if [ -z "$PORT" ]; then
    log "⚠️  PORT não definida, usando padrão 8080"
    export PORT=8080
fi

log "✅ Configuração verificada"
log "   - DATABASE_URL: $DATABASE_URL"
log "   - PORT: $PORT"
log "   - NODE_ENV: $NODE_ENV"
log "   - LOG_LEVEL: $LOG_LEVEL"

# Função para limpeza na saída
cleanup() {
    log "🛑 Recebido sinal de parada. Finalizando graciosamente..."
    if [ ! -z "$SERVER_PID" ]; then
        kill -TERM "$SERVER_PID" 2>/dev/null || true
        wait "$SERVER_PID" 2>/dev/null || true
    fi
    log "✅ Servidor finalizado"
    exit 0
}

# Configurar handlers de sinal
trap cleanup TERM INT

# Iniciar servidor
log "🚀 Iniciando servidor na porta $PORT..."
cd /app
node dist/server.js &
SERVER_PID=$!

# Aguardar servidor inicializar
sleep 3

# Verificar se servidor está rodando
log "🔍 Verificando se servidor está respondendo..."
for i in 1 2 3 4 5; do
    if wget -q --spider "http://localhost:$PORT/health" 2>/dev/null; then
        log "✅ Servidor está respondendo"
        break
    else
        if [ $i -eq 5 ]; then
            log "❌ Servidor não está respondendo após 5 tentativas"
            kill -TERM "$SERVER_PID" 2>/dev/null || true
            exit 1
        fi
        log "⏳ Tentativa $i/5 - Aguardando servidor..."
        sleep 2
    fi
done

log "🎉 RTMP Auth Server iniciado com sucesso!"
log "📊 Health check: http://localhost:$PORT/health"
log "📈 Status: http://localhost:$PORT/status"
log "🔐 Autenticação RTMP: http://localhost:$PORT/on_publish"

# Aguardar servidor
wait "$SERVER_PID"
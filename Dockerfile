# ============================================================================
# Dockerfile para RTMP Auth Server
# Imagem multi-stage otimizada para produção com Node.js e TypeScript
# 
# Autor: hypegg
# Versão: 1.0.0
# Descrição: Servidor de autenticação RTMP com suporte a streaming
# ============================================================================

# Definir versão do Node.js como argumento para facilitar atualizações
ARG NODE_VERSION=22-alpine
ARG APP_VERSION=1.0.0

# ============================================================================
# Estágio 1: Dependências base
# ============================================================================
FROM node:${NODE_VERSION} AS dependencies

# Metadados da imagem
LABEL maintainer="hypegg" \
      description="RTMP Authentication Server - Dependencies Stage" \
      version="${APP_VERSION}" \
      org.opencontainers.image.source="https://github.com/hypegg/rtmp-auth-server" \
      org.opencontainers.image.documentation="https://github.com/hypegg/rtmp-auth-server/blob/main/README.md"

# Definir diretório de trabalho
WORKDIR /app

# Instalar dependências do sistema necessárias para compilação
RUN --mount=type=cache,target=/var/cache/apk \
    apk add --no-cache \
    python3 \
    make \
    g++ \
    sqlite \
    dumb-init \
    openssl \
    openssl-dev \
    ca-certificates \
    libc6-compat

# Copiar apenas arquivos de dependências primeiro (para cache de layers)
COPY package*.json ./
COPY tsconfig.json ./

# Instalar dependências com cache mount para npm
RUN --mount=type=cache,target=/root/.npm \
    npm ci --only=production --no-audit --no-fund && \
    npm cache clean --force

# ============================================================================
# Estágio 2: Build da aplicação
# ============================================================================
FROM dependencies AS builder

LABEL description="RTMP Authentication Server - Builder Stage"

# Instalar dependências de desenvolvimento
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# Copiar código fonte
COPY src/ ./src/
COPY prisma/ ./prisma/

# Gerar cliente Prisma com binários corretos para Alpine Linux
RUN npx prisma generate

# Verificar e baixar binários do Prisma se necessário
RUN if [ ! -f "/app/node_modules/@prisma/engines/schema-engine-linux-musl-openssl-3.0.x" ]; then \
        npm install @prisma/engines --save-dev && \
        npx prisma generate; \
    fi

# Compilar TypeScript com otimizações
RUN npm run build && \
    # Remover arquivos desnecessários após build
    rm -rf src/ node_modules/ && \
    # Reinstalar apenas dependências de produção
    npm ci --only=production --no-audit --no-fund && \
    npm cache clean --force

# ============================================================================
# Estágio 3: Imagem de produção
# ============================================================================
FROM node:${NODE_VERSION} AS production

# Metadados da imagem de produção
LABEL maintainer="hypegg" \
      description="RTMP Authentication Server - Production" \
      version="${APP_VERSION}" \
      org.opencontainers.image.title="RTMP Auth Server" \
      org.opencontainers.image.description="Servidor de autenticação para streaming RTMP" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.source="https://github.com/hypegg/rtmp-auth-server" \
      org.opencontainers.image.documentation="https://github.com/hypegg/rtmp-auth-server/blob/main/README.md" \
      org.opencontainers.image.licenses="MIT"

# Instalar apenas dependências essenciais para produção
RUN --mount=type=cache,target=/var/cache/apk \
    apk add --no-cache \
    sqlite \
    dumb-init \
    wget \
    openssl \
    openssl-dev \
    ca-certificates \
    libc6-compat \
    # Criar usuário e grupo não-root para segurança
    && addgroup -g 1001 -S nodejs \
    && adduser -S rtmpauth -u 1001 -G nodejs

# Definir diretório de trabalho
WORKDIR /app

# Copiar arquivos necessários do estágio de build com permissões corretas
COPY --from=builder --chown=rtmpauth:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=rtmpauth:nodejs /app/dist ./dist
COPY --from=builder --chown=rtmpauth:nodejs /app/prisma ./prisma
COPY --from=builder --chown=rtmpauth:nodejs /app/package*.json ./

# Criar diretórios necessários com permissões adequadas
RUN mkdir -p /app/data /app/logs /tmp/app \
    && chown -R rtmpauth:nodejs /app/data /app/logs /tmp/app \
    && chmod 755 /app/data /app/logs \
    && chmod 1777 /tmp/app

# Copiar script de inicialização com permissões de execução
COPY --chown=rtmpauth:nodejs docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Configurações básicas
ENV NODE_ENV=production \
    DATABASE_URL="file:/app/data/prod.db" \
    PORT=8080 \
    LOG_LEVEL=info \
    LOG_FILE=/app/logs/app.log \
    BCRYPT_ROUNDS=12

# Configurações de rate limiting para produção
ENV RATE_LIMIT_WINDOW_MS=900000 \
    RATE_LIMIT_MAX_REQUESTS=100 \
    AUTH_RATE_LIMIT_WINDOW_MS=900000 \
    AUTH_RATE_LIMIT_MAX_REQUESTS=5

# Configurações de limpeza e streaming
ENV MAX_STREAM_DURATION_HOURS=24 \
    CLEANUP_INTERVAL_MINUTES=30

# Configurações de segurança adicionais
ENV NODE_OPTIONS="--max-old-space-size=256" \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false

# Expor porta da aplicação
EXPOSE 8080

# Configurar usuário não-root para segurança
USER rtmpauth

# Configurar volumes para persistência de dados
VOLUME ["/app/data", "/app/logs"]

# Health check otimizado
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

# Comando de inicialização com dumb-init para gerenciamento de sinais
ENTRYPOINT ["dumb-init", "--"]
CMD ["/usr/local/bin/docker-entrypoint.sh"]

# ============================================================================
# Estágio 4: Desenvolvimento (opcional)
# ============================================================================
FROM node:${NODE_VERSION} AS development

# Metadados para desenvolvimento
LABEL maintainer="hypegg" \
      description="RTMP Authentication Server - Development" \
      version="${APP_VERSION}" \
      environment="development"

# Instalar dependências do sistema para desenvolvimento
RUN --mount=type=cache,target=/var/cache/apk \
    apk add --no-cache \
    python3 \
    make \
    g++ \
    sqlite \
    git \
    curl \
    # Criar usuário para desenvolvimento
    && addgroup -g 1001 -S nodejs \
    && adduser -S devuser -u 1001 -G nodejs

# Definir diretório de trabalho
WORKDIR /app

# Copiar arquivos de configuração primeiro (para cache de layers)
COPY --chown=devuser:nodejs package*.json tsconfig.json ./
COPY --chown=devuser:nodejs prisma ./prisma

# Instalar todas as dependências (incluindo dev) com cache mount
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev

# Copiar código fonte
COPY --chown=devuser:nodejs . .

# Gerar cliente Prisma
RUN npx prisma generate

# Criar diretórios necessários
RUN mkdir -p /app/data /app/logs \
    && chown -R devuser:nodejs /app/data /app/logs

# Configurar variáveis de ambiente para desenvolvimento
ENV NODE_ENV=development \
    DATABASE_URL="file:/app/data/dev.db" \
    PORT=8080 \
    LOG_LEVEL=debug \
    LOG_FILE=/app/logs/app.log \
    BCRYPT_ROUNDS=10

# Configurações de rate limiting mais permissivas para desenvolvimento
ENV RATE_LIMIT_WINDOW_MS=60000 \
    RATE_LIMIT_MAX_REQUESTS=1000 \
    AUTH_RATE_LIMIT_WINDOW_MS=60000 \
    AUTH_RATE_LIMIT_MAX_REQUESTS=50

# Configurações de limpeza para desenvolvimento
ENV MAX_STREAM_DURATION_HOURS=1 \
    CLEANUP_INTERVAL_MINUTES=5

# Configurações de desenvolvimento
ENV NODE_OPTIONS="--inspect=0.0.0.0:9229" \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# Expor portas (aplicação e debug)
EXPOSE 8080 9229

# Configurar usuário para desenvolvimento
USER devuser

# Configurar volumes para desenvolvimento
VOLUME ["/app/data", "/app/logs", "/app/node_modules"]

# Comando para desenvolvimento com hot reload
CMD ["npm", "run", "dev"]
#!/bin/bash

# ============================================================================
# Script de Build Otimizado - RTMP Authentication Server
# ============================================================================
# Este script automatiza a construção das imagens Docker com diferentes
# configurações para produção e desenvolvimento

set -e  # Parar em caso de erro
set -u  # Parar se variável não definida

# ============================================================================
# Configurações
# ============================================================================

# Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configurações padrão
DEFAULT_NODE_VERSION="22-alpine"
DEFAULT_APP_VERSION="1.0.0"
IMAGE_NAME="rtmp-auth-server"
REGISTRY=""
PUSH_TO_REGISTRY=false
BUILD_CACHE=true
VERBOSE=false

# ============================================================================
# Funções Auxiliares
# ============================================================================

# Função para exibir mensagens coloridas
log() {
    local level=$1
    shift
    local message="$*"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    
    case $level in
        "INFO")
            echo -e "${BLUE}[${timestamp}] INFO:${NC} ${message}"
            ;;
        "SUCCESS")
            echo -e "${GREEN}[${timestamp}] SUCCESS:${NC} ${message}"
            ;;
        "WARNING")
            echo -e "${YELLOW}[${timestamp}] WARNING:${NC} ${message}"
            ;;
        "ERROR")
            echo -e "${RED}[${timestamp}] ERROR:${NC} ${message}"
            ;;
    esac
}

# Função para exibir ajuda
show_help() {
    cat << EOF
🐳 Script de Build - RTMP Authentication Server

USO:
    $0 [OPÇÕES] [COMANDO]

COMANDOS:
    production, prod    Construir imagem de produção
    development, dev    Construir imagem de desenvolvimento
    all                 Construir ambas as imagens
    clean              Limpar imagens e cache
    help               Exibir esta ajuda

OPÇÕES:
    -n, --node-version VERSION    Versão do Node.js (padrão: ${DEFAULT_NODE_VERSION})
    -v, --app-version VERSION     Versão da aplicação (padrão: ${DEFAULT_APP_VERSION})
    -r, --registry REGISTRY       Registry para push (ex: docker.io/usuario)
    -p, --push                    Fazer push para registry após build
    -t, --tag TAG                 Tag adicional para a imagem
    --no-cache                    Desabilitar cache do Docker
    --verbose                     Modo verboso
    -h, --help                    Exibir esta ajuda

EXEMPLOS:
    $0 production                                    # Build básico de produção
    $0 dev --node-version 20-alpine                # Build dev com Node 20
    $0 all --app-version 2.0.0 --push             # Build completo com push
    $0 production --registry myregistry.com/user   # Build com registry customizado
    $0 clean                                        # Limpar imagens e cache

EOF
}

# Função para verificar pré-requisitos
check_prerequisites() {
    log "INFO" "Verificando pré-requisitos..."
    
    # Verificar Docker
    if ! command -v docker &> /dev/null; then
        log "ERROR" "Docker não encontrado. Instale o Docker primeiro."
        exit 1
    fi
    
    # Verificar versão do Docker
    local docker_version=$(docker --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+')
    log "INFO" "Docker versão: ${docker_version}"
    
    # Verificar BuildKit
    if ! docker buildx version &> /dev/null; then
        log "WARNING" "BuildKit não disponível. Algumas otimizações podem não funcionar."
    else
        log "INFO" "BuildKit disponível"
    fi
    
    # Verificar espaço em disco
    local available_space=$(df -BG . | awk 'NR==2 {print $4}' | sed 's/G//')
    if [ "$available_space" -lt 5 ]; then
        log "WARNING" "Pouco espaço em disco disponível: ${available_space}GB"
    fi
    
    log "SUCCESS" "Pré-requisitos verificados"
}

# Função para habilitar BuildKit
enable_buildkit() {
    if [ "$BUILD_CACHE" = true ]; then
        export DOCKER_BUILDKIT=1
        export BUILDKIT_PROGRESS=plain
        log "INFO" "BuildKit habilitado para cache otimizado"
    fi
}

# Função para construir imagem
build_image() {
    local target=$1
    local node_version=${2:-$DEFAULT_NODE_VERSION}
    local app_version=${3:-$DEFAULT_APP_VERSION}
    local additional_tags=${4:-""}
    
    log "INFO" "Iniciando build da imagem: ${target}"
    log "INFO" "Node.js: ${node_version}, App: ${app_version}"
    
    # Preparar argumentos do build
    local build_args=""
    build_args="--build-arg NODE_VERSION=${node_version}"
    build_args="${build_args} --build-arg APP_VERSION=${app_version}"
    
    # Configurar cache
    local cache_args=""
    if [ "$BUILD_CACHE" = true ]; then
        cache_args="--cache-from ${IMAGE_NAME}:${target}-cache"
        cache_args="${cache_args} --build-arg BUILDKIT_INLINE_CACHE=1"
    fi
    
    # Configurar tags
    local tag_args=""
    case $target in
        "production")
            tag_args="-t ${IMAGE_NAME}:latest"
            tag_args="${tag_args} -t ${IMAGE_NAME}:${app_version}"
            tag_args="${tag_args} -t ${IMAGE_NAME}:prod"
            ;;
        "development")
            tag_args="-t ${IMAGE_NAME}:dev"
            tag_args="${tag_args} -t ${IMAGE_NAME}:development"
            ;;
    esac
    
    # Adicionar tags customizadas
    if [ -n "$additional_tags" ]; then
        for tag in $additional_tags; do
            tag_args="${tag_args} -t ${IMAGE_NAME}:${tag}"
        done
    fi
    
    # Adicionar registry se especificado
    if [ -n "$REGISTRY" ]; then
        local registry_tags=""
        case $target in
            "production")
                registry_tags="-t ${REGISTRY}/${IMAGE_NAME}:latest"
                registry_tags="${registry_tags} -t ${REGISTRY}/${IMAGE_NAME}:${app_version}"
                ;;
            "development")
                registry_tags="-t ${REGISTRY}/${IMAGE_NAME}:dev"
                ;;
        esac
        tag_args="${tag_args} ${registry_tags}"
    fi
    
    # Configurar modo verboso
    local verbose_args=""
    if [ "$VERBOSE" = true ]; then
        verbose_args="--progress=plain"
    fi
    
    # Comando de build
    local build_cmd="docker build"
    build_cmd="${build_cmd} --target ${target}"
    build_cmd="${build_cmd} ${build_args}"
    build_cmd="${build_cmd} ${cache_args}"
    build_cmd="${build_cmd} ${tag_args}"
    build_cmd="${build_cmd} ${verbose_args}"
    build_cmd="${build_cmd} ."
    
    log "INFO" "Executando: ${build_cmd}"
    
    # Executar build
    local start_time=$(date +%s)
    if eval "$build_cmd"; then
        local end_time=$(date +%s)
        local duration=$((end_time - start_time))
        log "SUCCESS" "Build ${target} concluído em ${duration}s"
        
        # Exibir informações da imagem
        show_image_info "${IMAGE_NAME}:${target}"
    else
        log "ERROR" "Falha no build ${target}"
        exit 1
    fi
}

# Função para exibir informações da imagem
show_image_info() {
    local image=$1
    
    if docker image inspect "$image" &> /dev/null; then
        local size=$(docker image inspect "$image" --format='{{.Size}}' | numfmt --to=iec)
        local created=$(docker image inspect "$image" --format='{{.Created}}' | cut -d'T' -f1)
        
        log "INFO" "Imagem: ${image}"
        log "INFO" "Tamanho: ${size}"
        log "INFO" "Criada: ${created}"
    fi
}

# Função para fazer push das imagens
push_images() {
    if [ "$PUSH_TO_REGISTRY" = true ] && [ -n "$REGISTRY" ]; then
        log "INFO" "Fazendo push das imagens para ${REGISTRY}..."
        
        # Push das imagens com registry
        docker images --format "table {{.Repository}}:{{.Tag}}" | grep "^${REGISTRY}/${IMAGE_NAME}" | while read -r image; do
            log "INFO" "Push: ${image}"
            if docker push "$image"; then
                log "SUCCESS" "Push concluído: ${image}"
            else
                log "ERROR" "Falha no push: ${image}"
            fi
        done
    fi
}

# Função para limpar imagens e cache
clean_images() {
    log "INFO" "Limpando imagens e cache..."
    
    # Remover imagens do projeto
    docker images --format "table {{.Repository}}:{{.Tag}}" | grep "^${IMAGE_NAME}" | while read -r image; do
        log "INFO" "Removendo: ${image}"
        docker rmi "$image" 2>/dev/null || true
    done
    
    # Limpar cache de build
    docker builder prune -f
    
    # Limpar imagens órfãs
    docker image prune -f
    
    log "SUCCESS" "Limpeza concluída"
}

# Função para exibir estatísticas finais
show_stats() {
    log "INFO" "Estatísticas das imagens construídas:"
    echo
    docker images --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}\t{{.CreatedAt}}" | grep "^${IMAGE_NAME}" || true
    echo
}

# ============================================================================
# Processamento de Argumentos
# ============================================================================

NODE_VERSION="$DEFAULT_NODE_VERSION"
APP_VERSION="$DEFAULT_APP_VERSION"
ADDITIONAL_TAGS=""
COMMAND=""

while [[ $# -gt 0 ]]; do
    case $1 in
        -n|--node-version)
            NODE_VERSION="$2"
            shift 2
            ;;
        -v|--app-version)
            APP_VERSION="$2"
            shift 2
            ;;
        -r|--registry)
            REGISTRY="$2"
            shift 2
            ;;
        -p|--push)
            PUSH_TO_REGISTRY=true
            shift
            ;;
        -t|--tag)
            ADDITIONAL_TAGS="$ADDITIONAL_TAGS $2"
            shift 2
            ;;
        --no-cache)
            BUILD_CACHE=false
            shift
            ;;
        --verbose)
            VERBOSE=true
            shift
            ;;
        -h|--help)
            show_help
            exit 0
            ;;
        production|prod)
            COMMAND="production"
            shift
            ;;
        development|dev)
            COMMAND="development"
            shift
            ;;
        all)
            COMMAND="all"
            shift
            ;;
        clean)
            COMMAND="clean"
            shift
            ;;
        help)
            show_help
            exit 0
            ;;
        *)
            log "ERROR" "Opção desconhecida: $1"
            show_help
            exit 1
            ;;
    esac
done

# ============================================================================
# Execução Principal
# ============================================================================

# Verificar se comando foi especificado
if [ -z "$COMMAND" ]; then
    log "ERROR" "Nenhum comando especificado"
    show_help
    exit 1
fi

# Banner
echo -e "${BLUE}"
echo "============================================================================"
echo "🐳 RTMP Authentication Server - Build Script"
echo "============================================================================"
echo -e "${NC}"

# Executar comando
case $COMMAND in
    "production")
        check_prerequisites
        enable_buildkit
        build_image "production" "$NODE_VERSION" "$APP_VERSION" "$ADDITIONAL_TAGS"
        push_images
        show_stats
        ;;
    "development")
        check_prerequisites
        enable_buildkit
        build_image "development" "$NODE_VERSION" "$APP_VERSION" "$ADDITIONAL_TAGS"
        push_images
        show_stats
        ;;
    "all")
        check_prerequisites
        enable_buildkit
        build_image "production" "$NODE_VERSION" "$APP_VERSION" "$ADDITIONAL_TAGS"
        build_image "development" "$NODE_VERSION" "$APP_VERSION" "$ADDITIONAL_TAGS"
        push_images
        show_stats
        ;;
    "clean")
        clean_images
        ;;
esac

log "SUCCESS" "Script concluído com sucesso!"
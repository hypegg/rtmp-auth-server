# ============================================================================
# Script de Build Otimizado - RTMP Authentication Server (PowerShell)
# ============================================================================
# Este script automatiza a construção das imagens Docker com diferentes
# configurações para produção e desenvolvimento no Windows

[CmdletBinding()]
param(
    [Parameter(Position=0)]
    [ValidateSet('production', 'prod', 'development', 'dev', 'all', 'clean', 'help')]
    [string]$Command = 'help',
    
    [Alias('n')]
    [string]$NodeVersion = '22-alpine',
    
    [Alias('v')]
    [string]$AppVersion = '1.0.0',
    
    [Alias('r')]
    [string]$Registry = '',
    
    [Alias('p')]
    [switch]$Push,
    
    [Alias('t')]
    [string[]]$AdditionalTags = @(),
    
    [switch]$NoCache
)

# ============================================================================
# Configurações
# ============================================================================

$ErrorActionPreference = 'Stop'
$ImageName = 'rtmp-auth-server'
$BuildCache = -not $NoCache

# ============================================================================
# Funções Auxiliares
# ============================================================================

# Função para exibir mensagens coloridas
function Write-Log {
    param(
        [Parameter(Mandatory)]
        [ValidateSet('INFO', 'SUCCESS', 'WARNING', 'ERROR')]
        [string]$Level,
        
        [Parameter(Mandatory)]
        [string]$Message
    )
    
    $timestamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    
    switch ($Level) {
        'INFO' { 
            Write-Host "[$timestamp] INFO: $Message" -ForegroundColor Blue 
        }
        'SUCCESS' { 
            Write-Host "[$timestamp] SUCCESS: $Message" -ForegroundColor Green 
        }
        'WARNING' { 
            Write-Host "[$timestamp] WARNING: $Message" -ForegroundColor Yellow 
        }
        'ERROR' { 
            Write-Host "[$timestamp] ERROR: $Message" -ForegroundColor Red 
        }
    }
}

# Função para exibir ajuda
function Show-Help {
    Write-Host @'
🐳 Script de Build - RTMP Authentication Server (PowerShell)

USO:
    .\build.ps1 [COMANDO] [OPÇÕES]

COMANDOS:
    production, prod    Construir imagem de produção
    development, dev    Construir imagem de desenvolvimento
    all                 Construir ambas as imagens
    clean              Limpar imagens e cache
    help               Exibir esta ajuda

OPÇÕES:
    -NodeVersion, -n VERSION      Versão do Node.js (padrão: 22-alpine)
    -AppVersion, -v VERSION       Versão da aplicação (padrão: 1.0.0)
    -Registry, -r REGISTRY        Registry para push (ex: docker.io/usuario)
    -Push, -p                     Fazer push para registry após build
    -AdditionalTags, -t TAG[]     Tags adicionais para a imagem
    -NoCache                      Desabilitar cache do Docker

EXEMPLOS:
    .\build.ps1 production                                    # Build básico de produção
    .\build.ps1 dev -NodeVersion 20-alpine                   # Build dev com Node 20
    .\build.ps1 all -AppVersion 2.0.0 -Push                 # Build completo com push
    .\build.ps1 production -Registry myregistry.com/user     # Build com registry customizado
    .\build.ps1 clean                                        # Limpar imagens e cache

'@ -ForegroundColor Cyan
}

# Função para verificar pré-requisitos
function Test-Prerequisites {
    Write-Log 'INFO' 'Verificando pré-requisitos...'
    
    # Verificar Docker
    try {
        $dockerVersion = docker --version
        Write-Log 'INFO' "Docker encontrado: $dockerVersion"
    }
    catch {
        Write-Log 'ERROR' 'Docker não encontrado. Instale o Docker Desktop primeiro.'
        exit 1
    }
    
    # Verificar BuildKit
    try {
        $buildxVersion = docker buildx version
        Write-Log 'INFO' 'BuildKit disponível'
    }
    catch {
        Write-Log 'WARNING' 'BuildKit não disponível. Algumas otimizações podem não funcionar.'
    }
    
    # Verificar espaço em disco
    $drive = (Get-Location).Drive
    $freeSpace = [math]::Round((Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='$($drive.Name)'").FreeSpace / 1GB, 2)
    
    if ($freeSpace -lt 5) {
        Write-Log 'WARNING' "Pouco espaço em disco disponível: $freeSpace GB"
    }
    
    Write-Log 'SUCCESS' 'Pré-requisitos verificados'
}

# Função para habilitar BuildKit
function Enable-BuildKit {
    if ($BuildCache) {
        $env:DOCKER_BUILDKIT = '1'
        $env:BUILDKIT_PROGRESS = 'plain'
        Write-Log 'INFO' 'BuildKit habilitado para cache otimizado'
    }
}

# Função para construir imagem
function Build-Image {
    param(
        [Parameter(Mandatory)]
        [string]$Target,
        
        [string]$NodeVersionParam = $NodeVersion,
        [string]$AppVersionParam = $AppVersion,
        [string[]]$AdditionalTagsParam = $AdditionalTags
    )
    
    Write-Log 'INFO' "Iniciando build da imagem: $Target"
    Write-Log 'INFO' "Node.js: $NodeVersionParam, App: $AppVersionParam"
    
    # Preparar argumentos do build
    $buildArgs = @(
        '--build-arg', "NODE_VERSION=$NodeVersionParam",
        '--build-arg', "APP_VERSION=$AppVersionParam"
    )
    
    # Configurar cache
    if ($BuildCache) {
        $buildArgs += '--cache-from', "$ImageName`:$Target-cache"
        $buildArgs += '--build-arg', 'BUILDKIT_INLINE_CACHE=1'
    }
    
    # Configurar tags
    $tags = @()
    switch ($Target) {
        'production' {
            $tags += @(
                "$ImageName`:latest",
                "$ImageName`:$AppVersionParam",
                "$ImageName`:prod"
            )
        }
        'development' {
            $tags += @(
                "$ImageName`:dev",
                "$ImageName`:development"
            )
        }
    }
    
    # Adicionar tags customizadas
    foreach ($tag in $AdditionalTagsParam) {
        $tags += "$ImageName`:$tag"
    }
    
    # Adicionar registry se especificado
    if ($Registry) {
        switch ($Target) {
            'production' {
                $tags += @(
                    "$Registry/$ImageName`:latest",
                    "$Registry/$ImageName`:$AppVersionParam"
                )
            }
            'development' {
                $tags += "$Registry/$ImageName`:dev"
            }
        }
    }
    
    # Preparar argumentos de tag
    $tagArgs = @()
    foreach ($tag in $tags) {
        $tagArgs += '-t', $tag
    }
    
    # Configurar modo verboso
    $verboseArgs = @()
    if ($Verbose) {
        $verboseArgs += '--progress=plain'
    }
    
    # Comando de build
    $buildCmd = @(
        'docker', 'build',
        '--target', $Target
    ) + $buildArgs + $tagArgs + $verboseArgs + @('.')
    
    Write-Log 'INFO' "Executando: $($buildCmd -join ' ')"
    
    # Executar build
    $startTime = Get-Date
    try {
        & $buildCmd[0] $buildCmd[1..($buildCmd.Length-1)]
        $endTime = Get-Date
        $duration = [math]::Round(($endTime - $startTime).TotalSeconds, 2)
        Write-Log 'SUCCESS' "Build $Target concluído em $duration s"
        
        # Exibir informações da imagem
        Show-ImageInfo "$ImageName`:$Target"
    }
    catch {
        Write-Log 'ERROR' "Falha no build $Target`: $($_.Exception.Message)"
        exit 1
    }
}

# Função para exibir informações da imagem
function Show-ImageInfo {
    param([string]$Image)
    
    try {
        $imageInfo = docker image inspect $Image | ConvertFrom-Json
        $size = [math]::Round($imageInfo[0].Size / 1MB, 2)
        $created = ([DateTime]$imageInfo[0].Created).ToString('yyyy-MM-dd')
        
        Write-Log 'INFO' "Imagem: $Image"
        Write-Log 'INFO' "Tamanho: $size MB"
        Write-Log 'INFO' "Criada: $created"
    }
    catch {
        Write-Log 'WARNING' "Não foi possível obter informações da imagem: $Image"
    }
}

# Função para fazer push das imagens
function Push-Images {
    if ($Push -and $Registry) {
        Write-Log 'INFO' "Fazendo push das imagens para $Registry..."
        
        # Obter imagens com registry
        $images = docker images --format 'table {{.Repository}}:{{.Tag}}' | 
                  Select-String "^$Registry/$ImageName" | 
                  ForEach-Object { $_.ToString().Trim() }
        
        foreach ($image in $images) {
            Write-Log 'INFO' "Push: $image"
            try {
                docker push $image
                Write-Log 'SUCCESS' "Push concluído: $image"
            }
            catch {
                Write-Log 'ERROR' "Falha no push: $image"
            }
        }
    }
}

# Função para limpar imagens e cache
function Clear-Images {
    Write-Log 'INFO' 'Limpando imagens e cache...'
    
    # Remover imagens do projeto
    try {
        $images = docker images --format 'table {{.Repository}}:{{.Tag}}' | 
                  Select-String "^$ImageName" | 
                  ForEach-Object { $_.ToString().Trim() }
        
        foreach ($image in $images) {
            Write-Log 'INFO' "Removendo: $image"
            try {
                docker rmi $image
            }
            catch {
                # Ignorar erros de remoção
            }
        }
    }
    catch {
        Write-Log 'WARNING' 'Algumas imagens podem não ter sido removidas'
    }
    
    # Limpar cache de build
    try {
        docker builder prune -f
    }
    catch {
        Write-Log 'WARNING' 'Não foi possível limpar o cache de build'
    }
    
    # Limpar imagens órfãs
    try {
        docker image prune -f
    }
    catch {
        Write-Log 'WARNING' 'Não foi possível limpar imagens órfãs'
    }
    
    Write-Log 'SUCCESS' 'Limpeza concluída'
}

# Função para exibir estatísticas finais
function Show-Stats {
    Write-Log 'INFO' 'Estatísticas das imagens construídas:'
    Write-Host ''
    
    try {
        $images = docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}\t{{.CreatedAt}}' | 
                  Select-String "^$ImageName"
        
        if ($images) {
            $images | ForEach-Object { Write-Host $_.ToString() }
        } else {
            Write-Host 'Nenhuma imagem encontrada'
        }
    }
    catch {
        Write-Log 'WARNING' 'Não foi possível obter estatísticas das imagens'
    }
    
    Write-Host ''
}

# ============================================================================
# Execução Principal
# ============================================================================

# Banner
Write-Host @'
============================================================================
🐳 RTMP Authentication Server - Build Script (PowerShell)
============================================================================
'@ -ForegroundColor Blue

# Executar comando
switch ($Command) {
    { $_ -in 'production', 'prod' } {
        Test-Prerequisites
        Enable-BuildKit
        Build-Image 'production'
        Push-Images
        Show-Stats
    }
    
    { $_ -in 'development', 'dev' } {
        Test-Prerequisites
        Enable-BuildKit
        Build-Image 'development'
        Push-Images
        Show-Stats
    }
    
    'all' {
        Test-Prerequisites
        Enable-BuildKit
        Build-Image 'production'
        Build-Image 'development'
        Push-Images
        Show-Stats
    }
    
    'clean' {
        Clear-Images
    }
    
    'help' {
        Show-Help
        exit 0
    }
    
    default {
        Write-Log 'ERROR' "Comando desconhecido: $Command"
        Show-Help
        exit 1
    }
}

Write-Log 'SUCCESS' 'Script concluído com sucesso!'
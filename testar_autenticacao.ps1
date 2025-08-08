# Script de Teste - Autenticação NGINX RTMP (Corrigido)
# Valida se o sistema de autenticação está funcionando corretamente

Write-Host "=== TESTE DE AUTENTICACAO NGINX RTMP (CORRIGIDO) ===" -ForegroundColor Cyan
Write-Host "Data: $(Get-Date)" -ForegroundColor Gray
Write-Host ""

# Configurações
$baseUrl = "http://138.186.165.90:14624"
$testResults = @()

# Função para testar endpoint
function Test-Endpoint {
    param(
        [string]$url,
        [string]$description,
        [int]$expectedStatus = 200
    )
    
    try {
        Write-Host "Testando: $description" -ForegroundColor Yellow
        Write-Host "URL: $url" -ForegroundColor Gray
        
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -ErrorAction Stop
        $status = $response.StatusCode
        $content = $response.Content
        
        if ($status -eq $expectedStatus) {
            Write-Host "SUCESSO - Status: $status" -ForegroundColor Green
            Write-Host "Resposta: $content" -ForegroundColor Gray
            $script:testResults += @{Test = $description; Status = "PASSOU"; Code = $status}
        } else {
            Write-Host "FALHA - Status esperado: $expectedStatus, recebido: $status" -ForegroundColor Red
            $script:testResults += @{Test = $description; Status = "FALHOU"; Code = $status}
        }
    }
    catch {
        $errorStatus = $_.Exception.Response.StatusCode.value__
        if ($errorStatus -eq $expectedStatus) {
            Write-Host "SUCESSO - Status: $errorStatus (esperado)" -ForegroundColor Green
            $script:testResults += @{Test = $description; Status = "PASSOU"; Code = $errorStatus}
        } else {
            Write-Host "ERRO - Status: $errorStatus" -ForegroundColor Red
            Write-Host "Erro: $($_.Exception.Message)" -ForegroundColor Red
            $script:testResults += @{Test = $description; Status = "ERRO"; Code = $errorStatus}
        }
    }
    
    Write-Host "" # Linha em branco
    Start-Sleep -Milliseconds 500
}

# === TESTES DE VALIDAÇÃO ===

Write-Host "1. Testando Health Check..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/health" "Health Check" 200

Write-Host "2. Testando autenticacao valida para 'hypegg'..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth?name=sk_hypegg_2025_A7B9C3D5E8F1G4H6J9K2L5M8N1P4Q7R0" "Autenticacao valida - hypegg" 200

Write-Host "3. Testando autenticacao valida para 'mari'..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth?name=sk_mari_2025_X3Y6Z9A2B5C8D1E4F7G0H3I6J9K2L5M8" "Autenticacao valida - mari" 200

Write-Host "4. Testando chave invalida..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth?name=chave_invalida_123" "Chave invalida" 403

Write-Host "5. Testando parametro ausente..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth" "Parametro ausente" 400

Write-Host "6. Testando chave de hypegg com caractere alterado..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth?name=sk_hypegg_2025_A7B9C3D5E8F1G4H6J9K2L5M8N1P4Q7RX" "Chave hypegg alterada" 403

Write-Host "7. Testando chave de mari com caractere alterado..." -ForegroundColor Cyan
Test-Endpoint "$baseUrl/auth?name=sk_mari_2025_X3Y6Z9A2B5C8D1E4F7G0H3I6J9K2L5MX" "Chave mari alterada" 403

# === RESUMO DOS RESULTADOS ===

Write-Host "=== RESUMO DOS TESTES ===" -ForegroundColor Cyan
$totalTests = $testResults.Count
$passedTests = ($testResults | Where-Object { $_.Status -eq "PASSOU" }).Count
$failedTests = ($testResults | Where-Object { $_.Status -eq "FALHOU" }).Count
$errorTests = ($testResults | Where-Object { $_.Status -eq "ERRO" }).Count

Write-Host "Total de testes: $totalTests" -ForegroundColor White
Write-Host "Testes aprovados: $passedTests" -ForegroundColor Green
Write-Host "Testes falharam: $failedTests" -ForegroundColor Red
Write-Host "Testes com erro: $errorTests" -ForegroundColor Yellow

Write-Host ""
Write-Host "=== DETALHES DOS TESTES ===" -ForegroundColor Cyan
foreach ($result in $testResults) {
    $color = switch ($result.Status) {
        "PASSOU" { "Green" }
        "FALHOU" { "Red" }
        "ERRO" { "Yellow" }
    }
    Write-Host "[$($result.Status)] $($result.Test) - Codigo: $($result.Code)" -ForegroundColor $color
}

Write-Host ""
if ($passedTests -eq $totalTests) {
    Write-Host "TODOS OS TESTES PASSARAM! Sistema de autenticacao funcionando corretamente." -ForegroundColor Green
} else {
    Write-Host "ALGUNS TESTES FALHARAM. Verifique a configuracao do servidor." -ForegroundColor Red
}

Write-Host ""
Write-Host "Script concluido em: $(Get-Date)" -ForegroundColor Gray
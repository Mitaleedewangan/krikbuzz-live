$base = "http://localhost:5000"

Write-Host "1. Health"
Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "$base/api/health" | Select-Object StatusCode, Content

Write-Host "`n2. Fan Login + RBAC check on /simulate (expect 403)"
$fanToken = (Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" `
  -ContentType "application/json" `
  -Body '{"email":"fan@example.com","password":"Password123!"}').token

try {
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Method Post `
    -Uri "$base/api/matches/demo/simulate" `
    -Headers @{ Authorization = "Bearer $fanToken" } | Out-Null
} catch {
  Write-Host "Status -> $($_.Exception.Response.StatusCode.value__)"
}

Write-Host "`n3. Grounded /ask check (expect 200)"
try {
  $res = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Method Post `
    -Uri "$base/api/matches/demo/ask" `
    -Headers @{ Authorization = "Bearer $fanToken" } `
    -ContentType "application/json" `
    -Body (@{ question = "Who is the top scorer?" } | ConvertTo-Json)
  Write-Host "Status -> $($res.StatusCode) | $($res.Content)"
} catch {
  Write-Host "Status -> $($_.Exception.Response.StatusCode.value__)"
}

Write-Host "`n4. Chat moderation check (expect 422)"
try {
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Method Post `
    -Uri "$base/api/matches/demo/chat" `
    -Headers @{ Authorization = "Bearer $fanToken" } `
    -ContentType "application/json" `
    -Body (@{ text = "stupid idiot spam" } | ConvertTo-Json) | Out-Null
} catch {
  Write-Host "Status -> $($_.Exception.Response.StatusCode.value__)"
}

Write-Host "`n5. Chat rate-limit check (expect 429 after 5 msgs/10s)"
1..7 | ForEach-Object {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Method Post `
      -Uri "$base/api/matches/demo/chat" `
      -Headers @{ Authorization = "Bearer $fanToken" } `
      -ContentType "application/json" `
      -Body (@{ text = "ping $_" } | ConvertTo-Json)
    Write-Host "Msg $_ -> $($r.StatusCode)"
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    Write-Host "Msg $_ -> $code"
  }
}
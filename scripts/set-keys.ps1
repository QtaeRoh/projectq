# 비밀 키 2개를 물어보고 Vercel(Production)에 저장한 뒤 재배포합니다.
# 키는 화면에 표시되지 않고, 이 PC에는 남기지 않습니다(임시 파일은 바로 지웁니다).
# 실행: 프로젝트 폴더의 set-keys.cmd 를 더블클릭

$Project = 'projectq'
$Scope   = 'qtaerohs-projects'
$Site    = 'projectq-drab.vercel.app'

# 백신(Avast 등)이 HTTPS를 검사하는 PC에서는 Node가 인증서를 확인하지 못해 연결이 실패합니다.
# Windows가 신뢰하는 인증서 목록을 Node도 쓰게 합니다.
$env:NODE_USE_SYSTEM_CA = '1'
$avastCert = 'C:\ProgramData\Avast Software\Avast\wscert.pem'
if ((-not $env:NODE_EXTRA_CA_CERTS) -and (Test-Path $avastCert)) { $env:NODE_EXTRA_CA_CERTS = $avastCert }
# 프로젝트 안 .tools 폴더에 설치한 Vercel CLI를 씁니다. 없으면: npm i --prefix .tools vercel
$Vercel  = Join-Path $PSScriptRoot '..\.tools\node_modules\.bin\vercel.cmd'
if (-not (Test-Path $Vercel)) {
  Write-Host 'Vercel CLI가 없습니다. 프로젝트 폴더에서 npm i --prefix .tools vercel 을 실행해 주세요.' -ForegroundColor Red
  exit 1
}

function Read-Secret {
  param([string]$Label, [string]$Hint, [scriptblock]$IsValid, [string]$Wrong)
  while ($true) {
    Write-Host ''
    Write-Host $Label -ForegroundColor Cyan
    Write-Host "  $Hint" -ForegroundColor DarkGray
    $secure = Read-Host -AsSecureString '  붙여 넣고 Enter (입력은 화면에 보이지 않습니다)'
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $plain = $plain.Trim()
    if ($plain.Length -eq 0) { Write-Host '  비어 있습니다. 다시 붙여 넣어 주세요.' -ForegroundColor Yellow; continue }
    if (-not (& $IsValid $plain)) { Write-Host "  $Wrong" -ForegroundColor Yellow; continue }
    return $plain
  }
}

function Add-VercelEnv {
  param([string]$Name, [string]$Value)
  $tmp = [IO.Path]::GetTempFileName()
  try {
    # 줄바꿈 없이 값만 기록해서 표준 입력으로 넘깁니다(명령줄·기록에 키가 남지 않습니다).
    [IO.File]::WriteAllText($tmp, $Value)
    cmd /c "$Vercel env add $Name --environment production --sensitive --force --yes --project $Project --scope $Scope < `"$tmp`""
    return ($LASTEXITCODE -eq 0)
  }
  finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
}

Write-Host '선택과목 진로 탐색기 - 비밀 키 등록' -ForegroundColor Green
Write-Host '키 2개만 붙여 넣으시면 Vercel 저장과 재배포까지 자동으로 진행합니다.'

# 1) Vercel 로그인 확인 (처음 한 번만 브라우저에서 승인)
Write-Host ''
Write-Host '[1/4] Vercel 로그인 확인 중...'
cmd /c "$Vercel whoami --scope $Scope <nul >nul 2>nul"
if ($LASTEXITCODE -ne 0) {
  Write-Host '  로그인이 필요합니다. 브라우저가 열리면 승인해 주세요.' -ForegroundColor Yellow
  cmd /c "$Vercel login"
  if ($LASTEXITCODE -ne 0) { Write-Host 'Vercel 로그인에 실패했습니다. 다시 실행해 주세요.' -ForegroundColor Red; exit 1 }
}

# 2) 키 입력
Write-Host ''
Write-Host '[2/4] 키 입력'
$serviceKey = Read-Secret `
  -Label 'Supabase service role 키 (또는 secret 키)' `
  -Hint  'Supabase > Project Settings > API Keys 에서 복사. sb_secret_ 또는 eyJ 로 시작합니다.' `
  -IsValid { param($v) ($v -like 'sb_secret_*') -or ($v -like 'eyJ*') } `
  -Wrong 'service role(secret) 키가 아닌 것 같습니다. sb_publishable_ 로 시작하는 키는 공개 키라서 쓸 수 없습니다.'

$anthropicKey = Read-Secret `
  -Label 'Claude API 키' `
  -Hint  'Claude 콘솔 > API Keys 에서 새로 만든 키. sk-ant- 로 시작합니다.' `
  -IsValid { param($v) $v -like 'sk-ant-*' } `
  -Wrong 'Claude API 키는 sk-ant- 로 시작합니다. 다시 확인해 주세요.'

# 3) Vercel 저장
Write-Host ''
Write-Host '[3/4] Vercel에 저장 중...'
$ok1 = Add-VercelEnv -Name 'SUPABASE_SERVICE_ROLE_KEY' -Value $serviceKey
$ok2 = Add-VercelEnv -Name 'ANTHROPIC_API_KEY' -Value $anthropicKey
$serviceKey = $null; $anthropicKey = $null
if (-not ($ok1 -and $ok2)) { Write-Host '저장에 실패했습니다. 위의 오류 메시지를 Claude에게 보여 주세요.' -ForegroundColor Red; exit 1 }

# 4) 재배포
Write-Host ''
Write-Host '[4/4] 재배포 중... (1분 안팎)'
cmd /c "$Vercel redeploy $Site --scope $Scope"
if ($LASTEXITCODE -ne 0) { Write-Host '키는 저장됐지만 재배포에 실패했습니다. Claude에게 "저장했어요"라고 알려 주세요.' -ForegroundColor Yellow; exit 1 }

Write-Host ''
Write-Host "완료했습니다. https://$Site" -ForegroundColor Green
Write-Host 'Claude에게 "저장했어요"라고 알려 주시면 로그인과 AI 추천 동작을 확인합니다.'

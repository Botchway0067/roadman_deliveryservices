# ============================================================
# RoadMan Delivery — Backend Scaffold Generator
# Usage:  cd D:\deliveryApp ; .\scaffold.ps1
# ============================================================

$ErrorActionPreference = "Stop"

# Move to script directory
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  RoadMan Delivery - Scaffold Generator" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "Working directory: $root" -ForegroundColor DarkGray
Write-Host ""

# ------------------------------------------------------------
# Helper
# ------------------------------------------------------------
function New-Folder {
    param([string]$Path)
    if (-not (Test-Path $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
        Write-Host "  [dir ]  $Path" -ForegroundColor Green
    } else {
        Write-Host "  [skip]  $Path (exists)" -ForegroundColor DarkGray
    }
}

function New-BlankFile {
    param([string]$Path)
    if (-not (Test-Path $Path)) {
        New-Item -ItemType File -Path $Path -Force | Out-Null
        Write-Host "  [file]  $Path" -ForegroundColor Yellow
    } else {
        Write-Host "  [skip]  $Path (exists)" -ForegroundColor DarkGray
    }
}

# ------------------------------------------------------------
# 1. Root folders
# ------------------------------------------------------------
Write-Host "Creating root folders..." -ForegroundColor Cyan
New-Folder "backend"

# ------------------------------------------------------------
# 2. Backend structure
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating backend folders..." -ForegroundColor Cyan

$folders = @(
    "backend\app",
    "backend\app\core",
    "backend\app\db",
    "backend\app\models",
    "backend\app\schemas",
    "backend\app\services",
    "backend\app\api",
    "backend\app\api\v1",
    "backend\alembic",
    "backend\alembic\versions"
)

foreach ($f in $folders) { New-Folder $f }

# ------------------------------------------------------------
# 3. Root files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating root files..." -ForegroundColor Cyan

$rootFiles = @(
    ".gitignore",
    ".env.example",
    "docker-compose.yml",
    "README.md"
)
foreach ($f in $rootFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 4. Backend top-level files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating backend top-level files..." -ForegroundColor Cyan

$backendFiles = @(
    "backend\Dockerfile",
    "backend\requirements.txt",
    "backend\alembic.ini"
)
foreach ($f in $backendFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 5. Package __init__.py files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating package __init__.py files..." -ForegroundColor Cyan

$initFiles = @(
    "backend\app\__init__.py",
    "backend\app\core\__init__.py",
    "backend\app\db\__init__.py",
    "backend\app\models\__init__.py",
    "backend\app\schemas\__init__.py",
    "backend\app\services\__init__.py",
    "backend\app\api\__init__.py",
    "backend\app\api\v1\__init__.py"
)
foreach ($f in $initFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 6. App core files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/core files..." -ForegroundColor Cyan

$coreFiles = @(
    "backend\app\core\config.py",
    "backend\app\core\security.py",
    "backend\app\core\deps.py"
)
foreach ($f in $coreFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 7. DB files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/db files..." -ForegroundColor Cyan

$dbFiles = @(
    "backend\app\db\base.py",
    "backend\app\db\session.py"
)
foreach ($f in $dbFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 8. Model files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/models files..." -ForegroundColor Cyan

$modelFiles = @(
    "backend\app\models\base.py",
    "backend\app\models\user.py",
    "backend\app\models\vendor.py",
    "backend\app\models\product.py",
    "backend\app\models\order.py",
    "backend\app\models\ledger.py",
    "backend\app\models\payment.py",
    "backend\app\models\rider.py",
    "backend\app\models\enums.py"
)
foreach ($f in $modelFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 9. Schema files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/schemas files..." -ForegroundColor Cyan

$schemaFiles = @(
    "backend\app\schemas\auth.py",
    "backend\app\schemas\user.py",
    "backend\app\schemas\product.py",
    "backend\app\schemas\order.py"
)
foreach ($f in $schemaFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 10. Service files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/services files..." -ForegroundColor Cyan

$serviceFiles = @(
    "backend\app\services\auth_service.py",
    "backend\app\services\order_service.py",
    "backend\app\services\ledger_service.py"
)
foreach ($f in $serviceFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 11. API files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/api files..." -ForegroundColor Cyan

$apiFiles = @(
    "backend\app\api\router.py",
    "backend\app\api\v1\health.py",
    "backend\app\api\v1\auth.py",
    "backend\app\api\v1\products.py",
    "backend\app\api\v1\orders.py"
)
foreach ($f in $apiFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# 12. Main entrypoint
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating app/main.py..." -ForegroundColor Cyan
New-BlankFile "backend\app\main.py"

# ------------------------------------------------------------
# 13. Alembic files
# ------------------------------------------------------------
Write-Host ""
Write-Host "Creating alembic files..." -ForegroundColor Cyan

$alembicFiles = @(
    "backend\alembic\env.py",
    "backend\alembic\script.py.mako"
)
foreach ($f in $alembicFiles) { New-BlankFile $f }

# ------------------------------------------------------------
# Summary
# ------------------------------------------------------------
Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  Scaffold created successfully" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. Copy each code block from the chat into the matching file." -ForegroundColor White
Write-Host "  2. Copy-Item .env.example .env" -ForegroundColor White
Write-Host "  3. docker compose up -d --build" -ForegroundColor White
Write-Host "  4. docker compose exec api alembic revision --autogenerate -m 'initial schema'" -ForegroundColor White
Write-Host "  5. docker compose exec api alembic upgrade head" -ForegroundColor White
Write-Host ""
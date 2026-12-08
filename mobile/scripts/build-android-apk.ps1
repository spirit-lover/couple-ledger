param(
    [string]$Abis = "arm64-v8a"
)

$ErrorActionPreference = "Stop"

$MobileDir = Split-Path -Parent $PSScriptRoot
Set-Location $MobileDir

# 自动探测或兜底本机 Android SDK 路径（如 D:\Android\Sdk），确保离线打包无需额外配置全局环境变量
if (-not $env:ANDROID_HOME) {
    if (Test-Path "D:\Android\Sdk") {
        $env:ANDROID_HOME = "D:\Android\Sdk"
        $env:ANDROID_SDK_ROOT = "D:\Android\Sdk"
    } elseif (Test-Path "$env:LOCALAPPDATA\Android\Sdk") {
        $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
        $env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"
    }
}

Write-Host "[1/3] 正在执行 Expo Android 原生工程预构建 (expo prebuild)..." -ForegroundColor Cyan
npx expo prebuild --platform android --no-install

$AndroidDir = Join-Path $MobileDir "android"
if ($env:ANDROID_HOME -and (Test-Path $AndroidDir)) {
    $EscapedSdk = $env:ANDROID_HOME -replace '\\', '\\'
    $LocalPropsPath = Join-Path $AndroidDir "local.properties"
    Set-Content -Path $LocalPropsPath -Value "sdk.dir=$EscapedSdk" -Encoding ASCII
    Write-Host "已写入 local.properties -> sdk.dir=$EscapedSdk" -ForegroundColor DarkGray
}

Write-Host "[2/3] 正在通过 Gradle 编译签名 Release APK (目标架构: $Abis)..." -ForegroundColor Cyan
Set-Location $AndroidDir
.\gradlew.bat assembleRelease "-PreactNativeArchitectures=$Abis" --no-daemon
if ($LASTEXITCODE -ne 0) {
    throw "Gradle assembleRelease 构建失败，退出码: $LASTEXITCODE"
}

$ApkSource = Get-ChildItem -Path "app\build\outputs\apk\release\*.apk" | Select-Object -First 1
if (-not $ApkSource) {
    throw "未找到编译输出的 APK 文件，请检查 Gradle 日志。"
}

$TargetApk = Join-Path $MobileDir "CoupleLedger-release.apk"
Copy-Item $ApkSource.FullName -Destination $TargetApk -Force
Write-Host "[3/3] 打包完成！APK 输出路径: $TargetApk" -ForegroundColor Green

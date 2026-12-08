$ErrorActionPreference = "Stop"

$MobileDir = Split-Path -Parent $PSScriptRoot
Set-Location $MobileDir

Write-Host "[1/3] 正在执行 Expo Android 原生工程预构建 (expo prebuild)..." -ForegroundColor Cyan
npx expo prebuild --platform android

Write-Host "[2/3] 正在通过 Gradle 编译 Release APK..." -ForegroundColor Cyan
Set-Location (Join-Path $MobileDir "android")
.\gradlew.bat assembleRelease --no-daemon

$ApkSource = Get-ChildItem -Path "app\build\outputs\apk\release\*.apk" | Select-Object -First 1
if (-not $ApkSource) {
    throw "未找到编译输出的 APK 文件，请检查 Gradle 日志。"
}

$TargetApk = Join-Path $MobileDir "CoupleLedger-release.apk"
Copy-Item $ApkSource.FullName -Destination $TargetApk -Force
Write-Host "[3/3] 打包完成！APK 输出路径: $TargetApk" -ForegroundColor Green

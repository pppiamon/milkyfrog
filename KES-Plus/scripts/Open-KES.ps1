param([switch]$CheckOnly,[switch]$NoBrowser)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$ksps=@(Get-ChildItem -LiteralPath $root -Filter '*.ksp' -File)
if($ksps.Count -ne 1){throw '请在工程根目录只保留当前 KES Plus 应用生成的一份 .ksp 文件。'}
$cfg=Get-Content -LiteralPath $ksps[0].FullName -Encoding UTF8 -Raw |ConvertFrom-Json
$code=[string]$cfg.appCode
if($code -notmatch '^[a-zA-Z][a-zA-Z0-9_]*$' -or !$cfg.appInfo.id -or $cfg.serverUrl.TrimEnd('/') -ne 'http://127.0.0.1:54801'){throw '请检查 .ksp 中的应用编码、编号和本机 KES Plus 服务地址。'}
$headers=@{appCode=$code;appId=$cfg.appInfo.id}
$uri='http://127.0.0.1:8001/mfStudioBuild/'
try{
 $app=Invoke-RestMethod -Uri ("http://127.0.0.1:54801/kes/$code/kesplus/app/config/$code") -Headers $headers -TimeoutSec 10 -MaximumRedirection 0
 if(!$app.success -or $app.data.id -ne $cfg.appInfo.id -or $app.data.code -ne $code){throw '应用不匹配。'}
}catch{throw '请启动本机金仓和 KES Plus，确认该应用已登记。'}
try{
 $served=Invoke-RestMethod -Uri ($uri+'server.json') -TimeoutSec 6 -MaximumRedirection 0
 $page=Invoke-WebRequest -UseBasicParsing -Uri $uri -TimeoutSec 8 -MaximumRedirection 0
 if($served.appInfo.id -ne $cfg.appInfo.id -or $served.appCode -ne $code -or $served.serverUrl.TrimEnd('/') -ne $cfg.serverUrl.TrimEnd('/') -or $page.Content -notmatch '/mfStudioBuild/static/'){throw '网页与目标应用不匹配。'}
}catch{throw '请先按 README 将原生页面发布到本机 KES Plus 网关 mfStudioBuild 目录，并确认网关运行正常。'}
Write-Host ('奶蛙创作管理系统  '+$uri+'#/home')
if(!$CheckOnly -and !$NoBrowser){Start-Process ($uri+'#/home')}


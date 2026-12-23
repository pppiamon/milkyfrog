param([Parameter(Mandatory=$true)][string]$PlatformRoot,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$platform=(Resolve-Path -LiteralPath $PlatformRoot).Path
$webRoot=Join-Path $platform 'nginx+\html'
if(!(Test-Path -LiteralPath (Join-Path $platform 'bin\kes-plus.exe') -PathType Leaf) -or !(Test-Path -LiteralPath $webRoot -PathType Container)){throw '请选择包含 bin 和 nginx+ 的 KES Plus 安装目录。'}
$ksp=@(Get-ChildItem -LiteralPath $project -Filter '*.ksp' -File)
if($ksp.Count -ne 1){throw '请在工程根目录只保留目标应用生成的 .ksp 文件。'}
$cfg=Get-Content -LiteralPath $ksp[0].FullName -Encoding UTF8 -Raw|ConvertFrom-Json
if(!$cfg.appInfo.id -or $cfg.appCode -notmatch '^[A-Za-z][A-Za-z0-9_]*$' -or $cfg.serverUrl.TrimEnd('/') -ne 'http://127.0.0.1:54801'){throw '本工程使用本机 54801 端口，请检查应用的 .ksp 配置。'}
$code=$cfg.appCode
$h=@{appCode=$code;appId=$cfg.appInfo.id}
$app=Invoke-RestMethod -Uri "http://127.0.0.1:54801/kes/$code/kesplus/app/config/$code" -Headers $h -TimeoutSec 10 -MaximumRedirection 0
if(!$app.success -or $app.data.id -ne $cfg.appInfo.id -or $app.data.code -ne $code){throw '目标应用验证失败。'}
$path=Join-Path $webRoot 'mfStudioBuild'
if(Test-Path -LiteralPath $path){
 if((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint){throw '目标目录不能是链接。'}
 if(@(Get-ChildItem -LiteralPath $path -Force).Count){
 $published=Get-Content -LiteralPath (Join-Path $path 'server.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if($published.appInfo.id -ne $cfg.appInfo.id -or $published.appCode -ne $code){throw '网关已有其他应用，请核实目标目录。'}
 if(Get-ChildItem -LiteralPath $path -Recurse -Force -Attributes ReparsePoint |Select-Object -First 1){throw '目标路径包含链接。'}
 }
}
$source=Join-Path $project 'native-web'
$public=Join-Path $project 'public'
$index=Join-Path $source 'index.html'
if((Get-Content -LiteralPath $index -Encoding UTF8 -Raw) -notmatch '/mfStudioBuild/static/'){throw '原生前端文件缺失。'}
$publish=@{appName=$cfg.appName;appCode=$cfg.appCode;serverUrl=$cfg.serverUrl;appInfo=@{id=$cfg.appInfo.id;layout=$cfg.appInfo.layout;security=$cfg.appInfo.security;selectModule=$cfg.appInfo.selectModule}; supportVersion=@{createVersion=$cfg.supportVersion.createVersion;minVersion=$cfg.supportVersion.minVersion;maxVersion=$cfg.supportVersion.maxVersion}}
if($CheckOnly){Write-Host ('已核对网关和应用 '+$code);return}
[void][IO.Directory]::CreateDirectory($path)
$dirs=@((Join-Path $source 'static'),(Join-Path $public 'materials'))
foreach($dir in $dirs){ Copy-Item -LiteralPath $dir -Destination $path -Recurse -Force }
foreach($name in 'favicon.ico','logo.svg','wine-outline.svg'){ Copy-Item -LiteralPath (Join-Path $public $name) -Destination $path -Force }
[IO.File]::WriteAllText((Join-Path $path 'server.json'),($publish|ConvertTo-Json -Compress -Depth 6),[Text.UTF8Encoding]::new($false))
Copy-Item -LiteralPath $index -Destination $path -Force
& (Join-Path $PSScriptRoot 'Open-KES.ps1') -CheckOnly


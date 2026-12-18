<#
Installs `aws portal`, an AWS CLI v2 plugin, from this release folder. Needs nothing but the CLI.

  .\install.ps1                install or upgrade, into %LOCALAPPDATA%\aws-portal
  .\install.ps1 -Dir DIR       install into DIR instead
  .\install.ps1 -Uninstall     remove it (give the same -Dir if you installed with one)

It copies the aws_sessions folder, then adds two lines to the [plugins] section of the AWS CLI
config file (AWS_CONFIG_FILE, else ~\.aws\config) with `aws configure set`, and checks that the
CLI still works; if not, it puts everything back as it was. -Uninstall takes those lines back
out, keeping a copy of the config from before as <config>.aws-portal-backup-<time>.
$env:AWS = "path to aws" picks another AWS CLI than the first on PATH.
The same steps as install.sh; on Windows, ';' separates the folders of the CLI's plugin path.
#>
param(
    [string]$Dir,
    [switch]$Uninstall,
    [switch]$Help
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3

if ($Help) {
    (Get-Content -LiteralPath $PSCommandPath -TotalCount 13 | Select-Object -Skip 1) -join "`n" | Write-Output
    exit 0
}

$IsWin = [IO.Path]::DirectorySeparatorChar -eq '\'
$Sep = [IO.Path]::PathSeparator # what the CLI splits cli_legacy_plugin_path on (os.pathsep)
$Aws = if ($env:AWS) { $env:AWS } else { 'aws' }
$Here = Split-Path -Parent $PSCommandPath
$NoPrompt = '--no-cli-auto-prompt' # cli_auto_prompt = on would make every call below interactive
$Utf8 = New-Object Text.UTF8Encoding $false # the CLI reads the config as UTF-8: no byte order mark
$script:Rollback = $false
$script:Placed = $false # true from the moment this run puts its copy in place of the installed one
$script:Snapshot = $null
$script:Backup = $null

class InstallError : Exception {
    InstallError([string]$message) : base($message) {}
}
function Fail([string]$message) { throw [InstallError]::new($message) }
function Same([string]$a, [string]$b) { if ($IsWin) { $a -ieq $b } else { $a -ceq $b } }

# The file the CLI reads: it expands ~ and environment variables in AWS_CONFIG_FILE itself.
$Config = if ($env:AWS_CONFIG_FILE) { $env:AWS_CONFIG_FILE } else { Join-Path (Join-Path $HOME '.aws') 'config' }
if ($Config -eq '~' -or $Config -match '^~[\\/]') { $Config = $HOME + $Config.Substring(1) }
elseif ($Config.StartsWith('~')) { Fail "AWS_CONFIG_FILE=${Config}: write another user's home folder as a full path" }
if ($Config -match '[$%]') { Fail "AWS_CONFIG_FILE=${Config}: write it without variables" }
$Cwd = (Get-Location).ProviderPath
if (-not [IO.Path]::IsPathRooted($Config)) { $Config = Join-Path $Cwd $Config }

# One spelling of the folder for install and uninstall: absolute, no trailing separator.
if (-not $Dir) {
    $Dir = if ($IsWin) { Join-Path $env:LOCALAPPDATA 'aws-portal' }
    else { Join-Path $(if ($env:XDG_DATA_HOME) { $env:XDG_DATA_HOME } else { Join-Path (Join-Path $HOME '.local') 'share' }) 'aws-portal' }
}
if (-not [IO.Path]::IsPathRooted($Dir)) { $Dir = Join-Path $Cwd $Dir }
$Dir = [IO.Path]::GetFullPath($Dir)
$Root = [IO.Path]::GetPathRoot($Dir)
while ($Dir.Length -gt $Root.Length -and ($Dir.EndsWith('\') -or $Dir.EndsWith('/'))) { $Dir = $Dir.Substring(0, $Dir.Length - 1) }
if ($Dir.Contains($Sep)) { Fail "the folder may not contain '$Sep', which separates plugin folders in the CLI's setting" }
$Package = Join-Path $Dir 'aws_sessions'

# Reads [plugins] as the CLI does (Python's configparser): "key = value" or "key: value", keys in any
# case. One entry per line: Key in lower case, Value, and Plain when the line reads "key = value" with
# a lower-case key, the only spelling `aws configure set` updates in place (for any other, it adds a
# second line, and the CLI can no longer read the file).
function Read-Config {
    if (-not (Test-Path -LiteralPath $Config -PathType Leaf)) { return $null }
    [IO.File]::ReadAllText($Config)
}
function Split-Lines([string]$text) { if ($null -eq $text -or $text -eq '') { @() } else { $text -split '\r?\n' } }
function Get-Header([string]$s) { $h = $s.Substring(1); $end = $h.LastIndexOf(']'); if ($end -ge 0) { $h.Substring(0, $end) } else { $h } }
function Get-Delimiter([string]$s) {
    $e = $s.IndexOf('='); $c = $s.IndexOf(':')
    if ($e -lt 0) { return $c }
    if ($c -lt 0) { return $e }
    [Math]::Min($e, $c)
}
function Get-PluginEntries {
    $inPlugins = $false
    foreach ($line in Split-Lines (Read-Config)) {
        $s = $line.Trim()
        if ($s.StartsWith('[')) { $inPlugins = (Get-Header $s) -ceq 'plugins'; continue }
        if (-not $inPlugins -or $s -eq '' -or $s.StartsWith('#') -or $s.StartsWith(';')) { continue }
        $d = Get-Delimiter $s
        if ($d -le 0) { continue }
        $key = $s.Substring(0, $d).Trim()
        [pscustomobject]@{
            Key   = $key.ToLowerInvariant()
            Value = $s.Substring($d + 1).Trim()
            Plain = $s[$d] -eq '=' -and $key -ceq $key.ToLowerInvariant()
        }
    }
}
function Get-Entry([string]$key) { Get-PluginEntries | Where-Object { $_.Key -ceq $key } | Select-Object -First 1 }
function Get-EntryValue([string]$key) { $e = Get-Entry $key; if ($e) { $e.Value } else { '' } }
function Split-PluginPath([string]$path) { if ($path) { $path.Split($Sep) } else { @() } }
function Trim-Folder([string]$p) { $p.TrimEnd('\', '/') }

# Takes out every entry that loads aws_sessions and $Dir from the plugin folders, then the [plugins]
# header if nothing, not even a comment, is left under it. Other lines are kept as they are.
# Returns whether it changed the file; the copy from before is then in $script:Backup.
function Remove-Settings {
    $text = Read-Config
    if ($null -eq $text) { return $false }
    $newline = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
    $lines = [Collections.Generic.List[string]]::new()
    foreach ($l in ($text -split '\r?\n')) { $lines.Add($l) }
    $drop = @{}; $kept = @{}; $inPlugins = $false; $start = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $s = $lines[$i].Trim()
        if ($s.StartsWith('[')) {
            $inPlugins = (Get-Header $s) -ceq 'plugins'
            if ($inPlugins) { $start = $i; $kept[$i] = 0 }
            continue
        }
        if (-not $inPlugins -or $s -eq '') { continue }
        if (-not ($s.StartsWith('#') -or $s.StartsWith(';')) -and ($d = Get-Delimiter $s) -gt 0) {
            $k = $s.Substring(0, $d).Trim().ToLowerInvariant(); $v = $s.Substring($d + 1).Trim()
            if ($v -ceq 'aws_sessions') { $drop[$i] = $true; continue }
            if ($k -ceq 'cli_legacy_plugin_path') {
                $rest = @(Split-PluginPath $v | Where-Object { $_ -ne '' -and -not (Same (Trim-Folder $_) $Dir) })
                if (-not $rest.Count) { $drop[$i] = $true; continue }
                $joined = $rest -join $Sep
                if ($joined -cne $v) { $lines[$i] = $s.Substring(0, $d).Trim() + ' ' + $s[$d] + ' ' + $joined }
            }
        }
        $kept[$start]++
    }
    foreach ($h in @($kept.Keys)) { if ($kept[$h] -eq 0) { $drop[$h] = $true } }
    $result = (0..($lines.Count - 1) | Where-Object { -not $drop.ContainsKey($_) } | ForEach-Object { $lines[$_] }) -join $newline
    if ($result -ceq $text) { return $false }
    $script:Backup = "$Config.aws-portal-backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Copy-Item -LiteralPath $Config -Destination $script:Backup
    [IO.File]::WriteAllText($Config, $result, $Utf8) # in place: the file keeps its owner and permissions
    $true
}

# Runs the CLI with no input; returns its exit code and its output (stdout and stderr).
function Invoke-Aws([string[]]$arguments) {
    $ErrorActionPreference = 'Continue' # a line on stderr is not a failure
    $global:LASTEXITCODE = 0
    $output = $null | & $Aws @arguments 2>&1 | ForEach-Object { "$_" }
    [pscustomobject]@{ Code = $global:LASTEXITCODE; Output = ($output -join "`n") }
}

function Test-Cli {
    try { $r = Invoke-Aws @('--version') } catch { Fail "``$Aws --version`` failed: $($_.Exception.Message)" }
    if ($r.Code -ne 0) { Fail "``$Aws --version`` failed: $($r.Output)`nIf an earlier install broke it, run $PSCommandPath -Uninstall first." }
    $version = ($r.Output -split "`n" | Where-Object { $_ -like 'aws-cli/*' } | Select-Object -First 1)
    if (-not $version -or -not $version.StartsWith('aws-cli/2.')) { Fail "this needs the AWS CLI v2; ``$Aws --version`` says: $($r.Output)" }
    if ($version -notmatch ' Python/(\d+)\.(\d+)' -or [int]$Matches[1] -lt 3 -or ([int]$Matches[1] -eq 3 -and [int]$Matches[2] -lt 10)) {
        Fail "this needs an AWS CLI v2 that comes with Python 3.10 or later (official installers since 2.12.2); ``$Aws --version`` says: $version"
    }
}

# What the CLI answers to `aws portal` with an unknown option, in lower case: it fails on the option if
# it knows the command, on the command ("invalid choice") if not.
function Get-PortalAnswer { (Invoke-Aws @('portal', '--aws-portal-install-check', $NoPrompt)).Output.ToLowerInvariant() }
function Test-PortalKnown { -not (Get-PortalAnswer).Contains('invalid choice') }
function Test-CommandWorks {
    $answer = Get-PortalAnswer
    if ($answer.Contains('invalid choice') -or $answer.Contains('command is unavailable')) { return $false }
    (Invoke-Aws @('--version')).Code -eq 0
}

function Set-Plugin([string]$key, [string]$value) {
    $r = Invoke-Aws @('configure', 'set', "plugins.$key", $value, $NoPrompt)
    if ($r.Code -ne 0) { Fail "``aws configure set plugins.$key`` failed: $($r.Output)" }
}
function Fail-NotWritten { Fail "the AWS CLI did not write to $Config; is AWS_CONFIG_FILE what the CLI reads?" }
function Add-PackageEntry([string]$portal) {
    if ($portal) { return }
    Set-Plugin 'portal' 'aws_sessions'
    if ((Get-EntryValue 'portal') -cne 'aws_sessions') { Fail-NotWritten }
}

# Puts the config and the files back as they were before this run.
function Undo-Install {
    if ($null -ne $script:Snapshot) { [IO.File]::WriteAllBytes($Config, $script:Snapshot) }
    else { Remove-Item -LiteralPath $Config -Force -ErrorAction SilentlyContinue } # there was none
    if (Test-Path -LiteralPath "$Package.new") { Remove-Item -LiteralPath "$Package.new" -Recurse -Force }
    # The installed copy goes only if this run replaced it: until then, it is the one the config loads.
    if ($script:Placed -and (Test-Path -LiteralPath $Package)) { Remove-Item -LiteralPath $Package -Recurse -Force }
    if ((Test-Path -LiteralPath "$Package.old") -and -not (Test-Path -LiteralPath $Package)) { Move-Item -LiteralPath "$Package.old" -Destination $Package }
    if ((Test-Path -LiteralPath $Dir) -and -not (Get-ChildItem -LiteralPath $Dir -Force)) { Remove-Item -LiteralPath $Dir }
}

function Test-PluginContains([string]$path) { @(Split-PluginPath $path | Where-Object { Same (Trim-Folder $_) $Dir }).Count -gt 0 }

function Install-Portal {
    if (-not ((Test-Path -LiteralPath (Join-Path $Here 'aws_sessions/__init__.py')) -and (Test-Path -LiteralPath (Join-Path $Here 'aws_sessions/web/index.html')))) {
        Fail 'run the install.ps1 of an extracted release archive: aws_sessions/, with its web/ folder, must be next to it'
    }
    if ((Test-Path -LiteralPath $Package) -and -not (Test-Path -LiteralPath (Join-Path $Package 'web/index.html'))) {
        Fail "$Package is not an installed copy (a source checkout?); pick another folder with -Dir"
    }
    Test-Cli

    foreach ($key in 'cli_legacy_plugin_path', 'portal') {
        $e = Get-Entry $key
        if ($e -and -not $e.Plain) { Fail "$Config spells the $key line of [plugins] in a way ``aws configure set`` cannot update; write it as: $key = $($e.Value)" }
    }
    $path = Get-EntryValue 'cli_legacy_plugin_path'
    $portal = Get-EntryValue 'portal'
    if ($portal -and $portal -cne 'aws_sessions') { Fail "the [plugins] section of $Config already has portal = $portal" }
    $others = @(Get-PluginEntries | Where-Object { $_.Key -cne 'cli_legacy_plugin_path' -and $_.Value -cne 'aws_sessions' } | ForEach-Object { $_.Key })
    if (-not $path -and $others.Count) {
        Fail "the [plugins] section of $Config has entries that the AWS CLI v2 ignores until a plugin folder is set: $($others -join ' '). Setting a folder would load them, and break every aws command if they are not installed. Remove them first."
    }
    foreach ($entry in Split-PluginPath $path) {
        $entry = Trim-Folder $entry
        if ($entry -and -not (Same $entry $Dir) -and (Test-Path -LiteralPath (Join-Path $entry 'aws_sessions'))) {
            Fail "$(Join-Path $entry 'aws_sessions') is already on the CLI's plugin path, and the CLI loads the first copy it finds. Remove $entry from cli_legacy_plugin_path in $Config first."
        }
    }

    if (Test-Path -LiteralPath $Config -PathType Leaf) { $script:Snapshot = [IO.File]::ReadAllBytes($Config) }
    $script:Rollback = $true

    # Files first: once the config names the package, every aws command imports it.
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    foreach ($p in "$Package.new", "$Package.old") { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
    Copy-Item -LiteralPath (Join-Path $Here 'aws_sessions') -Destination "$Package.new" -Recurse
    if (Test-Path -LiteralPath $Package) { Move-Item -LiteralPath $Package -Destination "$Package.old" }
    $script:Placed = $true
    Move-Item -LiteralPath "$Package.new" -Destination $Package

    # Each `aws configure set` loads the plugins already configured, so the order matters. With no folder
    # set yet, the CLI v2 loads nothing from [plugins]: the package entry goes first. With a folder, ours
    # joins it first, so that the package entry can then be loaded.
    if (-not $path) {
        Add-PackageEntry $portal
        Set-Plugin 'cli_legacy_plugin_path' $Dir
    } else {
        if (-not (Test-PluginContains $path)) { Set-Plugin 'cli_legacy_plugin_path' "$path$Sep$Dir" }
        if (-not (Test-PluginContains (Get-EntryValue 'cli_legacy_plugin_path'))) { Fail-NotWritten }
        Add-PackageEntry $portal
    }

    if (-not (Test-CommandWorks)) { Fail 'the AWS CLI could not load the plugin.' }
    $script:Rollback = $false
    if (Test-Path -LiteralPath "$Package.old") { Remove-Item -LiteralPath "$Package.old" -Recurse -Force }
    Write-Output "Installed in $Package, loaded by the AWS CLI through $Config."
    Write-Output 'Start it with: aws portal (aws portal help for its options)'
}

function Uninstall-Portal {
    $installed = Test-Path -LiteralPath (Join-Path $Package 'web/index.html')
    if (Remove-Settings) {
        Write-Output "The AWS CLI no longer loads aws_sessions through $Config. The config from before is saved as $($script:Backup)."
    } elseif ($installed) {
        Fail "$Config does not load aws_sessions, so the files in $Dir are kept: another config file may still load them. Run this again with AWS_CONFIG_FILE set to that file."
    } else {
        Write-Output "Nothing to uninstall: $Config does not load aws_sessions."
    }
    if ($installed) {
        if ((Get-Command $Aws -ErrorAction SilentlyContinue) -and (Test-PortalKnown)) {
            Fail "the AWS CLI still loads aws_sessions from somewhere else than $Config, so the files in $Dir are kept."
        }
        foreach ($p in @($Package, "$Package.new", "$Package.old")) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
        if ((Test-Path -LiteralPath $Dir) -and -not (Get-ChildItem -LiteralPath $Dir -Force)) { Remove-Item -LiteralPath $Dir }
        Write-Output "Removed $Package."
    }
}

$status = 0
try {
    if ($Uninstall) { Uninstall-Portal } else { Install-Portal }
} catch {
    $message = if ($_.Exception -is [InstallError]) { $_.Exception.Message } else { "$_" }
    [Console]::Error.WriteLine("install.ps1: $message")
    $status = 1
} finally {
    # Also on Ctrl-C, which ends the script without reaching the catch above.
    if ($script:Rollback) {
        $script:Rollback = $false
        Undo-Install
        [Console]::Error.WriteLine('install.ps1: the config and the files are back as they were.')
        if ($status -eq 0) { $status = 1 }
    }
}
exit $status

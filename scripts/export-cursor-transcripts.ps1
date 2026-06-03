# Cursor agent-transcripts (.jsonl) -> Markdown
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$transcriptsDir = if ($env:CURSOR_TRANSCRIPTS_DIR) {
    $env:CURSOR_TRANSCRIPTS_DIR
} else {
    Join-Path $env:USERPROFILE '.cursor\projects\c-Users-minec-OneDrive-Kyoto-University-programming-3d-browser\agent-transcripts'
}
$outDir = Join-Path $projectRoot 'docs\ai-conversations'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Get-UserQuery([string]$text) {
    if ($text -match '<user_query>\s*([\s\S]*?)\s*</user_query>') {
        return $Matches[1].Trim()
    }
    return $null
}

function Get-ContentText($content) {
    $parts = @()
    foreach ($block in $content) {
        if ($block.type -eq 'text' -and $block.text) {
            $parts += $block.text
        }
    }
    return ($parts -join "`n`n")
}

function Convert-JsonlToTurns([string]$filePath) {
    $turns = [System.Collections.Generic.List[object]]::new()
    foreach ($line in [System.IO.File]::ReadAllLines($filePath)) {
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        try {
            $row = $line | ConvertFrom-Json
        } catch { continue }
        $raw = Get-ContentText $row.message.content
        if ($row.role -eq 'user') {
            $q = Get-UserQuery $raw
            if (-not $q) {
                $q = $raw -replace '(?s)<external_links>.*?</external_links>\s*', ''
                $q = $q.Trim()
            }
            if ($q.Length -lt 2) { continue }
            $turns.Add([pscustomobject]@{ role = 'user'; text = $q })
        }
        elseif ($row.role -eq 'assistant') {
            $cleaned = ($raw -replace '\[REDACTED\]', '').Trim()
            if ($cleaned.Length -lt 20) { continue }
            if ($cleaned -match 'リポジトリ|push|npm install|git clone|開発環境') {
                $turns.Add([pscustomobject]@{ role = 'assistant'; text = $cleaned })
            }
            elseif ($cleaned.Length -gt 80 -and ($cleaned -notmatch '^\s*>\s*\*\*Tool:\*\*')) {
                $turns.Add([pscustomobject]@{ role = 'assistant'; text = $cleaned })
            }
        }
    }
    return $turns
}

$indexRows = @()
$jsonlFiles = Get-ChildItem -Path $transcriptsDir -Filter '*.jsonl' -Recurse -ErrorAction SilentlyContinue

foreach ($f in $jsonlFiles) {
    $sessionId = [System.IO.Path]::GetFileNameWithoutExtension($f.Name)
    $turns = Convert-JsonlToTurns $f.FullName
    if ($turns.Count -eq 0) { continue }

    $sb = [System.Text.StringBuilder]::new()
    [void]$sb.AppendLine("# Cursor 会話ログ: $sessionId")
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine("- **エクスポート日時:** $((Get-Date).ToUniversalTime().ToString('o'))")
    [void]$sb.AppendLine("- **元データ:** ``$($f.FullName)``")
    [void]$sb.AppendLine('- **用途:** 別の AI がプロジェクト文脈を読み込むための記録')
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('---')
    [void]$sb.AppendLine('')

    $msgIndex = 0
    foreach ($t in $turns) {
        if ($t.role -eq 'user') {
            $msgIndex++
            [void]$sb.AppendLine("## ユーザー ($msgIndex)")
            [void]$sb.AppendLine('')
            [void]$sb.AppendLine($t.text)
            [void]$sb.AppendLine('')
            [void]$sb.AppendLine('---')
            [void]$sb.AppendLine('')
        } else {
            [void]$sb.AppendLine("## アシスタント ($msgIndex)")
            [void]$sb.AppendLine('')
            # Truncate very long assistant replies for readability
            $text = $t.text
            if ($text.Length -gt 50000) {
                $text = $text.Substring(0, 50000) + "`n`n... (以降省略: 元ログ参照)"
            }
            [void]$sb.AppendLine($text)
            [void]$sb.AppendLine('')
            [void]$sb.AppendLine('---')
            [void]$sb.AppendLine('')
        }
    }

    $outFile = Join-Path $outDir "$sessionId.md"
    [System.IO.File]::WriteAllText($outFile, $sb.ToString(), [System.Text.UTF8Encoding]::new($false))
    $userCount = ($turns | Where-Object { $_.role -eq 'user' }).Count
    $indexRows += [pscustomobject]@{ sessionId = $sessionId; file = (Split-Path $outFile -Leaf); userCount = $userCount }
    Write-Host "Wrote $outFile ($userCount user messages)"
}

# Supplement for latest request
$supplement = @"
# 補足: 最新リクエスト（エクスポート時点）

- **記録日時:** $((Get-Date).ToUniversalTime().ToString('o'))

## ユーザー

この環境での会話内容を別のAIが読み込めるようにmd形式で記録してディレクトリに保存しておいてください

---

※ 完全なログはセッション別 ``.md`` および ``README.md`` のインデックスを参照してください。
"@
[System.IO.File]::WriteAllText((Join-Path $outDir '_current-session-supplement.md'), $supplement, [System.Text.UTF8Encoding]::new($false))

$indexSb = [System.Text.StringBuilder]::new()
[void]$indexSb.AppendLine('# AI 向け会話ログ（Cursor）')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('このディレクトリは **3d-browser** プロジェクトで Cursor 上で行った会話を、')
[void]$indexSb.AppendLine('別の AI が読み込みやすい Markdown に変換したものです。')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('## 使い方')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('1. [プロジェクト README](../../README.md) でアプリ概要を把握')
[void]$indexSb.AppendLine('2. 下表から関連セッションの `.md` を開く')
[void]$indexSb.AppendLine('3. `## ユーザー` 見出しで依頼内容を追う')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('## セッション一覧')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('| セッション ID | ファイル | ユーザー発言数 |')
[void]$indexSb.AppendLine('|---------------|----------|----------------|')
foreach ($row in $indexRows) {
    $short = $row.sessionId.Substring(0, [Math]::Min(8, $row.sessionId.Length)) + '…'
    [void]$indexSb.AppendLine("| ``$short`` | [$($row.file)](./$($row.file)) | $($row.userCount) |")
}
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('| （補足） | [_current-session-supplement.md](./_current-session-supplement.md) | 最新リクエスト |')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('## 再エクスポート')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine('```powershell')
[void]$indexSb.AppendLine('.\scripts\export-cursor-transcripts.ps1')
[void]$indexSb.AppendLine('```')
[void]$indexSb.AppendLine('')
[void]$indexSb.AppendLine("**最終エクスポート:** $((Get-Date).ToUniversalTime().ToString('o'))")

[System.IO.File]::WriteAllText((Join-Path $outDir 'README.md'), $indexSb.ToString(), [System.Text.UTF8Encoding]::new($false))
Write-Host "Done. Output: $outDir"

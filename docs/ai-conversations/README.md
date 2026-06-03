# AI 向け会話ログ（Cursor / 3d-browser）

このディレクトリは、**3d-browser** プロジェクトで Cursor 上で行った会話を、別の AI が読み込みやすい Markdown にまとめたものです。

## 最初に読むファイル

| 優先度 | ファイル | 内容 |
|--------|----------|------|
| 1 | [CONTEXT-for-other-AI.md](./CONTEXT-for-other-AI.md) | プロジェクト目的・決定事項・技術構成の要約 |
| 2 | [session-b87be347.md](./session-b87be347.md) | メイン開発セッション（要件→実装→ビルド修正） |
| 3 | その他 `session-*.md` | 個別トピックの会話 |

## セッション一覧

| ファイル | トピック | 元トランスクリプト ID |
|----------|----------|------------------------|
| [session-b87be347.md](./session-b87be347.md) | DOM 3D World Browser の設計・実装・npm/TS エラー修正 | `b87be347-946a-4c28-8474-a92cc95dfeb2` |
| [session-50678074.md](./session-50678074.md) | GitHub への push | `50678074-8217-4474-8a67-b410ed61ab4c` |
| [session-7fe61b7e.md](./session-7fe61b7e.md) | 開発環境構築コマンド | `7fe61b7e-69c9-47f6-87c5-b62f2c039bff` |
| [session-export-conversations.md](./session-export-conversations.md) | 会話の Markdown エクスポート（本リクエスト） | （現在のセッション） |

## 再エクスポート

Cursor の生ログ（JSONL）は次の場所にあります（ローカルマシン上）:

```
%USERPROFILE%\.cursor\projects\c-Users-minec-OneDrive-Kyoto-University-programming-3d-browser\agent-transcripts\
```

更新時は以下を実行してください（PowerShell）:

```powershell
.\scripts\export-cursor-transcripts.ps1
```

**最終エクスポート:** 2026-06-03（手動要約 + スクリプト同梱）

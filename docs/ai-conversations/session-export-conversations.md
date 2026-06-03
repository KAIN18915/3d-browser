# セッション: 会話ログの Markdown エクスポート

- **記録日時:** 2026-06-03

---

## ユーザー (1)

この環境での会話内容を別のAIが読み込めるようにmd形式で記録してディレクトリに保存しておいてください

---

## アシスタント (1)

`docs/ai-conversations/` に以下を作成した。

| ファイル | 用途 |
|----------|------|
| `README.md` | インデックス・読み方 |
| `CONTEXT-for-other-AI.md` | プロジェクト要約（別 AI 用の入口） |
| `session-*.md` | セッション別の会話要約 |
| `scripts/export-cursor-transcripts.ps1` | 再エクスポート用スクリプト |

生の Cursor ログ（JSONL）はユーザーの `.cursor/projects/.../agent-transcripts/` に残る。Markdown は要約・整形版。

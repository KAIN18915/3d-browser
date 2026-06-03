# 3d-browser — 別 AI 向けコンテキスト要約

> このファイルは Cursor 上の複数セッションから抽出した**決定事項と現状**です。実装の詳細は `src/` と [README.md](../../README.md) を参照してください。

## プロジェクトとは

**DOM 3D World Browser** — Web ページの HTML/DOM 構造を、平面ブラウザではなく **3D 空間の建物・通路・看板・ポータル** として再解釈して表示する Electron アプリ。

- リポジトリ: https://github.com/KAIN18915/3d-browser
- ローカル: `C:\Users\minec\OneDrive - Kyoto University\個人ファイル\programming\3d-browser`
- スタック: Electron（不可視 offscreen Chromium）+ Three.js + TypeScript

## ユーザーが求めた体験（重要）

1. **最初の議論**: 静的 HTML の 3D 化のみでは不十分 → 一般サイトのブラウジングを目指す。
2. **ハイブリッド案**: スクリーンショット貼り付け型ではなく、**動画・iframe・入力欄・選択範囲**も再現したい。
3. **方針の明確化**: 「3D 空間に平面ブラウザを置く」のではなく、**HTML 構造そのものを建物・物体に変換した 3D 世界**にしたい（平面ブラウザ UI は不要）。
4. **実装計画**: 「DOM 3D World Browser 実装計画」に沿ってフル実装を実施済み。

## アーキテクチャ（実装済み）

```
[Web Page] → [Invisible Chromium (offscreen)] → [DOM Snapshot via preload]
                                                      ↓
[User Input] ← [3D Scene (Three.js)] ← [Semantic Mapper] ← [World Model]
       ↓
[DOM Events] → [Chromium]
```

### 主要モジュール

| パス | 役割 |
|------|------|
| `src/main/index.ts` | Electron メインプロセス |
| `src/main/invisible-browser.ts` | 不可視 Chromium 管理 |
| `src/main/dom-extractor.ts` | DOM 情報抽出（preload） |
| `src/renderer/scene-manager.ts` | Three.js シーン |
| `src/renderer/semantic-mapper.ts` | DOM → 3D 変換ルール |
| `src/renderer/element-renderers.ts` | 要素タイプ別レンダラー |
| `src/types.ts` | 共有型 |
| `demo.html` | Electron 不要の簡易デモ |

### DOM → 3D マッピング（概要）

| HTML | 3D 表現 |
|------|---------|
| `body`, `section`, `article` | 建物・部屋 |
| `nav`, `header`, `footer` | 通路・案内板 |
| `h1`–`h6` | ランドマーク看板 |
| `p`, `li`, `span` | テキストパネル |
| `a`, `button` | ポータル |
| `img` | 展示物 |
| `video` | メディアスクリーン |
| `input`, `textarea` | 入力端末 |
| `iframe` | 外部ポータル |

## 既知の制限

- CSS の見た目の完全再現はしない（意味構造の 3D 翻訳）
- 動画フレームのテクスチャ化は offscreen 制約あり
- クロスオリジン iframe 内部は取得不可
- DRM コンテンツは非対応

## 開発環境・起動

```powershell
npm config set strict-ssl false   # 証明書エラー時
npm install
npm run build
npm start
# または .\start.bat / .\start.ps1
# Electron 不要の体験: demo.html をブラウザで開く
```

## このリポジトリで起きたトラブルと対応

| 問題 | 対応 |
|------|------|
| `npm install` の証明書エラー (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) | `strict-ssl false`、`start.bat` / `start.ps1` で再試行 |
| `tsc` / `electron` が PATH にない | `package.json` で `npx tsc` / `npx electron` |
| PowerShell で `start.bat` が動かない | `.\start.bat` と README に明記 |
| TypeScript: `Cannot find namespace 'THREE'` 等 | `src/three-global.d.ts`、型・import の修正（セッション後半） |
| GitHub push | ローカル初期化後、リモート `main` と同期済み（内容は同一で up-to-date） |

## 会話ログの場所

詳細な発言履歴は同ディレクトリの `session-*.md` を参照。

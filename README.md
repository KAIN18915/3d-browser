# DOM 3D World Browser

HTML/DOM構造を3D空間の建物・部屋・通路・看板・ポータルに変換するブラウザ。

## 概要

このプロジェクトは、Webページを単なる平面ブラウザではなく、**3D世界として再解釈**します。

- `body`, `section`, `article` → 建物・部屋
- `nav`, `header`, `footer` → 通路・案内板
- `h1`-`h6` → ランドマーク看板
- `p`, `li`, `span` → テキストパネル
- `a`, `button` → ポータル（ドア・ゲート）
- `img`, `picture` → 展示物
- `video` → メディアスクリーン
- `input`, `textarea` → 入力端末
- `iframe` → 外部ポータル

## 機能

- **一般Webサイトの3D化**: Google、YouTube、ニュースサイトなど任意のURLを3D空間へ変換
- **ライブ状態同期**: フォーム入力、動画再生、動的更新をリアルタイム反映
- **インタラクション**: 3D上のリンクをクリック、フォームに入力、スクロール相当の移動
- **MutationObserver**: React/Vue/Next.jsなど動的サイトの変更を検知・反映

## クイックスタート

### 方法0: ブラウザでデモを見る（Electron不要、最も簡単）

**Electronのインストールが難しい場合は、まずデモ版をお試しください：**

1. `demo.html` をブラウザで開く（PowerShellなら `Start-Process .\demo.html`）
2. 「Sample: News」や「Sample: Form」ボタンをクリック
3. 3D空間にDOM構造が表示されるのを確認

これはフル機能版のサブセットですが、3D DOM変換のコンセプトを体験できます。

### 方法1: PowerShell（Electronフル版、推奨）

```powershell
# まず実行ポリシーを変更（必要な場合）
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process

# セットアップと起動
.\start.ps1
```

### 方法2: コマンドプロンプト

```cmd
start.bat
```

PowerShell から実行する場合は:

```powershell
.\start.bat
```

### 方法3: 手動インストール（プロキシ/証明書問題がある場合）

```powershell
# 1. npm設定を調整
npm config set strict-ssl false
npm config set registry https://registry.npmjs.org/

# 2. 必要に応じてプロキシ設定
# npm config set proxy http://proxy.company.com:8080
# npm config set https-proxy http://proxy.company.com:8080

# 3. インストール
npm install typescript three @types/node --save-dev

# 4. Electronを別途インストール（証明書問題がある場合）
# 方法A: SSL緩和オプションで再試行
npm install electron --save-dev --strict-ssl=false

# 方法B: 手動ダウンロード
# https://github.com/electron/electron/releases から Windows版をダウンロード
# 解凍して PATH に追加

# 5. ビルドと起動
npm run build
npm start
```

## よくある問題と解決策

### 問題1: `UNABLE_TO_VERIFY_LEAF_SIGNATURE` または証明書エラー

**原因**: 企業プロキシやセルフサイン証明書が原因でnpmがSSL検証に失敗

**解決策1**:
```bash
npm config set strict-ssl false
npm config set registry https://registry.npmjs.org/
npm install
```

**解決策2**（企業プロキシの場合）:
```bash
npm config set proxy http://your-proxy:port
npm config set https-proxy http://your-proxy:port
npm install
```

### 問題2: Electronのインストールが失敗する

**解決策1**（SSL緩和）:
```bash
npm install electron --save-dev --strict-ssl=false
```

**解決策2**（手動ダウンロード）:
1. https://github.com/electron/electron/releases/latest から Windows版をダウンロード
2. `electron-vXX.X.X-win32-x64.zip` をダウンロード
3. 任意の場所に解凍
4. 解凍したフォルダをPATHに追加、または `electron.exe` を直接実行

**解決策3**（環境変数で回避）:
```powershell
$env:ELECTRON_SKIP_BINARY_DOWNLOAD="1"
npm install
```

### 問題2b: `Electron failed to install correctly`

**原因**: npmパッケージは入ったが、Chromiumバイナリのダウンロード（postinstall）が証明書エラーで失敗した状態。`npm install` は「up to date」と判断して再取得しません。

**解決策**（バイナリだけ再取得）:
```powershell
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
node node_modules\electron\install.js
```

それでもダメな場合（electronをクリーン再インストール）:
```powershell
Remove-Item -Recurse -Force node_modules\electron
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
npm install electron@30 --save-dev
```

最終手段（手動ダウンロード）:
1. https://github.com/electron/electron/releases から `electron-v30.x-win32-x64.zip` を取得
2. 解凍した中身（`electron.exe` 等）を `node_modules\electron\dist\` に配置
3. `.\start.ps1` を再実行

なお `.\start.ps1` は上記のバイナリ再取得を自動で試みるようになっています。

### 問題3: `tsc` コマンドが見つからない

**解決策**:
```bash
npm install typescript --save-dev
npx tsc
# または
node_modules\.bin\tsc
```

### 問題4: PowerShellでスクリプト実行がブロックされる

**エラー**:
```
cannot be loaded because running scripts is disabled on this system
```

**解決策**:
```powershell
# 一時的にポリシーを変更（現在のプロセスのみ）
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process

# 再度実行
.\start.ps1
```

### 問題5: ファイルロックで削除できない

**解決策**:
1. すべてのNode.jsプロセスを終了（タスクマネージャーで確認）
2. PowerShell/CMDを管理者権限で開き直す
3. 以下を実行：
```powershell
# ロック解除を試行
Get-Process -Name "node" | Stop-Process -Force
Start-Sleep 2
Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
npm install
```

## プロジェクト構造

```
src/
├── main/
│   ├── index.ts            # Electronメインプロセス
│   ├── invisible-browser.ts # 不可視Chromium管理
│   └── dom-extractor.ts    # Preloadスクリプト（DOM情報抽出）
├── renderer/
│   ├── index.html          # UIテンプレート
│   ├── index.ts            # レンダラーエントリ
│   ├── preload.ts          # IPCブリッジ
│   ├── scene-manager.ts    # Three.jsシーン管理
│   ├── semantic-mapper.ts  # DOM→3D変換ルール
│   └── element-renderers.ts # 各要素タイプの3Dレンダラー
├── types.ts                # 共有型定義
└── main.ts                 # メインエントリ（ビルド後）
```

## 技術詳細

### アーキテクチャ

```
[Web Page] → [Invisible Chromium] → [DOM Snapshot]
                                              ↓
[User Input] ← [3D Scene] ← [Semantic Mapper] ← [World Model]
       ↓
[DOM Events] → [Chromium]
```

1. **不可視Chromium**: Electronの`offscreen` webContentsでページを読み込み、DOM/CSS/JS実行結果を取得
2. **DOM Extractor**: Preloadスクリプトで`getBoundingClientRect`、`getComputedStyle`、フォーム状態、選択範囲を収集
3. **Semantic Mapper**: DOMノードを3D空間モデルへ変換（タグ→世界オブジェクトタイプの対応）
4. **Element Renderers**: 各オブジェクトタイプをThree.jsメッシュとして描画
5. **Interaction Bridge**: 3Dクリック→レイキャスト→DOMノード対応付け→Chromiumへのイベント送信

### 制限事項

- CSS見た目の完全再現はしない（意味構造の3D翻訳）
- クロスオリジンiframe内部は取得できない
- 動画はテクスチャ化に制約あり（Chromiumのoffscreen描画依存）
- DRM保護されたコンテンツは扱えない

## 開発ロードマップ

- [x] フェーズ1: Electron + Three.js + 不可視Chromium基盤
- [x] フェーズ2: DOM→3D変換ルール
- [x] フェーズ3: 各要素タイプの3Dレンダラー
- [x] フェーズ4: インタラクション同期
- [ ] フェーズ5: 一般サイト対応の拡張・最適化

## トラブルシューティング

### 「THREE.js failed to load」または 3D が真っ白

Three.js **r160 以降は `three.min.js` が配布されていません**。`start.ps1` は `npm install` した `node_modules/three/build/three.module.min.js` を `dist/renderer/vendor/` にコピーします。

```powershell
npm install three
.\start.ps1
```

起動ログに `THREE.js ready (from npm): ...\dist\renderer\vendor\three.module.min.js` と出れば OK です。CDN からのダウンロードは不要です。

### Electronインストール後も起動しない

```powershell
# Electronが正しくインストールされているか確認
test-path node_modules\electron\package.json

# バイナリの場所を確認
Get-ChildItem node_modules\electron\dist -ErrorAction SilentlyContinue

# 手動でElectronをPATHに追加する場合
$env:PATH += ";C:\path\to\electron\folder"
```

### ビルドが成功してもウィンドウが開かない

```powershell
# コンソール出力を確認
npm start 2>&1 | Tee-Object -FilePath "debug.log"

# DevToolsを有効にして起動（package.jsonのscripts.devを使用）
npm run dev
```

### 企業環境での完全オフラインインストール

1. 別のPCで依存関係をインストール
2. `node_modules`フォルダをコピー
3. 以下をコピー先で実行：
```bash
npm install --offline
```

## ライセンス

MIT

# セッション: 開発環境構築コマンド

- **セッション ID:** `7fe61b7e-69c9-47f6-87c5-b62f2c039bff`
- **エクスポート日時:** 2026-06-03

---

## ユーザー (1)

https://github.com/KAIN18915/3d-browser.git  
この開発環境を作成すコマンドを教えて

---

## アシスタント (1)

[3d-browser](https://github.com/KAIN18915/3d-browser) は **DOM を 3D 空間に変換する Electron + Three.js アプリ**。

### 前提

- Node.js 18+
- npm
- Git（クローン時）

### 最短手順

```powershell
cd "C:\Users\minec\OneDrive - Kyoto University\個人ファイル\programming"
git clone https://github.com/KAIN18915/3d-browser.git
cd 3d-browser
npm install
npm run build
npm start
```

開発モード: `npm run dev`  
Windows: `.\start.bat`

### 注意

リモートにコードがまだ無い時期は README のみの可能性あり。手元のフル版を push するか、既存ローカルフォルダを使う。

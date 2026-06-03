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

## セットアップ

### 前提条件

- Node.js 18以上
- npm

### インストール

```bash
npm install
```

または手動で依存関係をインストール：

```bash
npm install electron three typescript @types/node
```

### ビルド

```bash
npm run build
```

### 実行

```bash
npm start
```

開発モード（DevTools表示）：

```bash
npm run dev
```

## 使い方

1. アプリ起動後、URLバーにWebサイトのURLを入力
2. 3D空間が生成される
3. マウスドラッグで視点移動、スクロールでズーム
4. リンク・ボタン（青いポータル）をクリックで遷移
5. 入力端末（緑のターミナル）をクリックでフォーム入力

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

## ライセンス

MIT

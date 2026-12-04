# Table Note

**UI language:** Use English for all new and updated interface text, including button labels, accessibility labels, shortcuts, validation messages, and sample data. Keep user-entered content in its original language.

用途を限定せず、アイデアや情報を表で整理するWebアプリです。React / TypeScript / Viteを使用しています。

## 起動

Node.js 24 LTS を用意してください。開発サーバーと保存APIは同じコマンドで起動します。

```sh
npm ci
npm run dev
```

表示されるURL（通常は http://127.0.0.1:5173 ）を開きます。

```sh
npm run build
npm run preview
npm test
```

## 現在の機能

- ダークモード、日本語UI、狭い画面への対応
- 画面全体を使うグリッド、24pxの行高、固定列見出し、画面下部のシートタブ
- テキスト、ドロップダウンリスト、チェックボックスのセル編集。既存の日付列にも対応
- シートごとに1つのメイン列、行のインデントによる親子関係、子行の展開・折りたたみ
- シートの追加と切り替え、シート名・説明の編集
- 行・列の追加、選択した行の削除、列名の編集
- 全列を対象とした検索、ステータスの絞り込み、先頭列の昇順・降順ソート
- 表示中の行をCSVで書き出し
- サーバーのSQLiteへの自動保存

空のシートは1行目から入力できます。選択中のテキストセルで文字を入力すると、新しい値の編集を始めます。F2またはダブルクリックで既存値を編集でき、もう一度F2を押すと確定します。矢印キーでセルを移動し、Tabで次、Shift＋Tabで前、Enterで下のセルに進みます。編集中のEscで変更を破棄します。ドロップダウンリストはF2で選択肢を開き、矢印キーで選んでEnterで確定します。チェックボックスはSpaceまたはF2で切り替えます。

Page Upで同じ列のヘッダーへ移動し、F2で列名と列タイプを変更できます。Page Downでセルへ戻れます。左端の細い欄をクリックすると行を選択できます。タイトル右側の「…」からCSVを書き出せます。

テキストの編集中はAlt＋Enterで改行できます。テキストは列幅に合わせて折り返し、行の高さは内容に合わせて自動で変わります。

行の吹き出しアイコンを押すと、右側にその行のスレッドが開きます。投稿は日時付きで保存され、Enterで送信、Shift＋Enterで改行、Escでスレッドを閉じられます。列タイプに「Latest post」を選ぶと、各行の最新投稿を読み取り専用で表示します。

新しいシートはメインのテキスト列1本で始まります。列名の入力中にEnterを押すと列タイプに移動し、F2で選択肢を開きます。上下矢印でタイプを選び、Enterで確定します。ドロップダウンリスト列では、同じワークスペースの既存リストを選ぶか、新しいリストを作成できます。リスト未選択の列は選択肢が空です。選択肢はフォルダツリーとは別の「選択肢リスト」にある専用の1列画面で追加・削除します。

## 行の階層

セル選択中にDeleteまたはBackspaceを押すと、そのセルの内容をすべて消去します。編集中は通常の文字削除として動作します。

「タイトル」は初期状態のメイン列です。システムでは列名とは別の`mainColumnId`で特定するため、列名を変えてもメイン列のままです。

- セルにフォーカスするか、左端の欄で1行だけ選択して「インデント」を押すと、前の同階層の行の子になります。
- 「戻す」で1階層上へ戻します。子・孫の行がある場合は、そのまとまりを維持して移動します。
- セルを選んでCtrl＋]でインデント、Ctrl＋[で1階層上へ戻せます。選択セルは明るい枠と背景色で示し、対応する列見出しも強調します。ツールバー操作中もセルの選択表示は維持されます。
- 子を持つ親行には三角が表示され、子孫の表示を開閉できます。階層と開閉状態は自動保存します。
- 検索・絞り込み中は一致した行とその祖先を表示します。通常表示に戻ると元の開閉状態に戻ります。
- 並べ替えは同じ親を持つ行同士で行います。検索・絞り込み・並べ替え中の階層変更は無効です。
- 親行だけを削除した場合、子行は残り、削除した親の階層へ繰り上がります。

CSVは表示中のセルの値を出力する形式で、親子関係・開閉状態は含みません。

SQLiteの保存先は `data/workspace.db` です。環境変数 `TABLE_NOTE_DB` で変更できます。各端末が同じワークスペースを読み込みます。別の端末やタブから先に更新された場合は上書きせず、画面に競合を表示します。ユーザー認証、リアルタイム共同編集、変更履歴は未実装です。アクセスできる端末は同じワークスペースを読み書きできます。

## 既存データの移行

DBが空のときに、旧データを保存していたブラウザプロファイルで以前と同じURLを最初に開くと、旧データを取り込んでSQLiteに保存します。旧データがない場合はサンプルで初期化します。VMへ移行する場合は、先に手元の旧URLで取り込み、APIを停止してからDBファイルをVMの保存先へコピーしてください。既存のDBへ自動で結合されることはありません。

## Ubuntuでの配信

`npm run build` で生成した `dist/` をNginxから配信し、`/api/workspace` を `http://127.0.0.1:3001` に転送します。Nginxを設定するときは、APIの受信上限（10 MiB）に合わせて該当するlocationで `client_max_body_size 10m;` を設定できます。APIプロセスは `npm start` で起動します。systemdで管理する場合はプロジェクトディレクトリを作業ディレクトリに指定し、サービス実行ユーザーがDBの保存先に書き込めるようにします。

## 構成

```text
src/
  App.tsx          UIとセル選択・移動
  GridCell.tsx     セルの選択モードと編集モード
  data.ts          型定義とサンプルデータ
  repository.ts    旧ブラウザ保存データの読み込みとCSV変換
  serverRepository.ts  保存APIクライアント
  workspace.ts     データの検証と旧形式の補完
  hierarchy.ts     親子関係の変更と階層表示
  styles.css       ダークモードとレスポンシブスタイル
server.mjs         SQLite保存API
```

データは`Workspace → Sheet → Column / Row`という構造です。各セルは列IDをキーにした文字列で保持し、列の型に応じて入力UIを切り替えます。SQLiteの `workspace` テーブルにはワークスペース全体のJSONと更新番号を格納し、`GET /api/workspace` と `PUT /api/workspace` で読み書きします。

メイン列は`Sheet.mainColumnId`、親子関係は`Row.parentId`（最上位は`null`）、開閉は`Row.collapsed`で保持します。行配列は親→子の順です。既存の保存データには読み込み時にメイン列と階層の初期値を補います。

フォントはGoogle Fontsから読み込みます。接続できない場合も端末のsans-serifで利用できます。


## URL routing

| URL | View |
| --- | --- |
| / | Workspace list |
| /workspaces/{workspaceId} | Workspace overview |
| /workspaces/{workspaceId}/sheets/{sheetId} | Sheet |
| /workspaces/{workspaceId}/lists/{listId} | Dropdown list |

The original workspace uses /workspaces/default. Its stored ID is still the empty string. Other URLs use persistent IDs. The router percent-encodes ID segments and uses a tilde escape for reserved IDs. A sheet keeps the same URL when renamed or moved between folders. Item IDs are resolved inside the specified workspace. A missing or invalid target shows a recovery link.

The sheet path leaves room for nested routes such as /workspaces/{workspaceId}/sheets/{sheetId}/rows/{rowId}.

### Nginx SPA fallback

In the existing Ubuntu virtual host, keep the current server name, TLS settings, and API proxy settings. Point the root at the built dist directory and merge the following locations with the existing configuration.

```nginx
root /path/to/TableNotes/dist;
index index.html;

location = /api/workspace {
    client_max_body_size 10m;
    proxy_pass http://127.0.0.1:3001;
}

location ^~ /api/ {
    return 404;
}

location ^~ /assets/ {
    try_files $uri =404;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

After building and deploying dist, run sudo nginx -t before reloading Nginx. Open a sheet and a list URL directly, reload each page, and check that GET /api/workspace still returns JSON. A missing /assets/ file should return HTTP 404.


## SHOEN dark and cyan theme

The shared palette is defined in src/theme.css. Reuse these six base tokens in SHOEN apps and derive interaction colors from them.

| Token | Value | Use |
| --- | --- | --- |
| --background | #0B121C | Page canvas, sheet cells, and input backgrounds |
| --surface | #152230 | Sidebar, cards, toolbars, table headers, menus, and panels |
| --border | #293C4C | Panel boundaries, card outlines, and dividers |
| --text-primary | #E6EDF3 | Data, headings, and main labels |
| --text-secondary | #8B9BAA | Supporting labels, inactive icons, and placeholders |
| --accent | #00E5FF | Focus outlines, active tabs, selected cells, and action labels |

Use --accent-subtle for selected backgrounds, --hover for pointer feedback, --grid-line for unobtrusive table separators, and --border-strong for scrollbars and stronger control outlines. Use --scrim behind dialogs. An active cell has a solid outline and switches to a dashed outline while editing.

Keep success, warning, danger, and status-chip colors tied to their semantic tokens in src/theme.css. Use flat surfaces and thin boundaries. Keep the browser theme-color metadata in index.html aligned with --background.

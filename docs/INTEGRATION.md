# 他のアプリとのつながり

Keepに無い「他のアプリとの連携」は、**データがObsidian形式のファイルであること**で実現しています。どのアプリからも同じ `Theta Vault/Memo/` を読み書きできます。

## PC・Mac（今すぐ使える）

1. **Googleドライブ for デスクトップ**を入れると、`マイドライブ/Theta Vault/` がPCのフォルダとして見えます。
2. **Obsidian**で「フォルダを保管庫として開く」→ `Theta Vault` を選ぶ。メモ・写真・PDF・録音・手書きがそのまま表示・編集でき、編集はスマホに戻ってきます。
3. **ブラウザからスクラップ（PC・Mac）**：[Obsidian Web Clipper](https://obsidian.md/clipper)（Chrome・Edge・Firefox・Safari の拡張機能、無料）を入れ、設定の「保管庫」に `Theta Vault`、保存先フォルダに **`Memo/Clippings`** を指定します。切り抜いたページは次の同期でスマホの一覧に並びます（`source:` もそのまま使います）。
4. Android では、ブラウザの「共有」→「Theta Memoに保存」で、ページのタイトル・画像・概要・リンクがメモになります。写真・PDF・その他のファイルも「共有」で1件のメモとして保存できます。

## Theta Home Hatch（Android）

同じ署名鍵（シリーズ共通）のアプリから使える入口です（権限 `app.thetahatch.permission.SHARE`）。

| 用途 | 方法 |
| --- | --- |
| メモの一覧を出す | `content://app.thetahatch.memo.theta/notes?limit=50` を query。列：`id, title, snippet, color, pinned, updated, cover`（固定 → 新しい順、アーカイブ・ゴミ箱は除く） |
| メモを開く | `Intent(MainActivity)`、extra `open` = id（パッケージ `app.thetahatch.memo`） |
| 新しいメモ | action `app.thetahatch.memo.NEW`、extra `type` = `text` / `list` / `ink` / `audio` / `photo` / `file`、任意で `android.intent.extra.TEXT` |
| シリーズの発見 | action `app.thetahatch.HATCH` |
| 撮って登録（spec §6.2 `SCAN`） | `Intent("app.thetahatch.action.SCAN").setPackage("app.thetahatch.memo")`、extra `mode`=`camera`（既定：スキャナ）／`pick`（画像・ファイル選び）、`source`。新しいメモで取り込み、メモを閉じると `RESULT_OK` で呼んだアプリに戻る |
| 撮って返す（spec §6.2 `CAPTURE`） | 「写真を撮る」「スキャン」は、`Intent("app.thetahatch.action.CAPTURE").setPackage("app.thetahatch.camera")` が `resolveActivity` で見つかれば Camera Hatch を開く（extra `source`=`memo`、`mode`=`photo`／`scan`、`modes`=写真・動画・スキャン、`multiple`=true、`scanFormat`=設定に合わせて `pdf`／`images`）。結果の `ClipData` の各 URI をすぐコピーしてメモに入れる（Camera 側のファイルは 30 分で消える）。無ければ端末のカメラと Google のスキャナ |
| 棚（Home の「MemoHatch」タブ） | `content://app.thetahatch.memo.theta/shelf` を query（シリーズ spec `THETA_SHARED_SETTINGS.md` §4.2）。ピン留めのメモを 1 行 1 つ：`section`=`pinned`、`sectionTitle`=`ピン留め`、`id`、`title`、`subtitle`（空）、`text`（本文の頭、200 字まで）、`image`（写真・手書きのあるメモは `content://app.thetahatch.memo.theta/image/<name>`、サムネイルの JPEG）、`action`（そのメモを開く Intent の `toUri(URI_INTENT_SCHEME)`）、`color`（`#RRGGBB`、色なしは空）。最大 30 件。メモが変わると約 2 秒後に `notifyChange`。設定で出さないようにできる |
| 画像のサムネイル | Vaultの `Memo/_files/<cover>` を読む（Home Hatch が Vault に対応したとき） |

Home Hatch の「記録」ドロワー（録音・Sペン）から `NEW` を呼ぶと、記録をそのままメモにできます。

## DeskHatch（Windows・Mac）

- 今：DeskHatch の付箋（sticky）とスクラップは `.md` ファイルを読み書きする作りなので、`Theta Vault/Memo/Notes/` のファイルをそのまま付箋として貼れます。
- 次：シリーズ共通仕様 §7 の「Theta Hatchプラグイン」ドロワー。共通UI（`android/app/src/main/assets/`）はブラウザでも動くように作ってあり（`Native` のブリッジだけ差し替え）、デスクトップ版（Electron）・Web版（PWA）は Meishi と同じ形で追加予定です。

## 設定と更新のハブ（Theta Home Hatch・KidsHome Hatch）

- 更新：アプリは自分で入れません（インストールの権限を持たない）。「更新する」で `app.thetahatch.action.UPDATE`（extra `packageName`）をハブに送り、ハブが無ければ Releases ページを開きます。
- 共通設定：起動時にハブの `content://app.thetahatch.home.theta/info` を読み、「シリーズに合わせる」項目（スキン・Gemini のモデル・NAS の接続先）を取り込みます。ここで変えたらハブに書き戻します。Gemini の API キーと NAS のパスワード・デバイストークンは、設定画面で利用者が選んだときだけ `secret/…` から受け取ります。
- Vault の `.theta/settings.json` も、同期のたびに NAS と Google ドライブの両方で読み書きします。

## Meishi など他のシリーズアプリ

- 同じ Vault の中なので、メモから `[[Meishi/People/山田 太郎（サンプル株式会社）]]` のようにリンクできます（Obsidianでたどれます）。
- Gemini APIキーは、同じ端末の Meishi から設定画面で借りられます（キー自体はクラウドに置きません）。

## 文字を選んだときのメニュー（0.8.0）

Android の `ACTION_PROCESS_TEXT`。どのアプリでも、文字を選ぶと出るメニューに 2 つ並びます。

| メニュー | すること |
|---|---|
| メモハッチにメモ | 選んだ文字で新しいメモ（タイトルは呼んだアプリ名＋「から」）。開かずに戻る |
| メモして貼る | 上に加えてピン留め・黄色 → Home の「MemoHatch」タブ（/shelf）に並ぶ。Home 1.28.0 以降なら Home のホーム画面に付箋（下の STICK）、無ければ 1 メモのウィジェットを置く確認（`requestPinAppWidget`） |

選んだ文字は書き換えません（結果を返さない）。

## Home のホーム画面に付箋（Home 1.28.0〜、0.8.1）

`queryBroadcastReceivers(Intent("app.thetahatch.action.STICK").setPackage("app.thetahatch.home"))` が空でなければ `sendBroadcast`（権限 `app.thetahatch.permission.SHARE`）。extras：`source`=memo、`id`（必須）、`title`、`text`（200 字まで）、`color`（`#RRGGBB`）、`image`（`content://app.thetahatch.memo.theta/image/…`）、`action`（そのメモを開く `intent:` URI）。貼るメモはピン留めにする（Home は棚 `/shelf` から中身を最新にする）。知らせは Home が出す。使う場所：「メモして貼る」と、メモの「ホーム画面に置く」。

<div align="center">
  <img src="icon-192.png" width="76" height="76" alt="mind-os icon" />
  <h1>mind-os</h1>
  <p>Notes and projects in plain <code>.md</code> files. Every project has a status and a next step, and you see all of them on one map.</p>
  <p>
    <a href="#english">English</a> ·
    <a href="#русский">Русский</a> ·
    <a href="https://github.com/Alizhan-T/mind-os/releases"><strong>Download</strong></a> ·
    <a href="https://alizhan-t.github.io/mind-os/"><strong>Open in browser</strong></a>
  </p>
</div>

<p align="center">
  <img src="docs/screenshots/split-dark.png" alt="mind-os: map of projects on the left, the open note with its status and next step on the right" width="100%" />
</p>

---

<a id="english"></a>
## English

mind-os is a free, open-source app for people who juggle several projects and keep notes about them. Each note can be a project with a **status** (Active, Idea, Paused, Done) and a **next step**. The map shows all your notes at once and answers three questions at a glance: what is active (the inner orbit), what is stuck (an amber ring), and where a next step is missing.

Your notes stay ordinary Markdown files in a folder on your computer. No account, no cloud, no lock-in.

### Why use it

- **Always know what to do next.** Each project carries its next step, shown in the note and when you hover it on the map.
- **See everything at once.** One look at the map tells you what's active, what's paused and what's connected.
- **Your files stay yours.** Plain `.md` files you can open in any editor, keep in git or sync with Dropbox/iCloud. An existing Obsidian vault opens as is.
- **Works anywhere.** Desktop app for macOS, Windows and Linux, or right in the browser. English and Russian interface.

### How a note looks on disk

```md
---
status: work
next: "Send the draft for review"
---

# Website redesign

- [x] Collect references
- [ ] Draft the home page — see [[Design system]]
```

`status` is `work`, `idea`, `pause` or `done`. Everything else is regular Markdown. Other frontmatter fields (tags, dates, your own properties) are kept untouched.

### Features

- **Greeting on every launch:** a frameless typed greeting in the top-left corner says good morning (by name, if you want: it's asked once and kept on your device) with one top focus line for today — the next step, a stalled project, a missing step, or the inbox. Click it to jump there. It fades out on its own after a few seconds; `H` brings it back.
- **A map that means something:** the orbit is the status (Active inside, then Ideas, Paused, and Done faintly at the edge). Brightness shows how recently a note was edited. An active project untouched for 7 days gets a dashed amber ring; one without a next step has a hollow centre. Active projects show their next step under the name.
- **Next steps panel (`T`):** every active project with its next step in one list, the screen to open in the morning. Edit a step in place, tick it done (the matching checklist item gets ticked too), or take the first open checklist item as the next step.
- **Three views:** Graph (the map), Split (map + editor side by side, resizable) and Editor (writing with a file list). Switch with `⌘1` / `⌘2` / `⌘3`.
- **Markdown editor and reading view (`⌘E`):** headings, lists, checklists you can tick in reading view, quotes, code blocks, `#tags` (Cyrillic too).
- **Links between notes:** `[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`, `[[Folder/Note]]`. Each note shows its links and backlinks. Renaming a note renames the file and updates every link to it.
- **Inbox:** jot down a quick thought and turn it into a note later. Stored in `_inbox.md`.
- **Search and command palette (`⌘K`):** jump to any note or create one.
- **Safe with other apps:** changes made to your files elsewhere (another editor, `git pull`, sync) show up on their own. If a note was changed in two places at once, nothing is overwritten: the other version is kept next to it as `Note (conflict YYYY-MM-DD HH-MM).md`. In the desktop app, deleted notes go to the Trash.
- **Sync through GitHub (optional, desktop):** if your notes folder is a Git repository (for example a private GitHub repo), mind-os asks once and then keeps it in sync: your edits are committed and pushed a few seconds after you make them, and new notes from other devices (or from Claude) are pulled every minute and when you switch back to the window. Only notes (`.md`) and files already in the repository are sent; other new files in the folder (a stray `.env`, a download) are never added on their own. If a note changed in both places, nothing is overwritten: the other version is kept next to it, byte for byte. Turn it on or off in **File → Sync with GitHub** (available when the folder has a remote); **File → Sync Now** (`⌘⇧S`) syncs at once. It uses your own Git login, the same as `git push` in Terminal.
- **Dark and light themes,** with a black-and-white mode if you prefer no colour at all.
- **Light on the battery:** the map stops using the CPU when it's paused, hidden or in Editor view.
- **Demo vault** on first launch, so you can look around before opening your own folder.

### Screenshots

<p align="center">
  <img src="docs/screenshots/graph-3d-dark.png" alt="The project map in 3D" width="100%" />
  <br />
  <sub>The map: active projects in the centre with their next steps, older notes fade, lines are links</sub>
</p>

| Light theme | Editor view with file list and inbox |
| :---: | :---: |
| ![Light theme, map and editor](docs/screenshots/split-light.png) | ![Editor view with file list and inbox](docs/screenshots/editor-dark.png) |

### Download & install

#### macOS
1. Download the `.dmg` from **[Releases](https://github.com/Alizhan-T/mind-os/releases)**: `arm64` for Apple Silicon (M1–M4), `x64` for Intel.
2. Open it and drag **mind-os** into **Applications**.
3. The app isn't signed yet, so macOS may block the first launch. Right-click **mind-os** in Applications → **Open**, or allow it in **System Settings → Privacy & Security**. If macOS says the app **"is damaged"**, run in Terminal:
   ```bash
   xattr -cr /Applications/mind-os.app
   ```
4. Click **.md Folder** (`⌘O`) and pick or create a folder for your notes.

#### Windows
1. Download `mind-os Setup x.x.x.exe` (installer) or the portable `.exe` from **[Releases](https://github.com/Alizhan-T/mind-os/releases)**.
2. If SmartScreen warns about an unsigned app, click **More info → Run anyway**.
3. Start **mind-os** and click **.md Folder** (`Ctrl+O`) to pick a folder.

#### In the browser (no install)
- Open **https://alizhan-t.github.io/mind-os/**.
- In Chrome or Edge you can open a real folder of `.md` files from your computer and install it as an app with the **Install** button in the top bar.
- Other browsers keep notes in the browser's own storage. On iPhone/iPad: **Share → Add to Home Screen**; on Android: **⋮ → Install app**.

#### From source
```bash
git clone https://github.com/Alizhan-T/mind-os.git
cd mind-os
npm install
npm test       # unit tests, no extra dependencies
npm start      # run the desktop app
npm run dist   # build an installer for your OS
npm run pack:mac   # macOS: just the app, in dist/mac-arm64 (or dist/mac on Intel)
```
The macOS scripts don't look for signing certificates in your Keychain (no password prompt); the app gets a local ad-hoc signature, which is enough to run it on your own Mac.
Pushing a tag like `v1.3.0` builds installers for macOS, Windows and Linux on GitHub Actions and publishes them to Releases.

### Shortcuts

| Keys | Action |
| --- | --- |
| `⌘1` / `⌘2` / `⌘3` | Graph / Split / Editor |
| `⌘E` | Edit ↔ reading view |
| `⌘O` | Open a folder |
| `⌘N` or `N` | New note |
| `T` | Next steps panel |
| `H` | Show the greeting again |
| `⌘K` or `/` | Command palette |
| `⌘S` | Save now |
| `F` / `R` / `Space` | Focus the selected note / reset the view / pause the map |
| `Esc` | Close panel |

On Windows and Linux use `Ctrl` instead of `⌘`.

### Privacy & under the hood

- Everything stays on your device: in your folder, or in the browser's storage if you don't open one. The app makes no network requests; fonts are bundled.
- No frontend dependencies and no build step: plain HTML, CSS and Canvas.
- The desktop app runs with Electron's sandbox and context isolation, and only reads and writes inside the folder you picked.

### Project structure

No build step: `index.html` loads plain CSS and JavaScript files in order.

| Path | What it is |
| --- | --- |
| `index.html` | Page markup and the load order of styles and scripts |
| `css/` | Styles, in cascade order: `base`, `shell`, `workspace`, `editor`, `panels`, `welcome`, `intro`, `polish` |
| `js/` | App code as classic scripts that share top-level names, loaded in order: `config` → `i18n` → `math3d` → `demo` → `store` → `vault` → `shared` → `graph-build` → `graph-render` → `editor` → `explorer` → `drawer` → `next-steps` → `welcome` → `actions` → `controls` → `boot` |
| `vault-utils.js` | Markdown, frontmatter and link logic shared by the web app, the desktop app and the tests |
| `main.js`, `preload.js` | Electron: file access inside the vault, folder watching, native menu |
| `git-sync.js` | Optional Git sync of the vault folder (commit, fetch, merge, push; conflicts kept as copies) |
| `sw.js` | Offline cache for the web app |
| `tests/` | `npm test`, no extra dependencies |

A new script goes into `index.html`, `sw.js` (offline cache) and stays under `js/` (included in the desktop build); `npm test` checks all three. Code that runs while a script loads can only use what earlier scripts declared.

---

<a id="русский"></a>
## Русский

mind-os — бесплатное open-source приложение для тех, кто ведёт несколько проектов и пишет по ним заметки. Любая заметка может быть проектом со **статусом** (В работе, Идея, Пауза, Готово) и **следующим шагом**. Карта показывает все заметки сразу и с первого взгляда отвечает на три вопроса: что в работе (внутренняя орбита), что застряло (янтарное кольцо) и где не хватает следующего шага.

Заметки остаются обычными Markdown-файлами в папке на твоём компьютере. Без аккаунта, без облака и без привязки к приложению.

### Зачем это нужно

- **Всегда понятно, что делать дальше.** У каждого проекта есть следующий шаг: он виден в заметке и при наведении на карте.
- **Всё видно сразу.** Один взгляд на карту — и ясно, что в работе, что на паузе и что с чем связано.
- **Файлы остаются твоими.** Обычные `.md`, которые открываются в любом редакторе, хранятся в git или синхронизируются через Dropbox/iCloud. Хранилище Obsidian открывается как есть.
- **Работает везде.** Приложение для macOS, Windows и Linux или прямо в браузере. Интерфейс на русском и английском.

### Как заметка выглядит на диске

```md
---
status: work
next: "Отправить черновик на проверку"
---

# Редизайн сайта

- [x] Собрать референсы
- [ ] Сделать главную — см. [[Дизайн-система]]
```

`status` — это `work`, `idea`, `pause` или `done`. Всё остальное — обычный Markdown. Другие поля frontmatter (теги, даты, свои свойства) сохраняются как есть.

### Возможности

- **Приветствие при каждом запуске:** безрамочное приветствие с печатью в левом верхнем углу желает доброго утра (по имени, если хочешь: оно спрашивается один раз и хранится только на устройстве) и показывает одну главную строку фокуса на сегодня — следующий шаг, застрявший проект, проект без шага или входящие. Клик открывает нужное место. Через несколько секунд приветствие мягко исчезает, `H` возвращает его.
- **Карта со смыслом:** орбита — это статус (в центре «В работе», дальше «Идеи», «Пауза», а «Готово» еле видно на краю). Яркость показывает, давно ли заметку правили. Проект в работе, который не трогали 7 дней, получает пунктирное янтарное кольцо, а проект без следующего шага — пустой центр. Под проектами в работе виден их следующий шаг.
- **Панель «Шаги» (`T`):** все проекты в работе и их следующие шаги одним списком — экран, который открываешь утром. Шаг можно поправить прямо там, отметить сделанным (совпадающий пункт чеклиста тоже отметится) или взять следующим шагом первый открытый пункт чеклиста.
- **Три режима:** Граф (карта), Сплит (карта и редактор рядом, ширину можно менять) и Редактор (письмо со списком файлов). Переключение — `⌘1` / `⌘2` / `⌘3`.
- **Markdown-редактор и режим чтения (`⌘E`):** заголовки, списки, чеклисты, которые можно отмечать прямо в режиме чтения, цитаты, блоки кода, `#теги` (и кириллические).
- **Ссылки между заметками:** `[[Заметка]]`, `[[Заметка|алиас]]`, `[[Заметка#Заголовок]]`, `[[Папка/Заметка]]`. В каждой заметке видны её ссылки и обратные ссылки. При переименовании переименовывается файл и обновляются все ссылки на него.
- **Входящие:** быстро записать мысль и позже превратить её в заметку. Хранятся в `_inbox.md`.
- **Поиск и палитра команд (`⌘K`):** перейти к любой заметке или создать новую.
- **Безопасно с другими программами:** изменения в файлах, сделанные где-то ещё (другой редактор, `git pull`, синхронизация), подхватываются сами. Если заметку изменили в двух местах одновременно, ничего не перезаписывается: вторая версия сохраняется рядом как `Заметка (конфликт ГГГГ-ММ-ДД ЧЧ-ММ).md`. В десктоп-приложении удалённые заметки попадают в Корзину.
- **Синхронизация через GitHub (по желанию, в десктоп-версии):** если папка с заметками — Git-репозиторий (например, приватный на GitHub), mind-os один раз спросит и дальше будет держать её в синхроне: твои правки через несколько секунд коммитятся и отправляются, а новые заметки с других устройств (или от Claude) забираются раз в минуту и при возврате в окно. Отправляются только заметки (`.md`) и файлы, которые уже есть в репозитории; другие новые файлы в папке (случайный `.env`, загрузка) сами не уходят. Если заметку изменили в двух местах, ничего не перезаписывается: вторая версия сохраняется рядом байт в байт. Включить и выключить — **Файл → Синхронизация с GitHub** (доступно, если у папки есть удалённый репозиторий), синхронизировать сразу — **Файл → Синхронизировать сейчас** (`⌘⇧S`). Используется твой обычный вход в Git, как у `git push` в Терминале.
- **Тёмная и светлая темы,** а также чёрно-белый режим, если цвет не нужен совсем.
- **Бережёт батарею:** карта не нагружает процессор, когда она на паузе, свёрнута или открыт режим Редактора.
- **Демо-хранилище** при первом запуске, чтобы осмотреться до того, как открыть свою папку.

### Скриншоты

| Карта проектов в 3D | Светлая тема |
| :---: | :---: |
| ![Карта проектов в 3D](docs/screenshots/graph-3d-dark.png) | ![Светлая тема: карта и редактор](docs/screenshots/split-light.png) |

| Режим Редактор со списком файлов и входящими | Сплит: карта и открытая заметка |
| :---: | :---: |
| ![Режим Редактор](docs/screenshots/editor-dark.png) | ![Сплит: карта и заметка](docs/screenshots/split-dark.png) |

### Скачать и установить

#### macOS
1. Скачай `.dmg` из **[Releases](https://github.com/Alizhan-T/mind-os/releases)**: `arm64` для Apple Silicon (M1–M4), `x64` для Intel.
2. Открой его и перетащи **mind-os** в **Программы**.
3. Приложение пока не подписано, поэтому macOS может не дать открыть его с первого раза. Нажми правой кнопкой по **mind-os** в Программах → **Открыть** или разреши запуск в **Системные настройки → Конфиденциальность и безопасность**. Если macOS пишет, что приложение **«повреждено»**, выполни в Терминале:
   ```bash
   xattr -cr /Applications/mind-os.app
   ```
4. Нажми **«Папка .md»** (`⌘O`) и выбери или создай папку для заметок.

#### Windows
1. Скачай `mind-os Setup x.x.x.exe` (установщик) или portable-версию `.exe` из **[Releases](https://github.com/Alizhan-T/mind-os/releases)**.
2. Если SmartScreen предупреждает о неподписанном приложении, нажми **Подробнее → Выполнить в любом случае**.
3. Запусти **mind-os** и нажми **«Папка .md»** (`Ctrl+O`), чтобы выбрать папку.

#### В браузере (без установки)
- Открой **https://alizhan-t.github.io/mind-os/**.
- В Chrome и Edge можно открыть настоящую папку с `.md`-файлами с компьютера и установить её как приложение кнопкой **«Установить»** в верхней панели.
- Другие браузеры хранят заметки в собственном хранилище браузера. На iPhone/iPad: **Поделиться → На экран «Домой»**; на Android: **⋮ → Установить приложение**.

#### Из исходников
```bash
git clone https://github.com/Alizhan-T/mind-os.git
cd mind-os
npm install
npm test       # юнит-тесты без дополнительных зависимостей
npm start      # запустить десктоп-приложение
npm run dist   # собрать установщик под свою систему
npm run pack:mac   # macOS: только приложение, в dist/mac-arm64 (или dist/mac на Intel)
```
Скрипты для macOS не ищут сертификаты в Связке ключей (без запроса пароля): приложение получает локальную ad-hoc подпись, и этого достаточно, чтобы запускать его на своём Mac.
Тег вида `v1.3.0` запускает сборку установщиков для macOS, Windows и Linux в GitHub Actions и публикует их в Releases.

### Горячие клавиши

| Клавиши | Действие |
| --- | --- |
| `⌘1` / `⌘2` / `⌘3` | Граф / Сплит / Редактор |
| `⌘E` | Правка ↔ чтение |
| `⌘O` | Открыть папку |
| `⌘N` или `N` | Новая заметка |
| `T` | Панель «Шаги» |
| `H` | Снова показать приветствие |
| `⌘K` или `/` | Палитра команд |
| `⌘S` | Сохранить сейчас |
| `F` / `R` / `Пробел` | Фокус на заметке / сброс вида / пауза карты |
| `Esc` | Закрыть панель |

На Windows и Linux вместо `⌘` используется `Ctrl`.

### Приватность и устройство

- Всё остаётся на твоём устройстве: в выбранной папке или в хранилище браузера, если папку не открывать. Приложение не делает сетевых запросов, шрифты встроены.
- Никаких фронтенд-зависимостей и никакой сборки: чистые HTML, CSS и Canvas.
- Десктоп-приложение работает в песочнице Electron с изоляцией контекста и читает и пишет файлы только внутри выбранной папки.

### Структура проекта

Без сборки: `index.html` по порядку подключает обычные CSS- и JavaScript-файлы.

| Путь | Что это |
| --- | --- |
| `index.html` | Разметка страницы и порядок подключения стилей и скриптов |
| `css/` | Стили в порядке каскада: `base`, `shell`, `workspace`, `editor`, `panels`, `welcome`, `intro`, `polish` |
| `js/` | Код приложения: обычные скрипты с общими именами верхнего уровня, по порядку: `config` → `i18n` → `math3d` → `demo` → `store` → `vault` → `shared` → `graph-build` → `graph-render` → `editor` → `explorer` → `drawer` → `next-steps` → `welcome` → `actions` → `controls` → `boot` |
| `vault-utils.js` | Логика Markdown, frontmatter и ссылок, общая для веб-версии, десктопа и тестов |
| `main.js`, `preload.js` | Electron: доступ к файлам внутри хранилища, слежение за папкой, меню |
| `git-sync.js` | Необязательная синхронизация папки через Git (commit, fetch, merge, push; конфликты сохраняются копиями) |
| `sw.js` | Офлайн-кэш веб-версии |
| `tests/` | `npm test`, без дополнительных зависимостей |

Новый скрипт добавляется в `index.html` и `sw.js` (офлайн-кэш) и лежит в `js/` (попадает в десктоп-сборку) — `npm test` проверяет все три места. Код, который выполняется при загрузке скрипта, может использовать только то, что объявлено в скриптах выше.

---

## License / Лицензия

[MIT](LICENSE) © 2026 Alizhan Toleukhan

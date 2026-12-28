<div align="center">
  <img src="icon-192.png" width="76" height="76" alt="mind-os icon" />
  <h1>mind-os</h1>
  <p>Minimalist local-first Markdown notes &amp; projects on a 3D/2D orbital graph.</p>
  <p>
    <a href="#english">English</a> ·
    <a href="#русский">Русский</a> ·
    <a href="https://github.com/Alizhan-T/mind-os/releases"><strong>Download Desktop App</strong></a> ·
    <a href="https://alizhan-t.github.io/mind-os/"><strong>Open Web App</strong></a>
  </p>
</div>

<p align="center">
  <img src="docs/screenshots/split-dark.png" alt="mind-os Split Mode — 3D Orbital Graph with directional link flow and Reading View in Obsidian Dark theme" width="100%" />
</p>

---

<a id="english"></a>
## English

mind-os is a standalone, local-first app for notes and projects. Every note lives as a plain `.md` file in a folder you choose, and the whole vault is shown as a pitch-black 3D/2D orbital constellation: projects circle by status (`work`, `idea`, `pause`, `done`), each with its own next step, and `[[links]]` glow between them.

### Features

- **Real `.md` Vault on Disk:** Open any folder on macOS, Windows, or Linux (an existing Obsidian vault works too) with recursive subfolder support in both the Desktop app and Chrome/Edge Web app. Every note is a plain `.md` file with YAML frontmatter (`status`, `next`); foreign frontmatter fields (including existing `status:` properties via `mind-status:`) and nested YAML blocks are preserved, and deleting a note moves it safely to Trash.
- **Safe with other apps:** edits made to your `.md` files elsewhere (another editor, `git pull`, Dropbox/iCloud sync) show up in mind-os on their own. If a note was changed in both places at once, nothing is overwritten: the other version is kept next to it as `Note (conflict YYYY-MM-DD HH-MM).md`.
- **3 Workspace Modes (`⌘1` / `⌘2` / `⌘3`):**
  - **Graph** — full-bleed 3D/2D starlight constellation with native Comet Ignition reveal, optical star cores, clear project legibility, bidirectional editor hover sync, and Focus flight (`F`).
  - **Split** — live 3D/2D constellation on the left + full Markdown editor on the right with a **resizable split divider** (double-click to reset to 50%).
  - **Editor** — distraction-free writing canvas with a collapsible file explorer, live search, status filters, and inbox.
- **Directional Link Flow & Delivery Pulse:**
  - Calm light pulses glide directionally along active `[[wikilink]]` connections — distinguishing outgoing links from incoming backlinks cleanly without visual noise.
  - Creating a new link (typing `[[Note]]` or clicking `+ Link with note`) fires an instant optical **delivery burst** from the active note to the target star with a subtle arrival ring.
  - Hovering any orbiting star — or any `[[wikilink]]` in the editor — highlights the star on the graph and displays its `Next step` in a clean optical readout bar.
- **Markdown Editor & Reading View (`⌘E`):**
  - Formatting toolbar, `Tab` indent, `⌘B` / `⌘I`, `H1–H6`, ordered & unordered lists, `_italic_`, `~~strikethrough~~`, blockquotes, fenced code blocks with language badges, and full Unicode/Cyrillic `#tags`.
  - **Interactive checklists (`- [ ]` / `- [x]`):** toggle custom checkboxes directly in Reading View without losing scroll position, with live task & word counters in the header.
  - **Smart `[[wikilinks]]`:** supports `[[Target|alias]]`, `[[Target#Heading]]`, and `[[Folder/Note]]`. Renaming a note renames the `.md` file on disk and automatically updates all links across the vault.
- **Pure Monochrome + Restrained Semantic Color:**
  - Themes: **Obsidian** (pitch-black dark) and **Paper** (crisp light).
  - Color modes: **Accents** (restrained warm ember for active work, calm emerald for completed) or **Pure B&W**.
- **Power-Saving Engine & Data Safety:**
  - `0%` idle CPU when paused, in Editor mode, or in background tabs; calm ~30 FPS orbital drift scaling smoothly to 60–120 FPS on interaction.
  - Per-node serialized disk write queues, synchronous save & rename flush on window close, deterministic path-based node IDs, realpath symlink boundary checks, strict CSP, and sandboxed Electron IPC.
- **Bilingual UI (English / Russian):** Defaults to English with 1-click live switching inside **View → Language**.
- **Safe Demo Mode:** Launches with a non-destructive demo constellation so you can explore right away without overwriting your notes.

### Screenshots

<p align="center">
  <img src="docs/screenshots/graph-3d-dark.png" alt="mind-os 3D Orbital Constellation Graph" width="100%" />
  <br />
  <sub><strong>3D Orbital Graph</strong> — Obsidian dark theme with optical starlight, directional wikilink pulses, and outer inbox comets</sub>
</p>

| Paper Light Theme · Markdown Editor | Editor Mode · File Explorer & Inbox |
| :---: | :---: |
| ![Paper Light Theme & Markdown Editor](docs/screenshots/split-light.png) | ![Editor Mode with File Explorer and Inbox](docs/screenshots/editor-dark.png) |

### Download & Install

#### macOS (Desktop App — recommended)
1. Download the `.dmg` installer from **[GitHub Releases](https://github.com/Alizhan-T/mind-os/releases)** (`arm64` for Apple Silicon M1–M4, `x64` for Intel).
2. Open the `.dmg` and drag **mind-os** into **Applications**.
3. *(First launch of an unsigned open-source app)*: if macOS shows a security prompt, right-click **mind-os** in Applications → **Open** (or allow it in **System Settings → Privacy & Security**).
   If macOS says the app **“is damaged and can’t be opened”** (common for unsigned Apple Silicon builds), run in Terminal:
   ```bash
   xattr -cr /Applications/mind-os.app
   ```
4. Click **.md Folder** (`⌘O`) to open or create your local Markdown vault folder.

#### Windows (Desktop App — recommended)
1. Download `mind-os Setup x.x.x.exe` (installer) or the portable `.exe` from **[GitHub Releases](https://github.com/Alizhan-T/mind-os/releases)**.
2. Run the installer (if Windows SmartScreen prompts for an unsigned open-source app, click **More info → Run anyway**).
3. Launch **mind-os** from Start Menu / Desktop and click **.md Folder** (`Ctrl+O`) to pick your local `.md` folder.

#### Web / PWA (No download needed — Windows, macOS, iOS, Android)
- Open **https://alizhan-t.github.io/mind-os/**.
- **Windows / macOS (Chrome / Edge):** click **Install** in the top-right corner (Chrome/Edge also support opening real local `.md` folders and subfolders directly from the browser!).
- **macOS (Safari 14+):** **File → Add to Dock…**
- **iOS (Safari):** **Share → Add to Home Screen** · **Android (Chrome):** **⋮ → Install app**.

#### Run, Test, or Build from Source
```bash
git clone https://github.com/Alizhan-T/mind-os.git
cd mind-os
npm install
npm test           # run zero-dependency unit tests (node --test)
npm start          # launch desktop app locally
npm run dist       # build installer for your OS
```
To publish installers for macOS, Windows, and Linux automatically via GitHub Actions:
```bash
git tag v1.3.0 && git push --tags
```

### Shortcuts

- `⌘1` / `⌘2` / `⌘3` (or `Ctrl`) — Graph / Split / Editor mode
- `⌘E` — Toggle Edit / Reading view
- `⌘O` — Open local `.md` vault folder
- `⌘N` / `N` — New note
- `⌘K` / `/` — Command palette (`↑` / `↓` navigate, `↵` open or create note)
- `⌘S` — Save immediately to disk
- `F` — Focus selected node · `R` — Reset camera · `Space` — Pause motion · `Esc` — Close panel

### Architecture & Privacy

- Zero frontend runtime dependencies — pure HTML/CSS/Canvas, bundled fonts (Inter, JetBrains Mono; SIL OFL 1.1 in [fonts/](fonts)) + shared [vault-utils.js](vault-utils.js) used across Electron ([main.js](main.js)), PWA/Web ([index.html](index.html), [sw.js](sw.js)), and tests ([tests/vault-utils.test.js](tests/vault-utils.test.js)).
- This repository contains no personal user data. Everything stays 100% local — either as plain `.md` files in your chosen folder on disk or in local storage. The app makes no network requests (the web version only loads itself).

---

<a id="русский"></a>
## Русский

mind-os — самостоятельное локальное приложение для заметок и проектов. Каждая заметка — обычный `.md`-файл в выбранной тобой папке, а всё хранилище показано как чёрное 3D/2D орбитальное созвездие: проекты вращаются по статусам (`В работе`, `Идея`, `Пауза`, `Готово`), у каждого свой следующий шаг, а между ними светятся `[[ссылки]]`.

### Возможности

- **Настоящая папка с `.md`-файлами:** выбери любую папку на macOS, Windows или Linux (подойдёт и существующее хранилище Obsidian) с рекурсивной поддержкой подпапок как в десктоп-версии, так и в Chrome/Edge. Каждая заметка хранится как обычный `.md`-файл с YAML frontmatter (`status`, `next`), сторонние поля (включая чужой `status:` через `mind-status:`) и вложенный YAML сохраняются, а удаление безопасно переносит файл в Корзину.
- **Безопасно с другими программами:** если `.md`-файлы изменили где-то ещё (другой редактор, `git pull`, синхронизация Dropbox/iCloud), mind-os сам подхватит изменения. Если заметку изменили одновременно и там, и здесь, ничего не перезаписывается: вторая версия сохраняется рядом как `Заметка (конфликт ГГГГ-ММ-ДД ЧЧ-ММ).md`.
- **3 режима работы (`⌘1` / `⌘2` / `⌘3`):**
  - **Граф** — полноэкранное 3D/2D звёздное созвездие с нативной анимацией запуска Comet Ignition, чёткими звёздными ядрами, отличной читаемостью всех проектов, двусторонней подсветкой с редактором и перелётом в режиме **Фокус (`F`)**.
  - **Сплит** — живой 3D/2D граф слева + полноценный редактор справа с **интерактивным разделителем ширины** (двойной клик возвращает 50/50).
  - **Редактор** — чистое пространство для письма с боковым проводником файлов, поиском, фильтрами по статусу и входящими.
- **Направленный поток связей и вспышка «доставки»:**
  - По активным `[[ссылкам]]` плавно бегут направленные световые импульсы — визуально отличая исходящие связи от входящих обратных ссылок без лишней пестроты.
  - При создании новой связи (вводом `[[Название]]` или кнопкой `+ ...` в блоке «Связать с заметкой») от текущей заметки к цели выстреливает световая **вспышка доставки** с тонким оптическим кольцом приёма.
  - Наведение на звезду на графе — или на любую `[[ссылку]]` в тексте — подсвечивает узел на орбите и показывает его `Следующий шаг` в нижней строке.
- **Markdown-редактор и режим чтения (`⌘E`):**
  - панель форматирования, отступы `Tab`, `⌘B` / `⌘I`, заголовки `H1–H6`, маркированные и нумерованные списки, `_курсив_`, `~~зачёркивание~~`, цитаты, блоки кода с бейджем языка и полноценные кириллические `#теги` (`#фокус`, `#неделя`);
  - **интерактивные чеклисты (`- [ ]` / `- [x]`):** кастомные чекбоксы можно отмечать прямо в режиме чтения без сброса прокрутки, со счётчиком задач и слов в шапке;
  - **умные `[[ссылки]]`:** поддержка `[[Цель|алиас]]`, `[[Цель#Заголовок]]` и `[[Папка/Заметка]]`, а при переименовании переименовывается `.md`-файл и автоматически обновляются все ссылки во всём хранилище.
- **Чистый чёрно-белый стиль + сдержанные акценты:**
  - темы **Обсидиан** (глубокая тёмная) и **Бумага** (чистая светлая);
  - режим цвета **Акценты** (тёплый акцент для `В работе`, спокойный изумрудный для `Готово`) или **Чистый ч/б**.
- **Энергоэффективность и сохранность данных:**
  - `0%` нагрузки CPU в режиме Редактора, на паузе или в свёрнутом окне; плавный дрейф ~30 FPS с разгоном до 60–120 FPS при взаимодействии;
  - последовательные очереди записи на диск по заметкам, синхронное сохранение и переименование при закрытии окна, детерминированные ID по пути файла (без коллизий на длинных и кириллических путях), проверка симлинков через `realpath`, строгий CSP и изолированный Electron preload.
- **Двуязычный интерфейс (English / Русский):** по умолчанию открывается на английском с переключением на русский в один клик через **View → Language** (**Вид → Язык**).
- **Безопасное демо:** при первом запуске открывается демонстрационное созвездие — оно никогда не перезаписывает твои файлы.

### Скриншоты

| 3D-граф · Тема Обсидиан | Сплит · Светлая тема Бумага |
| :---: | :---: |
| ![3D-граф в тёмной теме Обсидиан](docs/screenshots/graph-3d-dark.png) | ![Режим Сплит в светлой теме Бумага](docs/screenshots/split-light.png) |

| Режим Редактор · Проводник и Входящие | Сплит · Поток связей и режим чтения |
| :---: | :---: |
| ![Режим Редактор с проводником файлов](docs/screenshots/editor-dark.png) | ![Режим Сплит в тёмной теме Обсидиан](docs/screenshots/split-dark.png) |

### Скачать и установить

#### macOS (десктопное приложение — рекомендуется)
1. Скачай `.dmg` из раздела **[GitHub Releases](https://github.com/Alizhan-T/mind-os/releases)** (`arm64` для Apple Silicon M1–M4, `x64` для Intel).
2. Открой `.dmg` и перетащи **mind-os** в папку **Программы (Applications)**.
3. *(При первом запуске неподписанного open-source приложения)*: если macOS покажет предупреждение безопасности, нажми правой кнопкой по **mind-os** в Программах → **Открыть** (или разреши в **Системные настройки → Конфиденциальность и безопасность**).
   Если macOS пишет, что приложение **«повреждено»** (так бывает с неподписанными сборками на Apple Silicon), выполни в Терминале:
   ```bash
   xattr -cr /Applications/mind-os.app
   ```
4. Нажми **«Папка .md»** (`⌘O`), чтобы выбрать или создать папку хранилища на диске.

#### Windows (десктопное приложение — рекомендуется)
1. Скачай `mind-os Setup x.x.x.exe` (установщик) или portable-версию из **[GitHub Releases](https://github.com/Alizhan-T/mind-os/releases)**.
2. Запусти установщик (если Windows SmartScreen покажет предупреждение для неподписанного open-source приложения, нажми **Подробнее → Выполнить в любом случае**).
3. Открой **mind-os** из меню «Пуск» и нажми **«Папка .md»** (`Ctrl+O`), чтобы подключить свою локальную папку с `.md`-файлами.

#### Веб-версия / PWA (без скачивания — Windows, macOS, iOS, Android)
- Открой **https://alizhan-t.github.io/mind-os/**.
- **Windows / macOS (Chrome / Edge):** нажми **«Установить»** в правом верхнем углу (в Chrome/Edge прямо из браузера тоже можно открыть реальную локальную папку `.md` вместе с подпапками).
- **macOS (Safari 14+):** **Файл → Добавить в Dock…**
- **iOS (Safari):** **Поделиться → На экран «Домой»** · **Android (Chrome):** **⋮ → Установить приложение**.

#### Запуск, тесты и сборка из исходников
```bash
git clone https://github.com/Alizhan-T/mind-os.git
cd mind-os
npm install
npm test           # запустить юнит-тесты без внешних зависимостей (node --test)
npm start          # запустить десктоп-приложение локально
npm run dist       # собрать установщик под свою систему
```
Автосборка установщиков для macOS, Windows и Linux в GitHub Releases запускается по тегу:
```bash
git tag v1.3.0 && git push --tags
```

### Горячие клавиши

- `⌘1` / `⌘2` / `⌘3` (или `Ctrl`) — Граф / Сплит / Редактор
- `⌘E` — переключить Правку / Чтение
- `⌘O` — открыть папку хранилища `.md`
- `⌘N` / `N` — новая заметка
- `⌘K` / `/` — палитра команд (`↑` / `↓` выбор, `↵` открыть или создать заметку)
- `⌘S` — сохранить на диск
- `F` — фокус на узле · `R` — сброс камеры · `Space` — пауза · `Esc` — закрыть панель

### Архитектура и приватность

- Ноль сторонних фронтенд-библиотек — чистый HTML/CSS/Canvas, шрифты в комплекте (Inter, JetBrains Mono; лицензия SIL OFL 1.1 в [fonts/](fonts)) + общий модуль [vault-utils.js](vault-utils.js) для Electron ([main.js](main.js)), веб/PWA ([index.html](index.html), [sw.js](sw.js)) и юнит-тестов ([tests/vault-utils.test.js](tests/vault-utils.test.js)).
- В репозитории нет личных данных. Все заметки хранятся на 100% локально — в виде обычных `.md`-файлов в выбранной папке на диске или в локальном хранилище. Приложение не делает сетевых запросов (веб-версия загружает только саму себя).

---

## License / Лицензия

[MIT](LICENSE) © 2026 Alizhan Toleukhan
